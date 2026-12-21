"""Finished one-time reminders are cleared at the end of their day."""
from datetime import datetime

import pytest

import database_utilis_related.models as models
from reminders_related.cleanup import cleanup_finished_reminders

DOSE = datetime(2026, 3, 10, 8, 0)
TAKEN_AT = datetime(2026, 3, 10, 8, 15)
SAME_DAY = datetime(2026, 3, 10, 23, 59)
NEXT_DAY = datetime(2026, 3, 11, 0, 1)


@pytest.fixture(autouse=True)
def utc(monkeypatch):
    monkeypatch.setenv("REMINDER_TIMEZONE", "UTC")


def make_user(db, email="a@example.com"):
    user = models.User(email=email, name="Ada", password="x")
    db.add(user)
    db.flush()
    return user


def make_med(db, user, name="Vitamin D"):
    med = models.Medication(user_id=user.id, name=name, dosage="1 tablet", archived=False)
    db.add(med)
    db.flush()
    return med


def make_reminder(db, user, med, frequency=models.FrequencyEnum.ONCE, start=DOSE, taken_at=TAKEN_AT):
    reminder = models.Reminder(
        medication_id=med.id, user_id=user.id, name="Morning", message="with food",
        reminder_time=start, frequency=frequency,
        isTaken=taken_at is not None, updated_at=taken_at,
    )
    db.add(reminder)
    db.commit()
    return reminder


def reminder_ids(db, user):
    return [r.id for r in db.query(models.Reminder).filter_by(user_id=user.id)]


def test_taken_one_time_reminder_stays_until_the_day_ends(db):
    user = make_user(db)
    med = make_med(db, user)
    make_reminder(db, user, med)

    assert cleanup_finished_reminders(db, user.id, SAME_DAY) == 0  # Undo still possible today
    assert len(reminder_ids(db, user)) == 1

    assert cleanup_finished_reminders(db, user.id, NEXT_DAY) == 1
    assert reminder_ids(db, user) == []


def test_medication_with_no_reminders_left_is_archived_not_deleted(db):
    user = make_user(db)
    med = make_med(db, user)
    make_reminder(db, user, med)

    cleanup_finished_reminders(db, user.id, NEXT_DAY)
    db.refresh(med)
    assert med.archived is True  # still there, restorable from the Archived tab


def test_medication_with_other_reminders_stays_current(db):
    user = make_user(db)
    med = make_med(db, user)
    make_reminder(db, user, med)
    make_reminder(db, user, med, frequency=models.FrequencyEnum.DAILY)

    assert cleanup_finished_reminders(db, user.id, NEXT_DAY) == 1
    db.refresh(med)
    assert med.archived is False
    assert len(reminder_ids(db, user)) == 1  # the daily one is kept


def test_untaken_and_recurring_reminders_are_kept(db):
    user = make_user(db)
    med = make_med(db, user)
    make_reminder(db, user, med, taken_at=None)  # missed one-time dose
    make_reminder(db, user, med, frequency=models.FrequencyEnum.DAILY)  # taken daily dose

    assert cleanup_finished_reminders(db, user.id, datetime(2026, 4, 1)) == 0
    assert len(reminder_ids(db, user)) == 2


def test_dose_marked_taken_early_waits_for_its_own_day(db):
    # Dose just after midnight, marked taken the evening before (inside the 3-hour window).
    user = make_user(db)
    med = make_med(db, user)
    make_reminder(db, user, med, start=datetime(2026, 3, 11, 0, 30), taken_at=datetime(2026, 3, 10, 22, 0))

    assert cleanup_finished_reminders(db, user.id, datetime(2026, 3, 11, 12, 0)) == 0
    assert cleanup_finished_reminders(db, user.id, datetime(2026, 3, 12, 0, 1)) == 1


def test_medication_that_never_had_reminders_is_not_archived(db):
    user = make_user(db)
    lonely = make_med(db, user, name="Ibuprofen")
    med = make_med(db, user)
    make_reminder(db, user, med)

    cleanup_finished_reminders(db, user.id, NEXT_DAY)
    db.refresh(lonely)
    assert lonely.archived is False


def test_only_the_given_users_reminders_are_cleared(db):
    ada, bob = make_user(db), make_user(db, "b@example.com")
    make_reminder(db, ada, make_med(db, ada))
    make_reminder(db, bob, make_med(db, bob))

    assert cleanup_finished_reminders(db, ada.id, NEXT_DAY) == 1
    assert len(reminder_ids(db, bob)) == 1


def test_listing_reminders_runs_the_cleanup(client, auth_headers, db):
    med = client.post("/medications/", json={"name": "Vitamin D", "dosage": "2"}, headers=auth_headers).json()
    reminder = client.post(
        "/reminders/",
        json={"medication_id": med["id"], "name": "Once", "reminder_time": "2020-01-01T08:00:00",
              "frequency": "ONCE", "message": "x"},
        headers=auth_headers,
    ).json()
    client.patch(f"/reminders/{reminder['id']}", json={"isTaken": True}, headers=auth_headers)
    # Pretend it was marked taken back on the day of the dose.
    row = db.get(models.Reminder, reminder["id"])
    row.updated_at = datetime(2020, 1, 1, 8, 5)
    db.commit()

    assert client.get("/reminders/", headers=auth_headers).json() == []
    assert client.get("/medications/me", headers=auth_headers).json() == []
    archived = client.get("/medications/archived", headers=auth_headers).json()
    assert [m["name"] for m in archived] == ["Vitamin D"]
