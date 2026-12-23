from datetime import datetime, timedelta, timezone

import database_utilis_related.models as models


def _med(client, headers):
    return client.post(
        "/medications/", json={"name": "Aspirin", "dosage": "100mg"}, headers=headers
    ).json()


def test_reminder_flow(client, auth_headers):
    med = _med(client, auth_headers)
    resp = client.post(
        "/reminders/",
        json={
            "medication_id": med["id"],
            "name": "Morning dose",
            "reminder_time": "2026-09-12T08:00:00",
            "frequency": "DAILY",
            "message": "Take with water",
        },
        headers=auth_headers,
    )
    assert resp.status_code == 200
    reminder = resp.json()
    assert reminder["isTaken"] is False

    resp = client.get("/reminders/", headers=auth_headers)
    assert resp.status_code == 200
    assert len(resp.json()) == 1

    resp = client.patch(
        f"/reminders/{reminder['id']}", json={"isTaken": True}, headers=auth_headers
    )
    assert resp.status_code == 200
    assert resp.json()["isTaken"] is True
    assert resp.json()["id"] == reminder["id"]  # full object, not just the update

    assert client.delete(
        f"/reminders/{reminder['id']}", headers=auth_headers
    ).status_code == 200


def test_reminder_rejects_medication_of_another_user(client, auth_headers):
    client.post(
        "/users/register",
        json={"email": "other@example.com", "password": "Secret123", "name": "O"},
    )
    token = client.post(
        "/login", data={"username": "other@example.com", "password": "Secret123"}
    ).json()["access_token"]
    other_med = _med(client, {"Authorization": f"Bearer {token}"})

    resp = client.post(
        "/reminders/",
        json={
            "medication_id": other_med["id"],
            "name": "x",
            "reminder_time": "2026-09-12T08:00:00",
            "frequency": "ONCE",
            "message": "x",
        },
        headers=auth_headers,
    )
    assert resp.status_code == 404



def test_reminder_cannot_be_moved_to_another_users_medication(client, auth_headers):
    mine = _med(client, auth_headers)
    reminder = client.post(
        "/reminders/",
        json={"medication_id": mine["id"], "name": "x", "reminder_time": "2026-09-12T08:00:00",
              "frequency": "ONCE", "message": "x"},
        headers=auth_headers,
    ).json()

    client.post("/users/register", json={"email": "other@example.com", "password": "Secret123", "name": "O"})
    token = client.post(
        "/login", data={"username": "other@example.com", "password": "Secret123"}
    ).json()["access_token"]
    other_med = _med(client, {"Authorization": f"Bearer {token}"})

    resp = client.patch(f"/reminders/{reminder['id']}", json={"medication_id": other_med["id"]}, headers=auth_headers)
    assert resp.status_code == 404

    unchanged = client.get("/reminders/", headers=auth_headers).json()[0]
    assert unchanged["medication_id"] == mine["id"]

def test_marking_a_daily_reminder_taken_again_the_next_day_counts(client, auth_headers, db):
    med = client.post("/medications/", json={"name": "Vitamin D", "dosage": "1"}, headers=auth_headers).json()
    reminder = client.post(
        "/reminders/",
        json={"medication_id": med["id"], "name": "Daily", "reminder_time": "2026-01-01T08:00:00",
              "frequency": "DAILY", "message": "x"},
        headers=auth_headers,
    ).json()
    client.patch(f"/reminders/{reminder['id']}", json={"isTaken": True}, headers=auth_headers)

    # Pretend that was two days ago: isTaken is still True, but for an old dose.
    old = datetime.now(timezone.utc) - timedelta(days=2)
    row = db.get(models.Reminder, reminder["id"])
    row.updated_at = old
    db.commit()

    client.patch(f"/reminders/{reminder['id']}", json={"isTaken": True}, headers=auth_headers)
    db.expire_all()
    stamped = db.get(models.Reminder, reminder["id"]).updated_at
    assert stamped.replace(tzinfo=timezone.utc) > old + timedelta(days=1)


def test_motivation_random_returns_a_quote(client):
    resp = client.get("/motivation/random")
    assert resp.status_code == 200
    assert isinstance(resp.json(), str)
    assert len(resp.json()) > 0


def test_motivation_post_endpoint_is_gone(client, auth_headers):
    resp = client.post("/motivation/", json={"message_text": "hi"}, headers=auth_headers)
    # Not an API route any more; the static frontend mount answers non-GET with 405.
    assert resp.status_code in (404, 405)
