"""HTTP server: mini-app pages + JSON API (public & admin)."""
from __future__ import annotations

import hmac
import hashlib
import json
import os
import time
from typing import Any, Optional
from urllib.parse import parse_qsl

from aiohttp import web

from config import Config
from database import Database
from proxy_utils import (
    ProxyParseError,
    extract_links,
    parse_proxy,
    serialize,
    tcp_ping,
)

INIT_DATA_MAX_AGE = 24 * 3600  # seconds


# ------------------------------------------------------------------ initData
def validate_init_data(init_data: str, bot_token: str) -> Optional[dict]:
    """Official Telegram Mini App initData HMAC validation.

    secret_key = HMAC_SHA256(key='WebAppData', msg=bot_token)
    hash       = HMAC_SHA256(key=secret_key, msg=data_check_string)
    """
    try:
        pairs = parse_qsl(init_data, keep_blank_values=True)
    except Exception:
        return None
    if not pairs:
        return None
    received_hash = None
    items: list[tuple[str, str]] = []
    for k, v in pairs:
        if k == "hash":
            received_hash = v
        else:
            items.append((k, v))  # signature stays in the check string
    if not received_hash:
        return None
    data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(items))
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    calc = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(calc, received_hash):
        return None
    # freshness check
    auth_date = next((v for k, v in items if k == "auth_date"), "0")
    try:
        age = time.time() - int(auth_date)
    except ValueError:
        return None
    if age > INIT_DATA_MAX_AGE or age < -60:
        return None
    user_raw = next((v for k, v in items if k == "user"), None)
    if not user_raw:
        return {"id": 0, "first_name": ""}
    try:
        return json.loads(user_raw)
    except Exception:
        return None


class ApiError(Exception):
    """Raised inside handlers; converted to a JSON error by middleware."""

    def __init__(self, msg: str, status: int = 400) -> None:
        super().__init__(msg)
        self.msg = msg
        self.status = status


@web.middleware
async def api_error_middleware(request: web.Request, handler):
    try:
        return await handler(request)
    except ApiError as e:
        return err(e.msg, e.status)


async def require_admin(request: web.Request) -> dict:
    cfg: Config = request.app["cfg"]
    init_data = request.headers.get("X-Init-Data", "")
    if not init_data:
        if cfg.demo_mode and request.headers.get("X-Demo") == "1":
            return {"id": 0, "first_name": "مدیر نمونه"}
        raise ApiError("احراز هویت لازم است", status=401)
    if not cfg.bot_token:
        if cfg.demo_mode:
            return {"id": 0, "first_name": "مدیر نمونه"}
        raise ApiError("توکن ربات تنظیم نشده است", status=401)
    user = validate_init_data(init_data, cfg.bot_token)
    if not user:
        raise ApiError("امضای initData نامعتبر است", status=401)
    uid = int(user.get("id") or 0)
    if not cfg.is_admin(uid):
        raise ApiError("شما دسترسی مدیریت ندارید", status=403)
    return user


def ok(data: Any = None) -> web.Response:
    return web.json_response({"ok": True, "data": data}, dumps=lambda o: json.dumps(o, ensure_ascii=False))


def err(msg: str, status: int = 400) -> web.Response:
    return web.json_response(
        {"ok": False, "error": msg}, status=status, dumps=lambda o: json.dumps(o, ensure_ascii=False)
    )


# ------------------------------------------------------------------- routes
async def page(request: web.Request, name: str) -> web.FileResponse:
    path = request.app["cfg"].webapp_dir / name
    return web.FileResponse(path)


async def api_health(request: web.Request) -> web.Response:
    cfg: Config = request.app["cfg"]
    return ok({"demo": cfg.demo_mode, "title": cfg.app_title})


async def api_stats(request: web.Request) -> web.Response:
    db: Database = request.app["db"]
    return ok(await db.stats())


async def api_proxies(request: web.Request) -> web.Response:
    db: Database = request.app["db"]
    rows = await db.list(status="active")
    return ok([serialize(r, public=True) for r in rows])


async def api_click(request: web.Request) -> web.Response:
    db: Database = request.app["db"]
    pid = int(request.match_info["id"])
    row = await db.get(pid)
    if not row:
        return err("پروکسی پیدا نشد", status=404)
    await db.touch_use(pid)
    return ok(True)


# --------------------------------------------------- speed test (fallback)
async def speed_down(request: web.Request) -> web.StreamResponse:
    """Stream N random bytes — used by the mini-app speed test fallback."""
    try:
        n = int(request.query.get("bytes", "1048576"))
    except ValueError:
        n = 1048576
    n = max(1024, min(n, 50 * 1024 * 1024))
    resp = web.StreamResponse(
        headers={"Content-Type": "application/octet-stream", "Cache-Control": "no-store"}
    )
    await resp.prepare(request)
    block = os.urandom(65536)
    sent = 0
    while sent < n:
        piece = block if n - sent >= len(block) else block[: n - sent]
        await resp.write(piece)
        sent += len(piece)
    await resp.write_eof()
    return resp


async def speed_up(request: web.Request) -> web.Response:
    """Drain an upload body (speed-test fallback)."""
    while True:
        chunk = await request.content.read(65536)
        if not chunk:
            break
    return ok(True)


# ------------------------------------------------------------------ admin
async def admin_whoami(request: web.Request) -> web.Response:
    return ok(await require_admin(request))


async def admin_list(request: web.Request) -> web.Response:
    await require_admin(request)
    db: Database = request.app["db"]
    status = request.query.get("status", "all")
    search = request.query.get("q", "").strip()
    rows = await db.list(status=status or "all", search=search or None)
    return ok([serialize(r) for r in rows])


async def admin_stats(request: web.Request) -> web.Response:
    await require_admin(request)
    db: Database = request.app["db"]
    return ok(await db.stats())


async def admin_add(request: web.Request) -> web.Response:
    await require_admin(request)
    db: Database = request.app["db"]
    try:
        body = await request.json()
    except Exception:
        return err("بدنه درخواست نامعتبر است")
    text = str(body.get("input") or "")
    label = str(body.get("label") or "").strip()
    if not text.strip():
        return err("لینکی وارد نشده است")
    candidates, bad_lines = extract_links(text)
    if not candidates and not bad_lines:
        return err("لینکی پیدا نشد")
    added, errors = [], []
    for c in candidates:
        try:
            data = parse_proxy(c)
            data["label"] = label
            pid = await db.add(data)
            row = await db.get(pid)
            added.append(serialize(row))
        except ProxyParseError as e:
            errors.append(f"{c[:60]} → {e}")
    for b in bad_lines:
        errors.append(f"خط قابل شناسایی نیست: {b[:60]}")
    if not added:
        return err("هیچ پروکسی‌ای اضافه نشد:\n" + "\n".join(errors))
    return ok({"added": added, "errors": errors})


async def admin_update(request: web.Request) -> web.Response:
    await require_admin(request)
    db: Database = request.app["db"]
    pid = int(request.match_info["id"])
    row = await db.get(pid)
    if not row:
        return err("پروکسی پیدا نشد", status=404)
    try:
        body = await request.json()
    except Exception:
        return err("بدنه درخواست نامعتبر است")

    fields: dict[str, Any] = {}
    if "label" in body:
        fields["label"] = str(body.get("label") or "").strip()
    if "wheel_label" in body:
        fields["wheel_label"] = str(body.get("wheel_label") or "").strip()
    if "status" in body:
        st = str(body.get("status") or "")
        if st not in {"active", "used"}:
            return err("وضعیت نامعتبر است")
        fields["status"] = st
        fields["auto_used"] = 0
        fields["fail_streak"] = 0
    # link re-parse (only when one of the link fields is present)
    if any(k in body for k in ("type", "server", "port", "secret", "username", "password")):
        try:
            server = str(body.get("server") or row["server"]).strip()
            port = int(body.get("port") or row["port"])
            ptype = str(body.get("type") or row["type"]).strip() or row["type"]
            secret = str(body.get("secret", row.get("secret", "")) or "")
            username = str(body.get("username", row.get("username", "")) or "")
            password = str(body.get("password", row.get("password", "")) or "")
            probe = parse_proxy(
                _rebuild(ptype, server, port, secret, username, password)
            )
            fields.update({
                "type": probe["type"], "server": probe["server"], "port": probe["port"],
                "secret": probe["secret"], "username": probe["username"],
                "password": probe["password"],
            })
        except (ProxyParseError, ValueError) as e:
            return err(f"اطلاعات پروکسی نامعتبر است: {e}")
    if not fields:
        return err("چیزی برای ویرایش نیست")
    await db.update(pid, fields)
    return ok(serialize(await db.get(pid)))


def _rebuild(ptype: str, server: str, port: int, secret: str,
             username: str, password: str) -> str:
    if ptype == "mtproto":
        return f"mtproto://{server}:{port}?secret={secret}"
    if username:
        return f"socks5://{username}:{password}@{server}:{port}"
    return f"socks5://{server}:{port}"


async def admin_delete(request: web.Request) -> web.Response:
    await require_admin(request)
    db: Database = request.app["db"]
    pid = int(request.match_info["id"])
    if not await db.delete(pid):
        return err("پروکسی پیدا نشد", status=404)
    return ok(True)


async def admin_status(request: web.Request) -> web.Response:
    await require_admin(request)
    db: Database = request.app["db"]
    pid = int(request.match_info["id"])
    try:
        body = await request.json()
    except Exception:
        body = {}
    st = str(body.get("status") or "")
    if st not in {"active", "used"}:
        return err("وضعیت نامعتبر است")
    if not await db.update(pid, {"status": st, "auto_used": 0, "fail_streak": 0}):
        return err("پروکسی پیدا نشد", status=404)
    return ok(serialize(await db.get(pid)))


async def admin_ping_one(request: web.Request) -> web.Response:
    await require_admin(request)
    db: Database = request.app["db"]
    cfg: Config = request.app["cfg"]
    pid = int(request.match_info["id"])
    row = await db.get(pid)
    if not row:
        return err("پروکسی پیدا نشد", status=404)
    ms = await tcp_ping(row["server"], row["port"], cfg.ping_timeout)
    await db.record_ping(pid, ms, ok=ms is not None)
    return ok(serialize(await db.get(pid)))


async def admin_ping_all(request: web.Request) -> web.Response:
    await require_admin(request)
    db: Database = request.app["db"]
    cfg: Config = request.app["cfg"]
    rows = await db.list(statuses=("active", "used"))
    import asyncio
    sem = asyncio.Semaphore(20)

    async def one(r: dict) -> None:
        async with sem:
            ms = await tcp_ping(r["server"], r["port"], cfg.ping_timeout)
            await db.record_ping(r["id"], ms, ok=ms is not None)

    await asyncio.gather(*(one(r) for r in rows))
    stats = await db.stats()
    fresh = await db.list(statuses=("active", "used"))
    return ok({"stats": stats, "proxies": [serialize(r) for r in fresh]})


# ---------------------------------------------------------------- assembly
def create_app(db: Database, cfg: Config) -> web.Application:
    app = web.Application(middlewares=[api_error_middleware])
    app["db"] = db
    app["cfg"] = cfg

    app.router.add_get("/", lambda r: web.HTTPFound("/app"))
    app.router.add_get("/app", lambda r: page(r, "app.html"))
    app.router.add_get("/panel", lambda r: page(r, "panel.html"))
    app.router.add_static("/static/", path=cfg.webapp_dir, show_index=False)

    app.router.add_get("/api/health", api_health)
    app.router.add_get("/api/stats", api_stats)
    app.router.add_get("/api/proxies", api_proxies)
    app.router.add_post("/api/click/{id}", api_click)
    app.router.add_get("/api/speedtest", speed_down)
    app.router.add_post("/api/speedtest/up", speed_up)

    app.router.add_get("/api/admin/whoami", admin_whoami)
    app.router.add_get("/api/admin/stats", admin_stats)
    app.router.add_get("/api/admin/proxies", admin_list)
    app.router.add_post("/api/admin/proxies", admin_add)
    app.router.add_put("/api/admin/proxies/{id}", admin_update)
    app.router.add_delete("/api/admin/proxies/{id}", admin_delete)
    app.router.add_post("/api/admin/proxies/{id}/status", admin_status)
    app.router.add_post("/api/admin/proxies/{id}/ping", admin_ping_one)
    app.router.add_post("/api/admin/ping-all", admin_ping_all)
    return app
