"""SPAStaticFiles serves a built frontend next to the API (backend/static is built locally)."""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from main import SPAStaticFiles

BROWSER = {"Accept": "text/html,application/xhtml+xml"}  # what a browser sends on page load


@pytest.fixture()
def spa_client(tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<html><title>app shell</title></html>")
    (tmp_path / "assets" / "app.js").write_text("console.log('hi')")

    app = FastAPI()

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.post("/login")
    def login():
        return {"api": True}

    app.mount("/", SPAStaticFiles(directory=tmp_path, html=True), name="frontend")
    return TestClient(app)


def test_root_and_assets_are_served(spa_client):
    root = spa_client.get("/")
    assert root.status_code == 200 and "app shell" in root.text
    assert spa_client.get("/assets/app.js").status_code == 200


def test_client_side_routes_fall_back_to_the_app(spa_client):
    for path in ("/dashboard", "/reminders", "/invite/some-token", "/login"):
        resp = spa_client.get(path, headers=BROWSER)
        assert resp.status_code == 200, path
        assert "app shell" in resp.text, path


def test_api_routes_win_over_the_app(spa_client):
    assert spa_client.get("/health").json() == {"status": "ok"}
    # GET /login is the page, POST /login is the API.
    assert spa_client.post("/login").json() == {"api": True}


def test_non_browser_and_missing_files_are_real_404s(spa_client):
    assert spa_client.get("/dashboard").status_code == 404  # API client, not a page load
    assert spa_client.get("/assets/missing.js", headers=BROWSER).status_code == 404


def test_main_app_root_responds(client):
    # The app (HTML) when backend/static is built, otherwise the API info JSON.
    assert client.get("/").status_code == 200


def test_main_app_api_routes_are_unaffected(client):
    assert client.get("/health").json()["status"] == "ok"
    assert client.get("/reminders/").status_code == 401
    bad = client.post("/login", data={"username": "nobody@example.com", "password": "Wrong1234"})
    assert bad.status_code == 401
