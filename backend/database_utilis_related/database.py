import os

from dotenv import load_dotenv
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker

load_dotenv()

# SQLite by default so the project runs with zero setup; override with a
# Postgres/MySQL URL in .env for a real deployment.
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./medications_db.db")

# Some hosts (e.g. Heroku-style URLs) hand out "postgres://", which SQLAlchemy 2 rejects.
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = "postgresql://" + DATABASE_URL[len("postgres://"):]

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(DATABASE_URL, connect_args=connect_args)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


# (table, column, DDL) for columns added after a SQLite file may have been created.
_LEGACY_COLUMNS = [
    # Links made before consent existed stay PENDING until the caregiver accepts.
    ("caregivers", "status", "status VARCHAR(8) NOT NULL DEFAULT 'PENDING'"),
    ("users", "email_reminders", "email_reminders BOOLEAN NOT NULL DEFAULT 1"),
    ("reminders", "last_notified_at", "last_notified_at DATETIME"),
]


def upgrade_legacy_sqlite(bind=engine):
    """Add columns introduced after a SQLite file was first created.

    `create_all` never alters existing tables, so an older local database would break on
    the newer columns listed in _LEGACY_COLUMNS. Running it again is harmless.
    (Other databases: use real migrations.)
    """
    if bind.dialect.name != "sqlite":
        return
    inspector = inspect(bind)
    tables = set(inspector.get_table_names())
    for table, column, ddl in _LEGACY_COLUMNS:
        if table not in tables:
            continue
        if column not in {c["name"] for c in inspector.get_columns(table)}:
            with bind.begin() as conn:
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {ddl}"))
