"""Emailing reminders when a dose is due."""
from datetime import datetime, timedelta

import pytest

import database_utilis_related.models as models
from database_utilis_related.database import upgrade_legacy_sqlite
from reminders_related import delivery, mailer
from reminders_related.delivery import last_occurrence, send_due_reminders

NOW = datetime(2026, 3, 10, 8, 5)  # five minutes after an 08:00 dose


@pytest.fixture(autouse=True)
def utc(monkeypatch):
    monkeypatch.setenv("REMINDER_TIMEZONE", "UTC")
    monkeypatch.delenv("REMINDER_GRACE_MINUTES", raising=False)
    monkeypatch.delenv("APP_URL", raising=False)


class Outbox:
    def __init__(self, fail=False):
        self.sent, self.fail = [], fail

    def __call__(self, to, subject, body):
        if self.fail:
            raise RuntimeError("smtp down")
        self.sent.append((to, subject, body))


def make_reminder(db, start=datetime(2026, 3, 10, 8, 0), frequency=models.FrequencyEnum.ONCE,
                  archived=False, email_reminders=True, email="a@example.com"):
    user = models.User(email=email, name="Ada", password="x", email_reminders=email_reminders)
    db.add(user)
    db.flush()
    med = models.Medication(user_id=user.id, name="Vitamin D", dosage="1 tablet", archived=archived)
    db.add(med)
    db.flush()
    reminder = models.Reminder(medication_id=med.id, user_id=user.id, name="Morning", message="with food",
                               reminder_time=start, frequency=frequency)
    db.add(reminder)
    db.commit()
    return reminder


# ---------------------------------------------------------------- schedule maths
def test_last_occurrence_for_each_frequency():
    start = datetime(2026, 1, 31, 8, 0)
    assert last_occurrence(start, "ONCE", datetime(2026, 5, 1)) == start
    assert last_occurrence(start, "DAILY", datetime(2026, 2, 3, 9, 0)) == datetime(2026, 2, 3, 8, 0)
    assert last_occurrence(start, "DAILY", datetime(2026, 2, 3, 7, 59)) == datetime(2026, 2, 2, 8, 0)
    assert last_occurrence(start, "WEEKLY", datetime(2026, 2, 13, 12, 0)) == datetime(2026, 2, 7, 8, 0)
    assert last_occurrence(start, "MONTHLY", datetime(2026, 3, 1, 0, 0)) == datetime(2026, 2, 28, 8, 0)  # clamped
    assert last_occurrence(start, "MONTHLY", datetime(2026, 3, 31, 8, 0)) == datetime(2026, 3, 31, 8, 0)
    assert last_occurrence(start, "DAILY", datetime(2026, 1, 31, 7, 0)) is None  # first dose still ahead


# ---------------------------------------------------------------- sending
def test_due_reminder_is_emailed_once(db):
    make_reminder(db)
    out = Outbox()
    assert send_due_reminders(db, NOW, out) == 1
    to, subject, body = out.sent[0]
    assert to == "a@example.com"
    assert subject == "Time for Vitamin D"
    assert "1 tablet" in body and "with food" in body and "Hi Ada" in body
    assert send_due_reminders(db, NOW + timedelta(minutes=1), out) == 0  # no duplicate
    assert len(out.sent) == 1


def test_not_due_yet_is_not_sent(db):
    make_reminder(db, start=datetime(2026, 3, 10, 9, 0))
    assert send_due_reminders(db, NOW, Outbox()) == 0


def test_daily_reminder_is_sent_again_the_next_day(db):
    make_reminder(db, frequency=models.FrequencyEnum.DAILY)
    out = Outbox()
    assert send_due_reminders(db, NOW, out) == 1
    assert send_due_reminders(db, NOW + timedelta(hours=3), out) == 0
    assert send_due_reminders(db, NOW + timedelta(days=1), out) == 1


def test_old_doses_are_skipped_after_downtime(db):
    make_reminder(db)
    assert send_due_reminders(db, NOW + timedelta(hours=5), Outbox()) == 0  # beyond the 60 min grace


def test_grace_window_is_configurable(db, monkeypatch):
    monkeypatch.setenv("REMINDER_GRACE_MINUTES", "600")
    make_reminder(db)
    assert send_due_reminders(db, NOW + timedelta(hours=5), Outbox()) == 1


def test_taken_dose_is_not_emailed(db):
    reminder = make_reminder(db)
    reminder.isTaken = True
    reminder.updated_at = datetime(2026, 3, 10, 6, 30)  # marked taken 1.5h before the dose
    db.commit()
    assert send_due_reminders(db, NOW, Outbox()) == 0


def test_stale_taken_flag_does_not_hide_the_next_dose(db):
    reminder = make_reminder(db, frequency=models.FrequencyEnum.DAILY)
    reminder.isTaken = True
    reminder.updated_at = datetime(2026, 3, 9, 8, 10)  # taken yesterday
    db.commit()
    assert send_due_reminders(db, NOW, Outbox()) == 1


def test_archived_medication_and_opted_out_users_get_nothing(db):
    make_reminder(db, archived=True, email="a@example.com")
    make_reminder(db, email_reminders=False, email="b@example.com")
    assert send_due_reminders(db, NOW, Outbox()) == 0


def test_failed_send_is_retried_on_the_next_check(db):
    make_reminder(db)
    assert send_due_reminders(db, NOW, Outbox(fail=True)) == 0
    good = Outbox()
    assert send_due_reminders(db, NOW + timedelta(minutes=1), good) == 1
    assert len(good.sent) == 1


def test_app_url_is_included_when_configured(db, monkeypatch):
    monkeypatch.setenv("APP_URL", "https://meds.example.com")
    make_reminder(db)
    out = Outbox()
    send_due_reminders(db, NOW, out)
    assert "https://meds.example.com" in out.sent[0][2]


# ---------------------------------------------------------------- API integration
def test_editing_the_schedule_resets_notification_state(client, auth_headers, db):
    med = client.post("/medications/", json={"name": "Aspirin", "dosage": "100mg"}, headers=auth_headers).json()
    reminder = client.post("/reminders/", json={
        "medication_id": med["id"], "name": "AM", "reminder_time": "2026-03-10T08:00:00",
        "frequency": "DAILY", "message": "water",
    }, headers=auth_headers).json()
    row = db.get(models.Reminder, reminder["id"])
    row.last_notified_at = datetime(2026, 3, 10, 8, 0)
    db.commit()

    client.patch(f"/reminders/{reminder['id']}", json={"message": "with food"}, headers=auth_headers)
    db.expire_all()
    assert db.get(models.Reminder, reminder["id"]).last_notified_at is not None  # message only: unchanged

    client.patch(f"/reminders/{reminder['id']}", json={"reminder_time": "2026-03-10T09:00:00"}, headers=auth_headers)
    db.expire_all()
    assert db.get(models.Reminder, reminder["id"]).last_notified_at is None


def test_user_can_turn_reminder_emails_off(client, auth_headers):
    assert client.get("/me", headers=auth_headers).json()["email_reminders"] is True
    resp = client.patch("/users/me", json={"email_reminders": False}, headers=auth_headers)
    assert resp.status_code == 200 and resp.json()["email_reminders"] is False
    assert client.get("/me", headers=auth_headers).json()["email_reminders"] is False
    # an explicit null must not break the NOT NULL column
    assert client.patch("/users/me", json={"email_reminders": None}, headers=auth_headers).status_code == 200


# ---------------------------------------------------------------- mailer and switches
def test_reminders_are_off_unless_email_is_configured(monkeypatch):
    for name in ("SMTP_HOST", "MAIL_BACKEND"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("REMINDERS_ENABLED", "true")
    assert delivery.reminders_enabled() is False
    monkeypatch.setenv("MAIL_BACKEND", "console")
    assert delivery.reminders_enabled() is True
    monkeypatch.setenv("REMINDERS_ENABLED", "false")
    assert delivery.reminders_enabled() is False


def test_console_backend_prints_the_email(monkeypatch, capsys):
    monkeypatch.setenv("MAIL_BACKEND", "console")
    mailer.send_email("a@example.com", "Time for X", "body text")
    out = capsys.readouterr().out
    assert "To: a@example.com" in out and "Time for X" in out and "body text" in out


def test_smtp_backend_uses_starttls_login_and_sends(monkeypatch):
    calls = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=None, context=None):
            calls.append(("connect", host, port))

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def starttls(self, context=None):
            calls.append(("starttls",))

        def login(self, user, password):
            calls.append(("login", user, password))

        def send_message(self, msg):
            calls.append(("send", msg["To"], msg["Subject"], msg["From"]))

    monkeypatch.setattr(mailer.smtplib, "SMTP", FakeSMTP)
    monkeypatch.delenv("MAIL_BACKEND", raising=False)
    for name, value in {"SMTP_HOST": "smtp.example.com", "SMTP_PORT": "587", "SMTP_USERNAME": "me@example.com",
                        "SMTP_PASSWORD": "pw", "SMTP_FROM": "Meds <me@example.com>"}.items():
        monkeypatch.setenv(name, value)

    mailer.send_email("a@example.com", "Subject", "Body")
    assert calls == [
        ("connect", "smtp.example.com", 587),
        ("starttls",),
        ("login", "me@example.com", "pw"),
        ("send", "a@example.com", "Subject", "Meds <me@example.com>"),
    ]


def test_sending_without_configuration_raises(monkeypatch):
    monkeypatch.delenv("SMTP_HOST", raising=False)
    monkeypatch.delenv("MAIL_BACKEND", raising=False)
    with pytest.raises(RuntimeError):
        mailer.send_email("a@example.com", "s", "b")


# ---------------------------------------------------------------- old databases
def test_old_sqlite_files_get_the_new_columns(tmp_path):
    from sqlalchemy import create_engine, text

    eng = create_engine(f"sqlite:///{tmp_path/'old.db'}")
    with eng.begin() as conn:
        conn.execute(text("CREATE TABLE users (id INTEGER PRIMARY KEY, email VARCHAR(255) NOT NULL)"))
        conn.execute(text("CREATE TABLE reminders (id INTEGER PRIMARY KEY, name VARCHAR(50))"))
        conn.execute(text("INSERT INTO users (email) VALUES ('old@example.com')"))
    upgrade_legacy_sqlite(eng)
    upgrade_legacy_sqlite(eng)  # harmless to repeat
    with eng.connect() as conn:
        assert conn.execute(text("SELECT email_reminders FROM users")).scalar() == 1
        conn.execute(text("SELECT last_notified_at FROM reminders"))
