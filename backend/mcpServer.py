import os
from datetime import datetime
from typing import Literal

# The default SQLite path is relative and is fixed when the database module is imported,
# so switch to this folder before the imports below.
os.chdir(os.path.dirname(os.path.abspath(__file__)))

import database_utilis_related.models as models
from database_utilis_related.database import SessionLocal
from reminders_related.cleanup import cleanup_finished_reminders
from reminders_related.delivery import EARLY_TAKE_WINDOW, is_taken, last_occurrence, local_now
from reminders_related.delivery import mark_taken as record_taken
from sqlalchemy import func
from fastapi import HTTPException
from medications_related.medication_route import (
    archive_medication as api_archive_medication,
    delete_medication as api_delete_medication,
    get_medication as api_get_medication,
    update_medication as api_update_medication,
)
from medications_related.medication_schema import MedicationUpdate
from reminders_related.reminders_route import (
    create_reminder as api_create_reminder,
    deleted_reminder as api_delete_reminder,
    update_reminders as api_update_reminder,
)
from reminders_related.reminder_schema import ReminderCreate, ReminderUpdate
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


def call_route(route, convert=None, **kwargs):
    """Run an API route function for the current user and return its result.

    The route's HTTPException (e.g. 404 "Medication not found") becomes a ToolError, so Claude
    sees the same message the app would show. `convert` turns database objects into plain
    data while the database session is still open.
    """
    with SessionLocal() as db:
        user = current_user(db)
        try:
            result = route(db=db, current_user=user, **kwargs)
        except HTTPException as error:
            raise ToolError(str(error.detail))
        return convert(result) if convert else result


def medication_dict(m):
    return {"id": m.id, "name": m.name, "dosage": m.dosage, "archived": bool(m.archived)}


Frequency = Literal["ONCE", "DAILY", "WEEKLY", "MONTHLY"]


def reminder_dict(r):
    return {
        "reminder_id": r.id,
        "medication_id": r.medication_id,
        "name": r.name,
        "first_dose": r.reminder_time.strftime("%a %d %b %Y %H:%M"),
        "frequency": getattr(r.frequency, "value", r.frequency),
        "note": r.message,
    }


def check_reminder_text(name, note):
    """Same limits as the database columns (Postgres enforces them, SQLite does not)."""
    if name is not None and not name.strip():
        raise ToolError("The reminder name can't be empty.")
    if name is not None and len(name) > 50:
        raise ToolError("The reminder name can be at most 50 characters.")
    if note is not None and len(note) > 100:
        raise ToolError("The note can be at most 100 characters.")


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


@mcp.tool(annotations=ToolAnnotations(read_only_hint=False, destructive_hint=False, idempotent_hint=False))
def add_medication(name: str, dosage: str) -> dict:
    """Add a new medication for the user, e.g. name "Vitamin D", dosage "1 tablet".

    Only call this when the user asks to add a medication. Fails if they already have one
    with the same name.
    """
    name, dosage = name.strip(), dosage.strip()
    if not name or not dosage:
        raise ToolError("Both a name and a dosage are needed.")
    if len(name) > 50:
        raise ToolError("The name can be at most 50 characters.")
    if len(dosage) > 10:
        raise ToolError("The dosage can be at most 10 characters, e.g. '500mg' or '1 tablet'.")

    with SessionLocal() as db:
        user = current_user(db)
        existing = (
            db.query(models.Medication)
            .filter(models.Medication.user_id == user.id, func.lower(models.Medication.name) == name.lower())
            .first()
        )
        if existing:
            raise ToolError(f"You already have a medication called {existing.name}.")

        med = models.Medication(user_id=user.id, name=name, dosage=dosage, archived=False)
        db.add(med)
        db.commit()
        db.refresh(med)
        return {"id": med.id, "name": med.name, "dosage": med.dosage, "archived": False}


@mcp.tool(annotations=ToolAnnotations(read_only_hint=False, destructive_hint=False, idempotent_hint=True))
def update_medication(medication_id: int, name: str | None = None, dosage: str | None = None) -> dict:
    """Change a medication's name and/or dosage. Get medication_id from list_medications."""
    changes = {}
    if name is not None:
        changes["name"] = name.strip()
    if dosage is not None:
        changes["dosage"] = dosage.strip()
    if not changes:
        raise ToolError("Give a new name, a new dosage, or both.")
    if "" in changes.values():
        raise ToolError("The name and dosage can't be empty.")
    if len(changes.get("name", "")) > 50 or len(changes.get("dosage", "")) > 10:
        raise ToolError("The name can be at most 50 characters and the dosage at most 10.")
    return call_route(api_update_medication, convert=medication_dict,
                      med_id=medication_id, med_update=MedicationUpdate(**changes))


@mcp.tool(annotations=ToolAnnotations(read_only_hint=False, destructive_hint=False, idempotent_hint=True))
def archive_medication(medication_id: int) -> str:
    """Move a medication to Archived, like the Archive button. It can be restored later."""
    return call_route(api_archive_medication, med_id=medication_id)["detail"]


@mcp.tool(annotations=ToolAnnotations(read_only_hint=False, destructive_hint=False, idempotent_hint=True))
def restore_medication(medication_id: int) -> dict:
    """Bring an archived medication back to the active list."""
    return call_route(api_update_medication, convert=medication_dict,
                      med_id=medication_id, med_update=MedicationUpdate(archived=False))


@mcp.tool(annotations=ToolAnnotations(read_only_hint=False, destructive_hint=True, idempotent_hint=True))
def delete_medication(medication_id: int) -> str:
    """Permanently delete a medication and all its reminders. Prefer archive_medication unless
    the user clearly asks to delete it."""
    call_route(api_delete_medication, med_id=medication_id)
    return f"Deleted medication {medication_id} and its reminders."


@mcp.tool(annotations=ToolAnnotations(read_only_hint=False, destructive_hint=False, idempotent_hint=False))
def add_reminder(medication_id: int, time: datetime, frequency: Frequency = "ONCE",
                 name: str | None = None, note: str = "") -> dict:
    """Add a reminder for one of the user's medications.

    time is the first dose in the user's local time, without a timezone, e.g. "2026-12-24T08:00".
    frequency says how it repeats after that. name defaults to the medication's name.
    Get medication_id from list_medications.
    """
    check_reminder_text(name, note)
    if name is None:
        name = call_route(api_get_medication, convert=lambda m: m.name, med_id=medication_id)
    reminder = ReminderCreate(medication_id=medication_id, name=name.strip(), message=note.strip(),
                              reminder_time=time.replace(tzinfo=None), frequency=frequency)
    return call_route(api_create_reminder, convert=reminder_dict, reminder=reminder)


@mcp.tool(annotations=ToolAnnotations(read_only_hint=False, destructive_hint=False, idempotent_hint=True))
def update_reminder(reminder_id: int, time: datetime | None = None, frequency: Frequency | None = None,
                    name: str | None = None, note: str | None = None) -> dict:
    """Change a reminder's first-dose time (local, no timezone), frequency, name and/or note.

    Only the values given are changed. Get reminder_id from list_reminders.
    """
    check_reminder_text(name, note)
    changes = {}
    if time is not None:
        changes["reminder_time"] = time.replace(tzinfo=None)
    if frequency is not None:
        changes["frequency"] = frequency
    if name is not None:
        changes["name"] = name.strip()
    if note is not None:
        changes["message"] = note.strip()
    if not changes:
        raise ToolError("Give at least one thing to change: time, frequency, name or note.")
    return call_route(api_update_reminder, convert=reminder_dict,
                      reminder_id=reminder_id, reminder_update=ReminderUpdate(**changes))


@mcp.tool(annotations=ToolAnnotations(read_only_hint=False, destructive_hint=False, idempotent_hint=True))
def undo_taken(reminder_id: int) -> str:
    """Undo "taken" on a reminder, like the Undo button, so its current dose shows as not taken."""
    call_route(api_update_reminder, reminder_id=reminder_id, reminder_update=ReminderUpdate(isTaken=False))
    return f"Reminder {reminder_id} is no longer marked as taken."


@mcp.tool(annotations=ToolAnnotations(read_only_hint=False, destructive_hint=True, idempotent_hint=True))
def delete_reminder(reminder_id: int) -> str:
    """Permanently delete a reminder. The medication itself stays."""
    call_route(api_delete_reminder, reminder_id=reminder_id)
    return f"Deleted reminder {reminder_id}."

if __name__ == "__main__":
    mcp.run()