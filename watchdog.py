#!/usr/bin/env python3
"""Self-healing tunnel + Telegram menu-button watchdog.

trycloudflare quick tunnels die every few hours ("Tunnel not found") and
each death changes the hostname. This watchdog:

  1. health-checks BASE_URL every ~45s
  2. on failure: kills cloudflared, spawns a fresh tunnel, parses the
     new https://…trycloudflare.com URL, rewrites BASE_URL in .env
  3. re-registers the Telegram menu button (global + admin chat) to the
     new /app URL — both as MenuButtonWebApp

config.Config reads BASE_URL live from .env, so the running bot picks up
the new URL for its inline buttons without a restart.
"""
from __future__ import annotations

import json
import re
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ENV_PATH = ROOT / ".env"
CLOUDFLARED = "/tmp/cloudflared"
TUNNEL_LOG = Path("/tmp/tunnel.log")
LOCAL_HEALTH = "http://localhost:8080/api/health"
TUNNEL_PATTERN = "cloudflared tunnel --url"
MENU_TEXT = "🌐 پروکسی‌ها"
CHECK_SECONDS = 45
_global_menu_logged = False


def log(msg: str) -> None:
    print(f"[watchdog {time.strftime('%H:%M:%S')}] {msg}", flush=True)


def env_get(key: str, default: str = "") -> str:
    try:
        for line in ENV_PATH.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line.startswith(key + "="):
                return line.split("=", 1)[1].strip().strip("\"'")
    except OSError:
        pass
    return default


def env_set_base(url: str) -> None:
    try:
        lines = ENV_PATH.read_text(encoding="utf-8").splitlines()
    except OSError:
        lines = []
    out, found = [], False
    for line in lines:
        if line.strip().startswith("BASE_URL="):
            out.append(f"BASE_URL={url}")
            found = True
        else:
            out.append(line)
    if not found:
        out.append(f"BASE_URL={url}")
    ENV_PATH.write_text("\n".join(out) + "\n", encoding="utf-8")


def api(method: str, payload: dict | None = None, timeout: int = 15) -> dict:
    token = env_get("BOT_TOKEN")
    url = f"https://api.telegram.org/bot{token}/{method}"
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(
        url, data=data, headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.load(resp)


def health_ok(base: str, timeout: int = 8) -> bool:
    try:
        with urllib.request.urlopen(base + "/api/health", timeout=timeout) as resp:
            return resp.status == 200
    except Exception:
        return False


def local_ok() -> bool:
    try:
        with urllib.request.urlopen(LOCAL_HEALTH, timeout=5) as resp:
            return resp.status == 200
    except Exception:
        return False


def kill_tunnel() -> None:
    subprocess.run(
        ["pkill", "-f", TUNNEL_PATTERN],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    time.sleep(1.5)


def spawn_tunnel() -> str | None:
    """Start cloudflared, wait for the fresh trycloudflare URL."""
    kill_tunnel()
    try:
        logf = open(TUNNEL_LOG, "w")
    except OSError:
        return None
    subprocess.Popen(
        [CLOUDFLARED, "tunnel", "--url", "http://localhost:8080", "--no-autoupdate"],
        stdout=logf, stderr=logf, stdin=subprocess.DEVNULL,
        start_new_session=True,
    )
    for _ in range(45):
        time.sleep(1)
        try:
            text = TUNNEL_LOG.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        m = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", text)
        if m:
            return m.group(0)
    return None


def menu_body(base: str, chat_id: int | None = None) -> dict:
    body: dict = {
        "menu_button": {
            "type": "web_app",
            "text": MENU_TEXT,
            "web_app": {"url": base + "/app"},
        }
    }
    if chat_id is not None:
        body["chat_id"] = chat_id
    return body


def menu_correct(result: dict, base: str) -> bool:
    return (
        result.get("type") == "web_app"
        and (result.get("web_app") or {}).get("url") == base + "/app"
    )


def ensure_menu(base: str) -> None:
    """Global menu button + admin's per-chat override → new URL."""
    admin_id = None
    raw = env_get("ADMIN_IDS", "")
    for part in re.split(r"[;,،]", raw):
        part = part.strip()
        if part.lstrip("-").isdigit():
            admin_id = int(part)
            break
    # global (Telegram may refuse to persist web_app as the bot-wide
    # default until a Main Mini App is configured in BotFather — we keep
    # retrying cheaply but only log the first attempt per process life)
    global _global_menu_logged
    try:
        res = api("getChatMenuButton").get("result", {})
        if not menu_correct(res, base):
            api("setChatMenuButton", menu_body(base))
            if not _global_menu_logged:
                _global_menu_logged = True
                log("menu button (global) attempted → " + base + "/app")
    except (urllib.error.URLError, OSError, KeyError, json.JSONDecodeError) as e:
        log(f"menu global check failed: {e}")
    # admin per-chat override (stale URL from old /menu runs)
    if admin_id:
        try:
            res = api(f"getChatMenuButton?chat_id={admin_id}").get("result", {})
            if not menu_correct(res, base):
                api("setChatMenuButton", menu_body(base, chat_id=admin_id))
                log(f"menu button (chat {admin_id}) re-registered")
        except (urllib.error.URLError, OSError, KeyError, json.JSONDecodeError) as e:
            log(f"menu admin-chat check failed: {e}")


def ensure_tunnel() -> str | None:
    base = env_get("BASE_URL")
    if base and health_ok(base):
        return base
    log("tunnel DOWN — respawning fresh tunnel…")
    if not local_ok():
        log("local server down too — cannot serve tunnel; retrying later")
        return None
    new_url = spawn_tunnel()
    if not new_url:
        log("spawn failed: no URL in tunnel log")
        return None
    env_set_base(new_url)
    log(f"new tunnel: {new_url}")
    # wait for edge to serve
    for _ in range(15):
        if health_ok(new_url):
            break
        time.sleep(2)
    else:
        log("tunnel registered but health not OK yet (will keep checking)")
    ensure_menu(new_url)
    return new_url


def main() -> None:
    log("watchdog started")
    cycle = 0
    while True:
        try:
            base = ensure_tunnel()
            if base and cycle % 7 == 0:   # ~every 5 min when healthy
                ensure_menu(base)
            cycle += 1
        except Exception as e:  # noqa: BLE001 — never die
            log(f"cycle error: {e!r}")
        time.sleep(CHECK_SECONDS)


if __name__ == "__main__":
    main()
