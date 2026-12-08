"""Configuration loaded from environment variables (.env)."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def _parse_admin_ids(raw: str) -> set[int]:
    ids: set[int] = set()
    for part in raw.replace(";", ",").replace("،", ",").split(","):
        part = part.strip()
        if part.lstrip("-").isdigit():
            ids.add(int(part))
    return ids


class Config:
    def __init__(self) -> None:
        self.bot_token: str = os.getenv("BOT_TOKEN", "").strip()
        self.admin_ids: set[int] = _parse_admin_ids(os.getenv("ADMIN_IDS", ""))
        self.port: int = int(os.getenv("PORT", "8080"))
        self.db_path: str = os.getenv("DB_PATH", str(BASE_DIR / "proxies.db"))
        self.web_only: bool = os.getenv("WEB_ONLY", "").strip().lower() in {"1", "true", "yes", "on"}
        self.app_title: str = os.getenv("APP_TITLE", "پروکسی پرسرعت تلگرام")
        self.ping_interval: int = int(os.getenv("PING_INTERVAL", "300"))
        self.ping_timeout: float = float(os.getenv("PING_TIMEOUT", "4"))
        self.webapp_dir: Path = BASE_DIR / "webapp"
        # Demo mode: no bot token or WEB_ONLY → panel works with X-Demo header,
        # sample data is seeded so the UI can be previewed without Telegram.
        self.demo_mode: bool = self.web_only or not self.bot_token

    @property
    def base_url(self) -> str:
        """BASE_URL read fresh from .env on every access.

        The trycloudflare watchdog rewrites BASE_URL when the tunnel
        restarts (new hostname) — reading it live means bot links and
        menu buttons pick up the new URL without restarting the bot.
        """
        try:
            with open(BASE_DIR / ".env", "r", encoding="utf-8") as fh:
                for line in fh:
                    line = line.strip()
                    if line.startswith("BASE_URL="):
                        val = line.split("=", 1)[1].strip().strip("\"'")
                        if val:
                            return val.rstrip("/")
        except OSError:
            pass
        return os.getenv("BASE_URL", "http://localhost:8080").strip().rstrip("/")

    @property
    def user_app_url(self) -> str:
        return f"{self.base_url}/app"

    @property
    def admin_app_url(self) -> str:
        return f"{self.base_url}/panel"

    def is_admin(self, user_id: int | None) -> bool:
        return user_id is not None and bool(self.admin_ids) and user_id in self.admin_ids
