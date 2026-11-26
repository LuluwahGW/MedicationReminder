import asyncio
import contextlib
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security.oauth2 import OAuth2PasswordRequestForm
from fastapi.staticfiles import StaticFiles
from starlette.datastructures import Headers
from starlette.exceptions import HTTPException as StarletteHTTPException
from sqlalchemy.orm import Session

import database_utilis_related.models as models
from database_utilis_related.database import engine, Base, SessionLocal, upgrade_legacy_sqlite
from database_utilis_related.utils import (
    verify_password,
    create_access_token,
    get_db,
    get_current_user,
)
from caregiver_related import caregiver_route as caregiverRoute
from medications_related import medication_route as medicationRoute
from reminders_related import reminders_route as remindersRoute
from user_related import user_routes as userRoute
from motivationtext_related import motivationtext_route as motiveRoute
from reminders_related import delivery as reminderDelivery


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Create tables and load the canonical motivation quotes from JSON so a
    # fresh clone is ready to run with no manual seeding step.
    Base.metadata.create_all(bind=engine)
    upgrade_legacy_sqlite(engine)
    db = SessionLocal()
    try:
        added = motiveRoute.load_quotes_into_db(db)
        if added:
            print(f"Loaded {added} motivation quote(s) from file.")
    finally:
        db.close()

    # Email reminders run in the background while the server is up.
    reminder_task = None
    if reminderDelivery.reminders_enabled():
        reminder_task = asyncio.create_task(reminderDelivery.run_reminder_loop())
    else:
        print("Email reminders are off (set SMTP_HOST, or MAIL_BACKEND=console, to turn them on).")
    yield
    if reminder_task:
        reminder_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await reminder_task


app = FastAPI(title="Medication Reminder API", lifespan=lifespan)

def _csv_env(name: str) -> list[str]:
    raw = os.getenv(name) or ""
    return [item.strip() for item in raw.split(",") if item.strip()]


# Browser origins allowed to call the API.
# - CORS_ORIGINS: comma-separated origins, e.g. the URL of a deployed frontend.
# - CORS_ORIGIN_REGEX: one regex matching many origins (e.g. preview URLs).
# - If neither is set (local development) any http://localhost / 127.0.0.1 port is allowed,
#   so the Vite dev server works even when it falls back to another port.
origins = _csv_env("CORS_ORIGINS")
origin_regex = os.getenv("CORS_ORIGIN_REGEX") or None
if not origins and not origin_regex:
    origin_regex = r"^http://(localhost|127\.0\.0\.1)(:\d+)?$"

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(userRoute.router)
app.include_router(remindersRoute.router)
app.include_router(medicationRoute.router)
app.include_router(caregiverRoute.router)
app.include_router(motiveRoute.router)


@app.get("/health", tags=["Health"])
def read_root():
    return {"status": "ok", "service": "Medication Reminder API"}


def authenticate_user(email: str, password: str, db: Session):
    user = db.query(models.User).filter(models.User.email == email).first()
    if not user or not verify_password(password, user.password):
        return None
    return user


@app.post("/login", tags=["Auth"])
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = authenticate_user(form_data.username, form_data.password, db)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
        )
    access_token = create_access_token(data={"sub": str(user.id)})
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user_email": user.email,
    }


@app.get("/me", tags=["Auth"])
def read_current_user(current_user: models.User = Depends(get_current_user)):
    return {
        "id": current_user.id,
        "email": current_user.email,
        "name": current_user.name,
        "email_reminders": current_user.email_reminders,
    }


# Serve the built React frontend (backend/static, produced by scripts/build-frontend.sh) from
# the same app, so the site and the API share one URL and need no CORS. Set FRONTEND_DIR to
# serve a different folder with an index.html (e.g. archive/frontend-vanilla). If the folder has
# no index.html the app is API only. Mounted last so every API route above takes precedence.
class SPAStaticFiles(StaticFiles):
    """Static files that fall back to index.html for client-side routes (e.g. /dashboard)."""

    async def get_response(self, path, scope):
        try:
            return await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            # Only browser page loads (Accept: text/html) for page-like URLs fall back; API
            # clients and a missing /assets/x.js still get a real 404.
            wants_html = "text/html" in Headers(scope=scope).get("accept", "")
            if exc.status_code == 404 and wants_html and "." not in Path(path).name:
                return await super().get_response("index.html", scope)
            raise


FRONTEND_DIR = Path(os.getenv("FRONTEND_DIR") or Path(__file__).resolve().parent / "static")
if not FRONTEND_DIR.is_absolute():
    FRONTEND_DIR = (Path.cwd() / FRONTEND_DIR).resolve()

if (FRONTEND_DIR / "index.html").is_file():
    app.mount("/", SPAStaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
else:
    @app.get("/", tags=["Health"], include_in_schema=False)
    def api_root():
        return {"status": "ok", "service": "Medication Reminder API", "docs": "/docs"}
