"""The MCP server's tools, called through a real MCP client against the test database."""
import asyncio
from datetime import timedelta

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
    assert names == {"whoami", "list_medications", "list_reminders", "mark_taken"}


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