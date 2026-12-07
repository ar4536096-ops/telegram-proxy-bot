"""Admin bot commands & inline management."""
from __future__ import annotations

import asyncio
import html
from typing import Optional

from telegram import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    Update,
    WebAppInfo,
)
from telegram.ext import (
    Application,
    CallbackQueryHandler,
    CommandHandler,
    ContextTypes,
)

from config import Config
from database import Database
from proxy_utils import (
    ProxyParseError,
    build_links,
    extract_links,
    parse_proxy,
    tcp_ping,
)

PAGE_SIZE = 6
STATUS_EMOJI = {"active": "🟢", "used": "🟠"}
STATUS_TEXT = {"active": "فعال", "used": "استفاده‌شده"}


def _esc(s: object) -> str:
    return html.escape(str(s or ""))


def _is_admin(update: Update, cfg: Config) -> bool:
    u = update.effective_user
    return cfg.is_admin(u.id if u else None)


def _deny(update: Update):
    return update.message.reply_text(
        "⛔ این دسترسی فقط برای مدیر ربات است.\n"
        "اگر مدیر هستید، ابتدا با /id شناسه بگیرید و در "
        "<code>.env</code> مقدار ADMIN_IDS را تنظیم کنید.",
    )


# ------------------------------------------------------------------ /panel
async def cmd_panel(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    cfg: Config = context.bot_data["cfg"]
    if not _is_admin(update, cfg):
        await _deny(update)
        return
    await update.message.reply_text(
        "🛠 <b>پنل مدیریت</b>\n\n"
        "افزودن، ویرایش، حذف، تغییر وضعیت و تست پینگ پروکسی‌ها — همه از داخل مینی‌اپ:",
        parse_mode="HTML",
        reply_markup=InlineKeyboardMarkup([[
            InlineKeyboardButton("🛠 باز کردن پنل مدیریت",
                                 web_app=WebAppInfo(url=cfg.admin_app_url))
        ]]),
    )


async def cmd_menu(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    from telegram import MenuButtonWebApp
    cfg: Config = context.bot_data["cfg"]
    if not _is_admin(update, cfg):
        await _deny(update)
        return
    await context.bot.set_chat_menu_button(
        chat_id=update.effective_chat.id,
        menu_button=MenuButtonWebApp(
            text="🌐 پروکسی‌ها",
            web_app=WebAppInfo(url=cfg.user_app_url),
        ),
    )
    await update.message.reply_text("✅ دکمهٔ منوی ربات روی مینی‌اپ پروکسی‌ها تنظیم شد.")


# ------------------------------------------------------------------- /add
async def cmd_add(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    cfg: Config = context.bot_data["cfg"]
    db: Database = context.bot_data["db"]
    if not _is_admin(update, cfg):
        await _deny(update)
        return

    # support replying to a message that contains links
    text = " ".join(context.args) if context.args else ""
    reply = update.message.reply_to_message
    if not text and reply:
        text = reply.text or reply.caption or ""
    # label syntax: label | links...
    label = ""
    if "|" in text:
        label, _, text = text.partition("|")
        label = label.strip()
    if not text.strip():
        await update.message.reply_text(
            "usage:\n"
            "<code>/add &lt;لینک پروکسی&gt;</code>\n"
            "<code>/add 🇩🇪 آلمان | &lt;لینک&gt;</code>\n"
            "یا روی پیامی که لینک دارد ریپلای کنید و /add بزنید.",
            parse_mode="HTML",
        )
        return

    candidates, bad_lines = extract_links(text)
    added, errors = [], []
    for c in candidates:
        try:
            data = parse_proxy(c)
            data["label"] = label
            pid = await db.add(data)
            row = await db.get(pid)
            added.append(row)
        except ProxyParseError as e:
            errors.append(f"<code>{_esc(c[:50])}</code> → {_esc(e)}")

    # ping fresh proxies quickly (concurrent)
    if added:
        async def _ping(row: dict):
            ms = await tcp_ping(row["server"], row["port"], 3.5)
            await db.record_ping(row["id"], ms, ok=ms is not None)
        await asyncio.gather(*(_ping(r) for r in added))

    lines: list[str] = []
    if added:
        lines.append(f"✅ <b>{len(added)} پروکسی اضافه شد:</b>")
        for r in added:
            r = await db.get(r["id"])
            ping = f"{r['ping_ms']}ms" if r["ping_ms"] is not None else "⛔ بدون پاسخ"
            ptype = "MTProto" if r["type"] == "mtproto" else "SOCKS5"
            lines.append(
                f"  <b>#{r['id']}</b> · {_esc(r['label'] or 'بدون برچسب')}\n"
                f"  {ptype} · <code>{_esc(r['server'])}:{r['port']}</code> · ⚡ {ping}"
            )
    if errors:
        lines.append("\n⚠️ <b>ناموفق:</b>")
        lines.extend(f"  • {e}" for e in errors[:8])
    await update.message.reply_text("\n".join(lines), parse_mode="HTML")


# ------------------------------------------------------------------ /list
def _list_keyboard(page: int, total_pages: int, rows: list[dict]) -> InlineKeyboardMarkup:
    kb: list[list[InlineKeyboardButton]] = []
    for r in rows:
        sid = r["id"]
        kb.append([
            InlineKeyboardButton(f"#{sid} · {r['label'] or r['server']}",
                                 callback_data=f"ainfo:{sid}"),
        ])
        kb.append([
            InlineKeyboardButton("🔄 تست", callback_data=f"aping:{sid}"),
            InlineKeyboardButton(
                f"{STATUS_EMOJI[r['status']]} {STATUS_TEXT[r['status']]}",
                callback_data=f"ast:{sid}",
            ),
            InlineKeyboardButton("🗑 حذف", callback_data=f"adel:{sid}"),
        ])
    nav: list[InlineKeyboardButton] = []
    if page > 0:
        nav.append(InlineKeyboardButton("◀️ قبلی", callback_data=f"alist:{page-1}"))
    nav.append(InlineKeyboardButton(f"{page+1}/{total_pages}", callback_data="anop"))
    if page < total_pages - 1:
        nav.append(InlineKeyboardButton("بعدی ▶️", callback_data=f"alist:{page+1}"))
    kb.append(nav)
    kb.append([InlineKeyboardButton("🛠 ویرایش کامل در پنل", callback_data="apanel")])
    return InlineKeyboardMarkup(kb)


async def _send_list(update: Update, context: ContextTypes.DEFAULT_TYPE, page: int = 0) -> None:
    db: Database = context.bot_data["db"]
    cfg: Config = context.bot_data["cfg"]
    rows = await db.list()
    total_pages = max(1, (len(rows) + PAGE_SIZE - 1) // PAGE_SIZE)
    page = max(0, min(page, total_pages - 1))
    chunk = rows[page * PAGE_SIZE:(page + 1) * PAGE_SIZE]
    stats = await db.stats()
    header = (
        f"📋 <b>لیست پروکسی‌ها</b> ({stats['active']} فعال / {stats['used']} استفاده‌شده)\n"
        f"برای ویرایش کامل از پنل استفاده کنید.\n"
    )
    if not chunk:
        header += "\n_(لیست خالی است)_"
    if update.callback_query:
        await update.callback_query.edit_message_text(
            header, parse_mode="HTML", reply_markup=_list_keyboard(page, total_pages, chunk)
        )
    else:
        await update.message.reply_text(
            header, parse_mode="HTML", reply_markup=_list_keyboard(page, total_pages, chunk)
        )


async def cmd_list(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not _is_admin(update, context.bot_data["cfg"]):
        await _deny(update)
        return
    await _send_list(update, context, 0)


# ------------------------------------------------------------ /del /status
async def cmd_del(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    cfg: Config = context.bot_data["cfg"]
    db: Database = context.bot_data["db"]
    if not _is_admin(update, cfg):
        await _deny(update)
        return
    if not context.args or not context.args[0].isdigit():
        await update.message.reply_text("usage: <code>/del 12</code>", parse_mode="HTML")
        return
    pid = int(context.args[0])
    row = await db.get(pid)
    if not row:
        await update.message.reply_text("❌ پروکسی پیدا نشد.")
        return
    await db.delete(pid)
    await update.message.reply_text(
        f"🗑 حذف شد: <b>#{pid}</b> · {_esc(row['label'] or row['server'])}",
        parse_mode="HTML",
    )


async def cmd_status(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    cfg: Config = context.bot_data["cfg"]
    db: Database = context.bot_data["db"]
    if not _is_admin(update, cfg):
        await _deny(update)
        return
    args = context.args
    if len(args) < 2 or not args[0].isdigit() or args[1] not in {"active", "used"}:
        await update.message.reply_text(
            "usage: <code>/status 12 active</code> یا <code>/status 12 used</code>",
            parse_mode="HTML",
        )
        return
    pid = int(args[0])
    if not await db.update(pid, {"status": args[1], "auto_used": 0, "fail_streak": 0}):
        await update.message.reply_text("❌ پروکسی پیدا نشد.")
        return
    await update.message.reply_text(
        f"🔁 وضعیت #{pid} → {STATUS_EMOJI[args[1]]} {STATUS_TEXT[args[1]]}"
    )


# ------------------------------------------------------------------- /ping
async def cmd_ping(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    cfg: Config = context.bot_data["cfg"]
    db: Database = context.bot_data["db"]
    if not _is_admin(update, cfg):
        await _deny(update)
        return
    msg = await update.message.reply_text("📡 در حال تست پینگ…")
    if context.args and context.args[0].isdigit():
        pid = int(context.args[0])
        row = await db.get(pid)
        if not row:
            await msg.edit_text("❌ پروکسی پیدا نشد.")
            return
        ms = await tcp_ping(row["server"], row["port"], cfg.ping_timeout)
        await db.record_ping(pid, ms, ok=ms is not None)
        if ms is None:
            await msg.edit_text(f"❌ #{pid} پاسخ نداد → 🟠 استفاده‌شده علامت خورد.")
        else:
            await msg.edit_text(f"✅ #{pid} → ⚡ {ms}ms")
        return

    rows = await db.list(statuses=("active", "used"))
    sem = asyncio.Semaphore(20)
    ok_n = fail_n = 0

    async def one(r: dict) -> Optional[int]:
        nonlocal ok_n, fail_n
        async with sem:
            ms = await tcp_ping(r["server"], r["port"], cfg.ping_timeout)
            await db.record_ping(r["id"], ms, ok=ms is not None)
            if ms is None:
                fail_n += 1
            else:
                ok_n += 1
        return ms

    await asyncio.gather(*(one(r) for r in rows))
    stats = await db.stats()
    await msg.edit_text(
        f"📡 <b>نتیجهٔ تست همه</b>\n"
        f"✅ سالم: {ok_n} · ❌ بدون پاسخ: {fail_n}\n"
        f"🟢 فعال: {stats['active']} · 🟠 استفاده‌شده: {stats['used']}\n"
        f"⚡ میانگین پینگ: {stats['avg_ping'] or '—'}ms",
        parse_mode="HTML",
    )


# ------------------------------------------------------------------ /stats
async def cmd_stats(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    cfg: Config = context.bot_data["cfg"]
    db: Database = context.bot_data["db"]
    if not _is_admin(update, cfg):
        await _deny(update)
        return
    s = await db.stats()
    await update.message.reply_text(
        "📊 <b>آمار پروکسی‌ها</b>\n\n"
        f"▪️ کل: <b>{s['total']}</b>\n"
        f"🟢 فعال: <b>{s['active']}</b>\n"
        f"🟠 استفاده‌شده: <b>{s['used']}</b>\n"
        f"⚡ میانگین پینگ: <b>{s['avg_ping'] or '—'}ms</b>\n"
        f"🔗 مجموع اتصال‌ها: <b>{s['uses']}</b>",
        parse_mode="HTML",
    )


# ------------------------------------------------------------- callbacks
async def cb_router(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    cfg: Config = context.bot_data["cfg"]
    db: Database = context.bot_data["db"]
    q = update.callback_query
    if not q or not q.data:
        return
    if not cfg.is_admin(q.from_user.id):
        await q.answer("⛔ دسترسی ندارید", show_alert=True)
        return
    await q.answer()
    data = q.data
    try:
        if data == "help":
            await q.message.edit_text(
                "از دکمهٔ منو یا /help استفاده کنید.", reply_markup=None
            )
            return
        if data == "anop":
            return
        if data.startswith("alist:"):
            await _send_list(update, context, int(data.split(":")[1]))
            return
        if data == "apanel":
            await q.message.reply_text(
                "🛠 پنل مدیریت:",
                reply_markup=InlineKeyboardMarkup([[
                    InlineKeyboardButton("🛠 باز کردن پنل",
                                         web_app=WebAppInfo(url=cfg.admin_app_url))
                ]]),
            )
            return
        pid = int(data.split(":")[1])
        row = await db.get(pid)
        if not row:
            await q.answer("پروکسی دیگر وجود ندارد", show_alert=True)
            await _send_list(update, context, 0)
            return
        action = data.split(":")[0]

        if action == "adel":
            await db.delete(pid)
            await q.answer(f"#{pid} حذف شد")
            await _send_list(update, context, 0)
        elif action == "ast":
            new = "used" if row["status"] == "active" else "active"
            await db.update(pid, {"status": new, "auto_used": 0, "fail_streak": 0})
            await q.answer(f"وضعیت → {STATUS_TEXT[new]}")
            await _send_list(update, context, 0)
        elif action == "aping":
            ms = await tcp_ping(row["server"], row["port"], cfg.ping_timeout)
            await db.record_ping(pid, ms, ok=ms is not None)
            if ms is None:
                await q.answer("❌ پاسخ نداد", show_alert=True)
            else:
                await q.answer(f"⚡ {ms}ms", show_alert=True)
            await _send_list(update, context, 0)
        elif action == "ainfo":
            ptype = "MTProto" if row["type"] == "mtproto" else "SOCKS5"
            links = build_links(row)
            await q.message.reply_text(
                f"🆔 <b>#{row['id']}</b> · {_esc(row['label'] or 'بدون برچسب')}\n"
                f"📦 {ptype} · <code>{_esc(row['server'])}:{row['port']}</code>\n"
                f"📊 وضعیت: {STATUS_EMOJI[row['status']]} {STATUS_TEXT[row['status']]}\n"
                f"⚡ پینگ: {row['ping_ms'] if row['ping_ms'] is not None else '—'}ms\n"
                f"🔗 اتصال‌ها: {row['uses']}\n\n"
                f"لینک اتصال:\n<code>{_esc(links['web'])}</code>",
                parse_mode="HTML",
                reply_markup=InlineKeyboardMarkup([[
                    InlineKeyboardButton("🛠 ویرایش کامل",
                                         web_app=WebAppInfo(url=cfg.admin_app_url))
                ]]),
            )
    except Exception as e:  # noqa: BLE001
        await q.answer(f"خطا: {e}", show_alert=True)


def register(app: Application, cfg: Config) -> None:
    from bot_user import cmd_help, cmd_id, cmd_proxies, cmd_start

    app.add_handler(CommandHandler("start", cmd_start))
    app.add_handler(CommandHandler("help", cmd_help))
    app.add_handler(CommandHandler("id", cmd_id))
    app.add_handler(CommandHandler("proxies", cmd_proxies))

    app.add_handler(CommandHandler("add", cmd_add))
    app.add_handler(CommandHandler("list", cmd_list))
    app.add_handler(CommandHandler("del", cmd_del))
    app.add_handler(CommandHandler("delete", cmd_del))
    app.add_handler(CommandHandler("status", cmd_status))
    app.add_handler(CommandHandler("ping", cmd_ping))
    app.add_handler(CommandHandler("stats", cmd_stats))
    app.add_handler(CommandHandler("panel", cmd_panel))
    app.add_handler(CommandHandler("menu", cmd_menu))
    app.add_handler(CallbackQueryHandler(cb_router, pattern=r"^(help|anop|apanel|alist:|adel:|ast:|aping:|ainfo:)"))
