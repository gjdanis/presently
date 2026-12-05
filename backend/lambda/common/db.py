"""Database connection and utilities."""

import os
import time
from collections.abc import Generator
from contextlib import contextmanager
from typing import Any

import psycopg2
from psycopg2 import pool
from psycopg2.extras import RealDictCursor

from .logger import setup_logger

# Global connection pool
_connection_pool: pool.SimpleConnectionPool | None = None

# A pooled connection idle for longer than this gets a quick "SELECT 1" before reuse.
# Neon suspends idle databases and drops their connections, so a warm Lambda can be
# holding a dead connection; back-to-back queries within a request skip the check.
STALE_AFTER_SECONDS = 5.0

# When each pooled connection was last handed back (keyed by id(conn))
_last_used: dict[int, float] = {}

logger = setup_logger(__name__)


def get_connection_pool() -> pool.SimpleConnectionPool:
    """Get or create the database connection pool."""
    global _connection_pool

    if _connection_pool is None:
        database_url = os.environ.get("DATABASE_URL")
        if not database_url:
            raise ValueError("DATABASE_URL environment variable is not set")

        _connection_pool = psycopg2.pool.SimpleConnectionPool(
            minconn=1,
            maxconn=5,
            dsn=database_url,
            # Fail fast instead of hanging if the network path to the database goes silent:
            # give up connecting after 10 s, and on a send the server never acknowledges after
            # 10 s (e.g. a health-check ping on a silently dropped connection). These only
            # cover network silence, not slow queries.
            connect_timeout=10,
            tcp_user_timeout=10000,
        )

    return _connection_pool


@contextmanager
def get_db_connection() -> Generator[Any, None, None]:
    """
    Get a database connection from the pool.

    Usage:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM profiles")
                results = cur.fetchall()
    """
    pool_instance = get_connection_pool()
    conn = _checkout_live_connection(pool_instance)

    try:
        yield conn
        conn.commit()
    except Exception:
        # A dead connection can't roll back; trying would replace the real error
        # with "connection already closed"
        if not conn.closed:
            conn.rollback()
        raise
    finally:
        _last_used[id(conn)] = time.monotonic()
        # Closed connections are dropped instead of going back into the pool
        pool_instance.putconn(conn, close=bool(conn.closed))


def _ping(conn: Any) -> bool:
    """Whether the connection still works (one cheap round trip)."""
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT 1")
        conn.rollback()  # end the transaction psycopg2 opened for the ping
        return True
    except psycopg2.Error:
        return False


def _checkout_live_connection(pool_instance: pool.SimpleConnectionPool) -> Any:
    """
    Get a pooled connection that still works, replacing any the server has dropped.

    Recently used connections are trusted as-is; older ones are pinged first.
    """
    # Each pooled connection could be dead, so allow one try per possible connection plus a fresh one
    for _ in range(pool_instance.maxconn + 1):
        conn = pool_instance.getconn()
        idle_seconds = time.monotonic() - _last_used.get(id(conn), 0.0)
        if not conn.closed and (idle_seconds < STALE_AFTER_SECONDS or _ping(conn)):
            return conn
        logger.info("Replacing a dropped database connection")
        _last_used.pop(id(conn), None)
        pool_instance.putconn(conn, close=True)
    # Every attempt failed; let the next getconn's error (e.g. database unreachable) surface
    return pool_instance.getconn()


@contextmanager
def get_db_cursor(dict_cursor: bool = True) -> Generator[Any, None, None]:
    """
    Get a database cursor with automatic connection handling.

    Args:
        dict_cursor: If True, use RealDictCursor for dict-like results

    Usage:
        with get_db_cursor() as cur:
            cur.execute("SELECT * FROM profiles WHERE id = %s", (user_id,))
            result = cur.fetchone()
    """
    with get_db_connection() as conn:
        cursor_factory = RealDictCursor if dict_cursor else None
        cursor = conn.cursor(cursor_factory=cursor_factory)
        try:
            yield cursor
        finally:
            cursor.close()


def execute_query(
    query: str, params: tuple[Any, ...] | None = None, fetch_one: bool = False
) -> Any:
    """
    Execute a query and return results.

    Args:
        query: SQL query string
        params: Query parameters
        fetch_one: If True, return single row; otherwise return all rows

    Returns:
        Single dict (if fetch_one=True) or list of dicts
    """
    logger.debug(f"Executing query: {query.strip()[:100]}...")

    try:
        with get_db_cursor() as cur:
            cur.execute(query, params or ())
            if fetch_one:
                result = cur.fetchone()
                logger.debug(f"Query returned: {1 if result else 0} row")
                return result
            results = cur.fetchall()
            logger.debug(f"Query returned: {len(results)} rows")
            return results
    except Exception as e:
        logger.exception(f"Database query failed: {str(e)}")
        raise


def execute_insert(query: str, params: tuple[Any, ...]) -> Any:
    """
    Execute an INSERT query and return the inserted row.

    Args:
        query: SQL INSERT query with RETURNING clause
        params: Query parameters

    Returns:
        Dict of inserted row
    """
    logger.debug(f"Executing INSERT: {query.strip()[:100]}...")

    try:
        with get_db_cursor() as cur:
            cur.execute(query, params)
            result = cur.fetchone()
            logger.debug("INSERT successful")
            return result
    except Exception as e:
        logger.exception(f"Database INSERT failed: {str(e)}")
        raise


def execute_update(query: str, params: tuple[Any, ...]) -> int:
    """
    Execute an UPDATE query and return number of affected rows.

    Args:
        query: SQL UPDATE query
        params: Query parameters

    Returns:
        Number of affected rows
    """
    logger.debug(f"Executing UPDATE: {query.strip()[:100]}...")

    try:
        with get_db_cursor() as cur:
            cur.execute(query, params)
            rowcount = cur.rowcount
            logger.debug(f"UPDATE affected {rowcount} rows")
            return rowcount
    except Exception as e:
        logger.exception(f"Database UPDATE failed: {str(e)}")
        raise


def execute_delete(query: str, params: tuple[Any, ...]) -> int:
    """
    Execute a DELETE query and return number of affected rows.

    Args:
        query: SQL DELETE query
        params: Query parameters

    Returns:
        Number of affected rows
    """
    logger.debug(f"Executing DELETE: {query.strip()[:100]}...")

    try:
        with get_db_cursor() as cur:
            cur.execute(query, params)
            rowcount = cur.rowcount
            logger.debug(f"DELETE affected {rowcount} rows")
            return rowcount
    except Exception as e:
        logger.exception(f"Database DELETE failed: {str(e)}")
        raise
