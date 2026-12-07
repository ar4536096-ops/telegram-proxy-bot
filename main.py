"""Entry point: web (mini-app API) + Telegram bot + background ping loop."""
from __future__ import annotations

import asyncio
import logging
import signal

from aiohttp import web

from config import Config
from database import Database
from proxy_utils import DEMO_PROXIES, tcp_ping
from webserver import create_app

log = logging.getLogger("proxybot")


async def ping_loop(db: Database, cfg: Config) -> None:
    """Periodically ping proxies; auto-mark unreachable ones as used."""
    while True:
        await asyncio.sleep(cfg.ping_interval)
        try:
            rows = await db.list(statuses=("active", "used"))
            if not rows:
                continue
            sem = asyncio.Semaphore(20)

            async def one(r: dict) -> None:
                async with sem:
                    ms = await tcp_ping(r["server"], r["port"], cfg.ping_timeout)
                    await db.record_ping(r["id"], ms, ok=ms is not None)

            await asyncio.gather(*(one(r) for r in rows))
            log.info("ping sweep done (%d proxies)", len(rows))
        except Exception:  # noqa: BLE001
            log.exception("ping sweep failed")


async def start_bot(cfg: Config, db: Database):
    from telegram.ext import ApplicationBuilder

    import bot_admin

    app = (
        ApplicationBuilder()
        .token(cfg.bot_token)
        .build()
    )
    app.bot_data["cfg"] = cfg
    app.bot_data["db"] = db
    bot_admin.register(app, cfg)

    await app.initialize()
    await app.start()
    assert app.updater is not None
    await app.updater.start_polling(drop_pending_updates=True)
    log.info("bot started (polling)")
    return app


async def main() -> None:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    cfg = Config()

    db = Database(cfg.db_path)
    await db.connect()

    if cfg.demo_mode:
        await db.seed_if_empty(DEMO_PROXIES)
        log.info("demo mode: sample data ready")

    aio_app = create_app(db, cfg)
    runner = web.AppRunner(aio_app, access_log=None)
    await runner.setup()
    site = web.TCPSite(runner, "0.0.0.0", cfg.port)
    await site.start()
    log.info("web on http://0.0.0.0:%s  (user: /app, admin: /panel)", cfg.port)

    tg_app = None
    ping_task = None
    if cfg.bot_token and not cfg.web_only:
        tg_app = await start_bot(cfg, db)
        ping_task = asyncio.create_task(ping_loop(db, cfg))
    else:
        log.info("bot disabled (WEB_ONLY or no BOT_TOKEN)")

    print(
        "\n"
        "╔══════════════════════════════════════════════╗\n"
        "║   Telegram Proxy Mini-App — running ✅        ║\n"
        f"║   user app : {cfg.base_url + '/app':<32} ║\n"
        f"║   admin    : {cfg.base_url + '/panel':<32} ║\n"
        "╚══════════════════════════════════════════════╝\n"
    )

    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop.set)
        except NotImplementedError:
            pass
    await stop.wait()

    log.info("shutting down…")
    if ping_task:
        ping_task.cancel()
    if tg_app is not None:
        assert tg_app.updater is not None
        await tg_app.updater.stop()
        await tg_app.stop()
        await tg_app.shutdown()
    await runner.cleanup()
    await db.close()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
