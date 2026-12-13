"""Database engine, shared constants and the row helper."""

import os
from pathlib import Path

from sqlalchemy import URL, create_engine, text
from sqlalchemy.engine import Connection, make_url

from .config import PROJECT_ROOT

PROJECT = PROJECT_ROOT
ELC_TERM = "Spring 2027"
ELC_PREVIEW_TERMS = (ELC_TERM, "Fall 2027", "Spring 2028", "Fall 2028")
# The project-local cluster (see scripts/) lives outside OneDrive-synced folders.
LOCAL_POSTGRES_HOME = Path(os.environ.get("UNISLOT_PG_HOME") or Path(os.environ.get("LOCALAPPDATA", Path.home())) / "UniSlot" / "postgresql")
LOCAL_PASSWORD_FILE = Path(os.environ.get("PGPASSFILE", LOCAL_POSTGRES_HOME / "pgpass.conf"))

database_url = os.getenv("TIMETABLE_DATABASE_URL")
if database_url:
    connection_url = make_url(database_url)
    if connection_url.drivername == "postgresql":
        connection_url = connection_url.set(drivername="postgresql+psycopg")
    engine = create_engine(connection_url, pool_pre_ping=True)
else:
    engine = create_engine(
        URL.create(
            "postgresql+psycopg", username="postgres", host="127.0.0.1", port=55432,
            database="unislot", query={"passfile": str(LOCAL_PASSWORD_FILE), "connect_timeout": "5"},
        ),
        pool_pre_ping=True,
    )


def rows(connection: Connection, sql: str, **params) -> list[dict]:
    return [dict(row) for row in connection.execute(text(sql), params).mappings()]
