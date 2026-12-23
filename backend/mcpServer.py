import os

# The default SQLite path is relative and is fixed when the database module is imported,
# so switch to this folder before the imports below.
os.chdir(os.path.dirname(os.path.abspath(__file__)))

import database_utilis_related.models as models
from database_utilis_related.database import SessionLocal
from reminders_related.cleanup import cleanup_finished_reminders
from reminders_related.delivery import is_taken, last_occurrence, local_now
from reminders_related.delivery import EARLY_TAKE_WINDOW, is_taken, last_occurrence, local_now
from reminders_related.delivery import mark_taken as record_taken
from sqlalchemy import func
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations


mcp = MCPServer(name="Medication Reminder Back End", version="1.0.0", description="Backend for Medication Reminder App")


def current_user(db):
    """The account this server acts for, picked by the MEDREMINDER_USER_EMAIL setting."""
    email = os.getenv("MEDREMINDER_USER_EMAIL", "").strip().lower()
    if not email:
        raise ToolError("Set MEDREMINDER_USER_EMAIL to the email of your Medication Reminder account.")
    user = db.query(models.User).filter(func.lower(models.User.email) == email).first()
    if not user:
        raise ToolError(f"No account found for {email}.")
    return user


@mcp.tool()
def whoami() -> str:
    """Show which Medication Reminder account this server is using."""
    with SessionLocal() as db:
        user = current_user(db)
        return f"Using the account of {user.name} ({user.email})."


@mcp.tool(annotations=ToolAnnotations(read_only_hint=True))
def list_medications(include_archived: bool = False) -> list[dict]:
    """List the user's medications with their dosage.

    Archived medications are left out unless include_archived is true.
    """
    with SessionLocal() as db:
        user = current_user(db)
        cleanup_finished_reminders(db, user.id)  # same tidy-up the app does before listing

        query = db.query(models.Medication).filter(models.Medication.user_id == user.id)
        if not include_archived:
            query = query.filter(models.Medication.archived == False)

        return [
            {"id": m.id, "name": m.name, "dosage": m.dosage, "archived": bool(m.archived)}
            for m in query.order_by(models.Medication.name)
        ]

@mcp.tool(annotations=ToolAnnotations(read_only_hint=True))
def list_reminders() -> list[dict]:
    """List the user's reminders (active medications only) with the status of the current dose.

    status is "taken", "due" (its time has passed and it is not taken yet) or "upcoming"
    (the first dose is still ahead). Times are the user's local time.
    """
    now = local_now()
    with SessionLocal() as db:
        user = current_user(db)
        cleanup_finished_reminders(db, user.id)

        rows = (
            db.query(models.Reminder, models.Medication)
            .join(models.Medication, models.Reminder.medication_id == models.Medication.id)
            .filter(models.Reminder.user_id == user.id, models.Medication.archived == False)
            .order_by(models.Reminder.reminder_time)
            .all()
        )

        result = []
        for reminder, med in rows:
            frequency = reminder.frequency.value
            dose = last_occurrence(reminder.reminder_time, frequency, now) or reminder.reminder_time

            if is_taken(reminder, dose):
                status = "taken"
            elif dose <= now:
                status = "due"
            else:
                status = "upcoming"

            result.append({
                "reminder_id": reminder.id,
                "medication": med.name,
                "dosage": med.dosage,
                "frequency": frequency,
                "note": reminder.message,
                "current_dose": dose.strftime("%a %d %b %H:%M"),
                "status": status,
            })
        return result

@mcp.tool(annotations=ToolAnnotations(read_only_hint=False, destructive_hint=False, idempotent_hint=True))
def mark_taken(reminder_id: int) -> str:
    """Mark the current dose of a reminder as taken, like the Taken button in the app.

    Get reminder_id from list_reminders. Only call this when the user says they took the dose.
    """
    now = local_now()
    with SessionLocal() as db:
        user = current_user(db)
        reminder = (
            db.query(models.Reminder)
            .filter(models.Reminder.id == reminder_id, models.Reminder.user_id == user.id)
            .first()
        )
        if not reminder:
            raise ToolError(f"No reminder with id {reminder_id} for this account.")

        dose = last_occurrence(reminder.reminder_time, reminder.frequency.value, now) or reminder.reminder_time
        when = dose.strftime("%a %d %b %H:%M")

        if is_taken(reminder, dose):
            return f"{reminder.name}: the dose at {when} was already marked as taken."
        if dose - now > EARLY_TAKE_WINDOW:
            raise ToolError(f"Too early: the dose is at {when}. It can be marked taken from 3 hours before.")

        record_taken(reminder)
        db.commit()
        return f"Marked {reminder.name} as taken (dose at {when})."

if __name__ == "__main__":
    mcp.run()