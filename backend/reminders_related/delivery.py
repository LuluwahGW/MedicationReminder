"""Email reminders to users when a dose is due.

Reminder times are stored without a timezone and mean "wall-clock time" for the user (the
frontend works the same way). The server compares them with its own local time, or with
REMINDER_TIMEZONE (an IANA name such as Europe/London) when that is set.

A background loop (started from main.py) calls send_due_reminders() every
REMINDER_CHECK_SECONDS. Each dose is emailed once: the dose time is recorded in
reminders.last_notified_at. Doses older than REMINDER_GRACE_MINUTES (default 60) are skipped,
so a server that was off all night does not send a pile of stale emails.

Run it by hand to test your email settings:
    python -m reminders_related.delivery --send-test you@example.com
"""
import asyncio
import calendar
import logging
import os
import sys
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

import database_utilis_related.models as models
from database_utilis_related.database import SessionLocal
from reminders_related import mailer

log = logging.getLogger("reminders")

# Marking a dose taken up to this long before its time still counts for that dose
# (same rule as the frontend).
EARLY_TAKE_WINDOW = timedelta(hours=3)


# ---------------------------------------------------------------- time helpers
def _tz() -> ZoneInfo | None:
    name = os.getenv("REMINDER_TIMEZONE")
    return ZoneInfo(name) if name else None


def local_now() -> datetime:
    """Current wall-clock time (naive), in REMINDER_TIMEZONE or the server's timezone."""
    return datetime.now(_tz()).replace(tzinfo=None)


def db_time_to_local(dt: datetime | None) -> datetime | None:
    """Database timestamps (created_at/updated_at) are UTC; convert to naive local wall-clock."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(_tz()).replace(tzinfo=None)


def _add_months(base: datetime, months: int, day: int) -> datetime:
    """Move `months` ahead, clamping the day to the month's length (Jan 31 -> Feb 28)."""
    index = base.year * 12 + (base.month - 1) + months
    year, month = divmod(index, 12)
    month += 1
    return base.replace(year=year, month=month, day=min(day, calendar.monthrange(year, month)[1]))


def last_occurrence(start: datetime, frequency: str, at: datetime) -> datetime | None:
    """The most recent scheduled dose at or before `at`, or None if the first one is still ahead."""
    if start > at:
        return None
    if frequency == "ONCE":
        return start
    if frequency in ("DAILY", "WEEKLY"):
        step = timedelta(days=1 if frequency == "DAILY" else 7)
        return start + step * ((at - start) // step)
    # MONTHLY
    months = (at.year - start.year) * 12 + (at.month - start.month)
    dose = _add_months(start, months, start.day)
    if dose > at:
        dose = _add_months(start, months - 1, start.day)
    return dose


def is_taken(reminder: models.Reminder, dose: datetime) -> bool:
    """Taken for this dose? (isTaken was set no earlier than EARLY_TAKE_WINDOW before it.)"""
    if not reminder.isTaken:
        return False
    marked = db_time_to_local(reminder.updated_at or reminder.created_at)
    return marked is not None and marked >= dose - EARLY_TAKE_WINDOW


def mark_taken(reminder: models.Reminder) -> None:
    """Mark the current dose taken. Always stamps the time: for a repeating reminder isTaken may
    already be True from an earlier dose, and without a fresh updated_at the new dose stays due."""
    reminder.isTaken = True
    reminder.updated_at = datetime.now(timezone.utc)


# ---------------------------------------------------------------- delivery
def _grace() -> timedelta:
    return timedelta(minutes=int(os.getenv("REMINDER_GRACE_MINUTES") or 60))


def _compose(user: models.User, med: models.Medication, reminder: models.Reminder, dose: datetime) -> tuple[str, str]:
    lines = [f"Hi {user.name or 'there'},", "", f"It's time to take {med.name} ({med.dosage})."]
    if reminder.message:
        lines += ["", f"Note: {reminder.message}"]
    lines += ["", f"Reminder: {reminder.name} - scheduled for {dose:%A %d %B at %H:%M}."]
    app_url = os.getenv("APP_URL")
    if app_url:
        lines += ["", f"Open the app to mark it as taken: {app_url}"]
    lines += ["", "- Medication Reminder"]
    return f"Time for {med.name}", "\n".join(lines)


def send_due_reminders(db: Session, now: datetime | None = None, send=None) -> int:
    """Email every reminder that is due and not yet notified. Returns how many were sent."""
    now = now or local_now()
    send = send or mailer.send_email
    sent = 0

    rows = (
        db.query(models.Reminder, models.Medication, models.User)
        .join(models.Medication, models.Reminder.medication_id == models.Medication.id)
        .join(models.User, models.Reminder.user_id == models.User.id)
        .filter(
            models.Reminder.reminder_time <= now,
            models.Medication.archived.is_not(True),
            models.User.email_reminders.is_(True),
        )
        .all()
    )
    for reminder, med, user in rows:
        dose = last_occurrence(reminder.reminder_time, reminder.frequency.value, now)
        if dose is None or now - dose > _grace():
            continue
        if reminder.last_notified_at and reminder.last_notified_at >= dose:
            continue  # already emailed for this dose
        if is_taken(reminder, dose):
            continue
        subject, body = _compose(user, med, reminder, dose)
        try:
            send(user.email, subject, body)
        except Exception:  # keep going; it is retried on the next tick while inside the grace window
            log.exception("could not email reminder %s to user %s", reminder.id, user.id)
            continue
        reminder.last_notified_at = dose
        db.commit()
        sent += 1
        log.info("emailed reminder %s (%s) to user %s", reminder.id, med.name, user.id)
    return sent


def reminders_enabled() -> bool:
    off = (os.getenv("REMINDERS_ENABLED") or "true").strip().lower() in ("0", "false", "no", "off")
    return not off and mailer.mail_backend() is not None


def _tick() -> int:
    db = SessionLocal()
    try:
        return send_due_reminders(db)
    finally:
        db.close()


def _show_logs() -> None:
    """uvicorn only shows its own logs; make ours (INFO) visible in the same terminal."""
    if not log.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("REMINDERS: %(message)s"))
        log.addHandler(handler)
        log.setLevel(logging.INFO)
        log.propagate = False


async def run_reminder_loop() -> None:
    _show_logs()
    interval = int(os.getenv("REMINDER_CHECK_SECONDS") or 30)
    log.info("email reminders on (backend=%s, every %ss)", mailer.mail_backend(), interval)
    while True:
        try:
            await asyncio.to_thread(_tick)
        except Exception:
            log.exception("reminder check failed")
        await asyncio.sleep(interval)


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--send-test":
        mailer.send_email(sys.argv[2], "Medication Reminder test", "If you can read this, email reminders are set up.")
        print(f"Sent a test email to {sys.argv[2]}")
    else:
        print("usage: python -m reminders_related.delivery --send-test you@example.com")
