"""The MCP server's tools, called through a real MCP client against the test database."""
import asyncio
from datetime import timedelta
import json

import pytest
from mcp import Client
from sqlalchemy.orm import sessionmaker

import mcpServer
from reminders_related.delivery import local_now


def call(tool, args=None):
    """Call one tool through a real MCP client and return the result."""
    async def run():
        async with Client(mcpServer.mcp) as client:
            return await client.call_tool(tool, args or {})
    return asyncio.run(run())


@pytest.fixture()
def reminder_id(client, auth_headers, db, monkeypatch):
    """Point the server at the test database and test user, and create one due reminder."""
    monkeypatch.setattr(mcpServer, "SessionLocal", sessionmaker(bind=db.get_bind()))
    monkeypatch.setenv("MEDREMINDER_USER_EMAIL", "test@example.com")

    med = client.post("/medications/", json={"name": "Vitamin D", "dosage": "1 tablet"},
                      headers=auth_headers).json()
    an_hour_ago = (local_now() - timedelta(hours=1)).replace(microsecond=0)
    reminder = client.post("/reminders/", json={
        "medication_id": med["id"], "name": "Morning", "message": "with food",
        "reminder_time": an_hour_ago.isoformat(), "frequency": "DAILY",
    }, headers=auth_headers).json()
    return reminder["id"]


def test_server_offers_the_right_tools():
    async def run():
        async with Client(mcpServer.mcp) as client:
            return await client.list_tools()
    names = {tool.name for tool in asyncio.run(run()).tools}
    assert names == {
        "whoami", "list_medications", "list_reminders", "mark_taken", "add_medication",
        "update_medication", "archive_medication", "restore_medication", "delete_medication",
        "add_reminder", "update_reminder", "undo_taken", "delete_reminder",
    }

def test_list_medications(reminder_id):
    meds = call("list_medications").structured_content["result"]
    assert [m["name"] for m in meds] == ["Vitamin D"]


def test_a_dose_from_an_hour_ago_is_due(reminder_id):
    reminders = call("list_reminders").structured_content["result"]
    assert reminders[0]["reminder_id"] == reminder_id
    assert reminders[0]["status"] == "due"


def test_mark_taken_marks_it_once(reminder_id):
    first = call("mark_taken", {"reminder_id": reminder_id})
    assert "Marked Morning as taken" in first.content[0].text

    second = call("mark_taken", {"reminder_id": reminder_id})
    assert "already marked as taken" in second.content[0].text

    assert call("list_reminders").structured_content["result"][0]["status"] == "taken"


def test_cannot_mark_another_users_reminder(reminder_id, client, monkeypatch):
    client.post("/users/register", json={"email": "other@example.com", "password": "Passw0rd", "name": "Other"})
    monkeypatch.setenv("MEDREMINDER_USER_EMAIL", "other@example.com")

    result = call("mark_taken", {"reminder_id": reminder_id})
    assert result.is_error
    assert "No reminder" in result.content[0].text


def test_missing_email_setting_gives_a_clear_error(reminder_id, monkeypatch):
    monkeypatch.delenv("MEDREMINDER_USER_EMAIL")
    result = call("whoami")
    assert result.is_error
    assert "MEDREMINDER_USER_EMAIL" in result.content[0].text

def test_add_medication_refuses_duplicates(reminder_id):
    added = json.loads(call("add_medication", {"name": "Aspirin", "dosage": "100mg"}).content[0].text)
    assert added["name"] == "Aspirin"

    again = call("add_medication", {"name": "aspirin", "dosage": "100mg"})
    assert again.is_error and "already have" in again.content[0].text


def test_medication_edit_archive_restore_delete(reminder_id, client, auth_headers):
    med_id = call("list_medications").structured_content["result"][0]["id"]

    updated = json.loads(call("update_medication", {"medication_id": med_id, "dosage": "2 tablets"}).content[0].text)
    assert updated["dosage"] == "2 tablets" and updated["name"] == "Vitamin D"

    assert "archived" in call("archive_medication", {"medication_id": med_id}).content[0].text
    assert call("list_medications").structured_content["result"] == []

    restored = json.loads(call("restore_medication", {"medication_id": med_id}).content[0].text)
    assert restored["archived"] is False

    assert call("update_medication", {"medication_id": 99999, "dosage": "1"}).is_error

    call("delete_medication", {"medication_id": med_id})
    assert client.get("/reminders/", headers=auth_headers).json() == []  # its reminders went too


def test_reminder_add_edit_undo_delete(reminder_id):
    med_id = call("list_medications").structured_content["result"][0]["id"]

    added = json.loads(call("add_reminder", {
        "medication_id": med_id, "time": "2030-01-01T21:00", "frequency": "DAILY", "note": "after dinner",
    }).content[0].text)
    assert added["name"] == "Vitamin D"  # defaults to the medication's name
    assert added["frequency"] == "DAILY" and added["first_dose"] == "Tue 01 Jan 2030 21:00"

    edited = json.loads(call("update_reminder", {"reminder_id": added["reminder_id"], "frequency": "WEEKLY"}).content[0].text)
    assert edited["frequency"] == "WEEKLY" and edited["note"] == "after dinner"

    call("mark_taken", {"reminder_id": reminder_id})
    call("undo_taken", {"reminder_id": reminder_id})
    statuses = {r["reminder_id"]: r["status"] for r in call("list_reminders").structured_content["result"]}
    assert statuses[reminder_id] == "due"

    call("delete_reminder", {"reminder_id": added["reminder_id"]})
    assert added["reminder_id"] not in {r["reminder_id"] for r in call("list_reminders").structured_content["result"]}


def test_reminder_tools_refuse_bad_input(reminder_id):
    assert call("add_reminder", {"medication_id": 99999, "time": "2030-01-01T08:00"}).is_error
    assert call("add_reminder", {"medication_id": 1, "time": "2030-01-01T08:00", "frequency": "HOURLY"}).is_error
    assert call("update_reminder", {"reminder_id": reminder_id}).is_error  # nothing to change
    assert call("delete_reminder", {"reminder_id": 99999}).is_error
