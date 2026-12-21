from database_utilis_related.models import (
    CareGiver,
    CaregiverInvite,
    Medication,
    Reminder,
    User,
)


def _register_login(client, email, name):
    client.post(
        "/users/register",
        json={"email": email, "password": "Passw0rd", "name": name},
    )
    token = client.post(
        "/login", data={"username": email, "password": "Passw0rd"}
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _add_med_and_reminder(client, headers):
    med = client.post(
        "/medications/", json={"name": "Aspirin", "dosage": "100mg"}, headers=headers
    ).json()
    resp = client.post(
        "/reminders/",
        json={
            "medication_id": med["id"],
            "name": "Morning dose",
            "reminder_time": "2026-09-12T08:00:00",
            "frequency": "DAILY",
            "message": "Take with water",
        },
        headers=headers,
    )
    assert resp.status_code == 200


def _link_caregiver(client, patient, caregiver):
    token = client.post("/caregivers/invite-links", headers=patient).json()["token"]
    resp = client.post(f"/caregivers/invite-links/{token}/accept", headers=caregiver)
    assert resp.status_code == 200


def test_delete_account_removes_everything_it_owns(client, db):
    patient = _register_login(client, "patient@example.com", "Patient")
    caregiver = _register_login(client, "cg@example.com", "Caregiver")
    other = _register_login(client, "other@example.com", "Other")
    patient_id = client.get("/me", headers=patient).json()["id"]

    _add_med_and_reminder(client, patient)
    _link_caregiver(client, patient, caregiver)  # the patient has a caregiver
    _link_caregiver(client, other, patient)  # and is a caregiver for someone else
    client.post("/caregivers/invite-links", headers=patient)  # plus an unused invite

    assert client.delete("/users/me", headers=patient).status_code == 204

    assert db.get(User, patient_id) is None
    assert db.query(Medication).filter_by(user_id=patient_id).count() == 0
    assert db.query(Reminder).filter_by(user_id=patient_id).count() == 0
    assert db.query(CaregiverInvite).filter_by(patient_id=patient_id).count() == 0
    assert (
        db.query(CareGiver)
        .filter((CareGiver.user_id == patient_id) | (CareGiver.cg_id == patient_id))
        .count()
        == 0
    )
    # The old token no longer works.
    assert client.get("/me", headers=patient).status_code == 401


def test_delete_account_leaves_other_users_alone(client, db):
    patient = _register_login(client, "patient@example.com", "Patient")
    other = _register_login(client, "other@example.com", "Other")
    _add_med_and_reminder(client, patient)
    _add_med_and_reminder(client, other)

    assert client.delete("/users/me", headers=patient).status_code == 204

    assert client.get("/me", headers=other).status_code == 200
    assert len(client.get("/medications/", headers=other).json()) == 1
    assert len(client.get("/reminders/", headers=other).json()) == 1


def test_delete_account_without_any_data(client, auth_headers):
    assert client.delete("/users/me", headers=auth_headers).status_code == 204
    assert client.get("/me", headers=auth_headers).status_code == 401
