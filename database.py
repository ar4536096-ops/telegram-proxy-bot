"""SQLite (async) storage for proxies."""
from __future__ import annotations

import time
from typing import Any, Iterable, Optional

import aiosqlite

SCHEMA = """
CREATE TABLE IF NOT EXISTS proxies (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    type        TEXT    NOT NULL DEFAULT 'mtproto',   -- mtproto | socks
    server      TEXT    NOT NULL,
    port        INTEGER NOT NULL,
    secret      TEXT    NOT NULL DEFAULT '',
    username    TEXT    NOT NULL DEFAULT '',
    password    TEXT    NOT NULL DEFAULT '',
    label       TEXT    NOT NULL DEFAULT '',
    status      TEXT    NOT NULL DEFAULT 'active',    -- active | used
    ping_ms     INTEGER,
    uses        INTEGER NOT NULL DEFAULT 0,
    fail_streak INTEGER NOT NULL DEFAULT 0,
    auto_used   INTEGER NOT NULL DEFAULT 0,
    created_at  REAL    NOT NULL,
    updated_at  REAL    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_proxies_status ON proxies(status);
"""

EDITABLE_FIELDS = {
    "type", "server", "port", "secret", "username", "password",
    "label", "wheel_label", "status", "ping_ms", "fail_streak", "auto_used",
}


def _now() -> float:
    return time.time()


class Database:
    def __init__(self, path: str) -> None:
        self.path = path
        self._db: Optional[aiosqlite.Connection] = None

    # ---------------------------------------------------------------- setup
    async def connect(self) -> None:
        self._db = await aiosqlite.connect(self.path)
        self._db.row_factory = aiosqlite.Row
        await self._db.execute("PRAGMA journal_mode=WAL")
        await self._db.executescript(SCHEMA)
        # lightweight migrations
        cur = await self._db.execute("PRAGMA table_info(proxies)")
        cols = {row[1] for row in await cur.fetchall()}
        if "wheel_label" not in cols:
            await self._db.execute(
                "ALTER TABLE proxies ADD COLUMN wheel_label TEXT NOT NULL DEFAULT ''"
            )
        await self._db.commit()

    async def close(self) -> None:
        if self._db is not None:
            await self._db.close()
            self._db = None

    @property
    def db(self) -> aiosqlite.Connection:
        assert self._db is not None, "database is not connected"
        return self._db

    # --------------------------------------------------------------- CRUD
    async def add(self, data: dict[str, Any]) -> int:
        now = _now()
        cur = await self.db.execute(
            """INSERT INTO proxies
               (type, server, port, secret, username, password, label,
                status, ping_ms, uses, fail_streak, auto_used, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                data.get("type", "mtproto"),
                data["server"],
                int(data["port"]),
                data.get("secret", "") or "",
                data.get("username", "") or "",
                data.get("password", "") or "",
                data.get("label", "") or "",
                data.get("status", "active") or "active",
                data.get("ping_ms"),
                int(data.get("uses", 0) or 0),
                int(data.get("fail_streak", 0) or 0),
                int(data.get("auto_used", 0) or 0),
                now,
                now,
            ),
        )
        await self.db.commit()
        return int(cur.lastrowid or 0)

    async def update(self, pid: int, fields: dict[str, Any]) -> bool:
        keys = [k for k in fields if k in EDITABLE_FIELDS]
        if not keys:
            return False
        sets = ", ".join(f"{k}=?" for k in keys)
        params = [fields[k] for k in keys] + [_now(), pid]
        cur = await self.db.execute(
            f"UPDATE proxies SET {sets}, updated_at=? WHERE id=?", params
        )
        await self.db.commit()
        return cur.rowcount > 0

    async def get(self, pid: int) -> Optional[dict[str, Any]]:
        cur = await self.db.execute("SELECT * FROM proxies WHERE id=?", (pid,))
        row = await cur.fetchone()
        return dict(row) if row else None

    async def delete(self, pid: int) -> bool:
        cur = await self.db.execute("DELETE FROM proxies WHERE id=?", (pid,))
        await self.db.commit()
        return cur.rowcount > 0

    async def list(
        self,
        status: Optional[str] = None,
        search: Optional[str] = None,
        limit: Optional[int] = None,
        offset: int = 0,
        statuses: Optional[Iterable[str]] = None,
    ) -> list[dict[str, Any]]:
        sql = "SELECT * FROM proxies"
        where: list[str] = []
        args: list[Any] = []
        if statuses is not None:
            statuses = list(statuses)
            where.append(f"status IN ({','.join('?' * len(statuses))})")
            args.extend(statuses)
        elif status and status != "all":
            where.append("status=?")
            args.append(status)
        if search:
            where.append("(label LIKE ? OR server LIKE ? OR CAST(port AS TEXT) LIKE ?)")
            like = f"%{search}%"
            args.extend([like, like, like])
        if where:
            sql += " WHERE " + " AND ".join(where)
        sql += " ORDER BY status='active' DESC, ping_ms IS NULL, ping_ms ASC, id DESC"
        if limit is not None:
            sql += " LIMIT ? OFFSET ?"
            args.extend([limit, offset])
        cur = await self.db.execute(sql, args)
        rows = await cur.fetchall()
        return [dict(r) for r in rows]

    async def count(self, status: Optional[str] = None) -> int:
        if status and status != "all":
            cur = await self.db.execute(
                "SELECT COUNT(*) FROM proxies WHERE status=?", (status,)
            )
        else:
            cur = await self.db.execute("SELECT COUNT(*) FROM proxies")
        row = await cur.fetchone()
        return int(row[0])

    # ------------------------------------------------------------- actions
    async def touch_use(self, pid: int) -> None:
        await self.db.execute(
            "UPDATE proxies SET uses = uses + 1, updated_at=? WHERE id=?",
            (_now(), pid),
        )
        await self.db.commit()

    async def record_ping(self, pid: int, ms: Optional[int], ok: bool) -> None:
        row = await self.get(pid)
        if not row:
            return
        if ok:
            fields: dict[str, Any] = {"ping_ms": ms, "fail_streak": 0}
            if row["status"] == "used" and row.get("auto_used"):
                fields["status"] = "active"
                fields["auto_used"] = 0
            await self.update(pid, fields)
        else:
            streak = int(row.get("fail_streak") or 0) + 1
            fields = {"ping_ms": None, "fail_streak": streak}
            if streak >= 2 and row["status"] == "active":
                fields["status"] = "used"
                fields["auto_used"] = 1
            await self.update(pid, fields)

    async def stats(self) -> dict[str, Any]:
        cur = await self.db.execute(
            """SELECT COUNT(*) AS total,
                      COALESCE(SUM(status='active'), 0) AS active,
                      COALESCE(SUM(status='used'), 0)   AS used,
                      COALESCE(AVG(ping_ms), 0)         AS avg_ping,
                      COALESCE(SUM(uses), 0)            AS uses
               FROM proxies"""
        )
        row = await cur.fetchone()
        return {
            "total": int(row["total"]),
            "active": int(row["active"]),
            "used": int(row["used"]),
            "avg_ping": round(float(row["avg_ping"] or 0)),
            "uses": int(row["uses"]),
        }

    # ------------------------------------------------------------ demo seed
    async def seed_if_empty(self, rows: list[dict[str, Any]]) -> None:
        if await self.count() == 0:
            for r in rows:
                await self.add(r)
