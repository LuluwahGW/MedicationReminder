from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List

import database_utilis_related.models as models
from database_utilis_related.models import Reminder, Medication
from database_utilis_related.utils import get_db, get_current_user
from .reminder_schema import ReminderCreate, ReminderRead, ReminderUpdate
from .cleanup import cleanup_finished_reminders
from .delivery import mark_taken

router = APIRouter(prefix="/reminders", tags=["Reminders"])


@router.post("/", response_model=ReminderRead)
def create_reminder(reminder: ReminderCreate, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    # The medication being reminded about must belong to the caller.
    med = db.query(Medication).filter(
        Medication.id == reminder.medication_id,
        Medication.user_id == current_user.id,
    ).first()
    if not med:
        raise HTTPException(status_code=404, detail="Medication not found")

    new_reminder = Reminder(
        medication_id=reminder.medication_id,
        user_id=current_user.id,
        name=reminder.name,
        reminder_time=reminder.reminder_time,
        frequency=reminder.frequency,
        message=reminder.message,
    )
    db.add(new_reminder)
    db.commit()
    db.refresh(new_reminder)
    return new_reminder


@router.get("/", response_model=List[ReminderRead])
def get_reminders(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    cleanup_finished_reminders(db, current_user.id)
    return db.query(Reminder).filter(Reminder.user_id == current_user.id).all()


@router.patch("/{reminder_id}", response_model=ReminderRead)
def update_reminders(reminder_id : int, reminder_update : ReminderUpdate, db : Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):

    reminder = db.query(models.Reminder).filter(models.Reminder.id == reminder_id, models.Reminder.user_id == current_user.id).first() #filtering reminder id from db

    if not reminder:
        raise HTTPException(status_code=404, detail="Reminder not found")
    
    changes = reminder_update.model_dump(exclude_unset=True) #exclude_unset is only taking the value that the user sent (all null values except time)

    # Moving a reminder to another medication: that medication must belong to the caller too.
    if "medication_id" in changes:
        med = db.query(Medication).filter(
            Medication.id == changes["medication_id"],
            Medication.user_id == current_user.id,
        ).first()
        if not med:
            raise HTTPException(status_code=404, detail="Medication not found")

    for key, value in changes.items():
        setattr(reminder, key, value) #setting attributes values (reminder.message = "take with food")

    if changes.get("isTaken"):
        mark_taken(reminder)  # records when, so a repeating reminder's new dose counts as taken

    if "reminder_time" in changes or "frequency" in changes:
        reminder.last_notified_at = None  # a changed schedule gets its email again

    db.commit()
    db.refresh(reminder)
    return reminder  

@router.delete("/{reminder_id}")
def deleted_reminder(reminder_id : int, db: Session = Depends(get_db),current_user : models.User = Depends(get_current_user)):
    reminder = db.query(models.Reminder).filter(models.Reminder.id == reminder_id, models.Reminder.user_id == current_user.id).first() #filtering reminder id from db

    if not reminder:
        raise HTTPException(status_code=404, detail="Reminder not found")
    
    db.delete(reminder)
    db.commit()
    return {"detail":"reminder deleted successfully"}