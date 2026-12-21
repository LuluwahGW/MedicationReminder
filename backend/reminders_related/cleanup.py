"""Clear away one-time reminders that are finished.

A ONCE reminder that was marked taken is deleted after the day it belongs to is over: the
later of its scheduled day and the day it was marked taken, in local time. Until midnight it
stays visible, so the Undo button still works.

A medication left with no reminders by this is archived, not deleted, so the user can restore
it from the Archived tab. Medications that never had a reminder are not touched.

It runs for one user whenever their reminders or medications are listed, so it needs no
background job.
"""
from datetime import datetime

from sqlalchemy.orm import Session

import database_utilis_related.models as models
from reminders_related.delivery import db_time_to_local, is_taken, local_now


def cleanup_finished_reminders(db: Session, user_id: int, now: datetime | None = None) -> int:
    """Delete this user's finished one-time reminders. Returns how many were deleted."""
    today = (now or local_now()).date()

    candidates = db.query(models.Reminder).filter(
        models.Reminder.user_id == user_id,
        models.Reminder.frequency == models.FrequencyEnum.ONCE,
        models.Reminder.isTaken.is_(True),
    ).all()

    emptied_meds = set()
    deleted = 0
    for reminder in candidates:
        dose = reminder.reminder_time
        if not is_taken(reminder, dose):
            continue  # marked taken long before the dose: the app still shows it as pending
        marked = db_time_to_local(reminder.updated_at or reminder.created_at)
        if today > max(dose.date(), marked.date()):
            emptied_meds.add(reminder.medication_id)
            db.delete(reminder)
            deleted += 1

    if not deleted:
        return 0
    db.flush()

    for med_id in emptied_meds:
        still_used = db.query(models.Reminder).filter(models.Reminder.medication_id == med_id).first()
        med = db.get(models.Medication, med_id)
        if med and not still_used and not med.archived:
            med.archived = True

    db.commit()
    return deleted
