"""Integration tests for database connection handling (common/db.py)."""

from typing import Any

import common.db as db
import psycopg2
import pytest


def _kill_pooled_connection(test_db_url: str) -> None:
    """Terminate the idle pooled connection on the server, as Neon does when it suspends."""
    pooled = db.get_connection_pool()._pool[0]
    admin = psycopg2.connect(test_db_url)
    admin.autocommit = True
    with admin.cursor() as cur:
        cur.execute("SELECT pg_terminate_backend(%s)", (pooled.get_backend_pid(),))
    admin.close()


@pytest.fixture
def fresh_pool(db_connection: Any) -> Any:
    """Start each test with its own pool, and close it afterwards."""
    if db._connection_pool:
        db._connection_pool.closeall()
    db._connection_pool = None
    yield
    if db._connection_pool:
        db._connection_pool.closeall()
    db._connection_pool = None


def test_dead_pooled_connection_is_replaced(fresh_pool: None, test_db_url: str, monkeypatch: Any) -> None:
    """A query succeeds even if the pooled connection was dropped by the server while idle."""
    # Treat every pooled connection as idle long enough to be checked
    monkeypatch.setattr(db, "STALE_AFTER_SECONDS", 0, raising=False)
    assert db.execute_query("SELECT 1 AS ok", fetch_one=True)["ok"] == 1

    _kill_pooled_connection(test_db_url)

    assert db.execute_query("SELECT 2 AS ok", fetch_one=True)["ok"] == 2


def test_recently_used_connection_is_not_pinged(fresh_pool: None, monkeypatch: Any) -> None:
    """Back-to-back queries reuse the connection without an extra health-check round trip."""
    monkeypatch.setattr(db, "STALE_AFTER_SECONDS", 3600, raising=False)
    db.execute_query("SELECT 1")
    pings: list[str] = []
    original = db._ping
    monkeypatch.setattr(db, "_ping", lambda conn: pings.append("ping") or original(conn))

    db.execute_query("SELECT 1")

    assert pings == []


def test_error_on_dead_connection_is_not_hidden(fresh_pool: None, test_db_url: str, monkeypatch: Any) -> None:
    """If a connection dies mid-request, the original database error surfaces (not 'already closed')."""
    monkeypatch.setattr(db, "STALE_AFTER_SECONDS", 3600, raising=False)  # skip the health check
    db.execute_query("SELECT 1")
    _kill_pooled_connection(test_db_url)

    with pytest.raises(psycopg2.OperationalError):
        db.execute_query("SELECT 1")

    # And the pool recovers for the next request
    assert db.execute_query("SELECT 3 AS ok", fetch_one=True)["ok"] == 3
