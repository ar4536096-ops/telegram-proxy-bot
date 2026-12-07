"""User-facing bot commands."""
from __future__ import annotations

from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update, WebAppInfo
from telegram.ext import ContextTypes

from config import Config
from database import Database


def main_keyboard(cfg: Config, is_admin: bool = False) -> InlineKeyboardMarkup:
    rows = [[InlineKeyboardButton("🌐 پروکسی‌های پرسرعت", web_app=WebAppInfo(url=cfg.user_app_url))]]
    if is_admin:
        rows.append([InlineKeyboardButton("🛠 پنل مدیریت", web_app=WebAppInfo(url=cfg.admin_app_url))])
    rows.append([InlineKeyboardButton("ℹ️ راهنما", callback_data="help")])
    return InlineKeyboardMarkup(rows)


async def cmd_start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    import logging
    cfg: Config = context.bot_data["cfg"]
    db: Database = context.bot_data["db"]
    stats = await db.stats()
    user = update.effective_user
    if user:
        # helps bootstrap ADMIN_IDS from server logs
        logging.getLogger("proxybot").info(
            "USER id=%s name=%s username=@%s",
            user.id, user.full_name, user.username or "-",
        )
    name = user.first_name or "دوست عزیز"
    is_admin = cfg.is_admin(user.id if user else None)
    await update.message.reply_text(
        f"سلام {name} جان! 👋\n\n"
        f"اینجا می‌تونی <b>پروکسی‌های پرسرعت و رایگان تلگرام</b> رو ببینی، "
        f"کپی کنی و با یک ضربه وصلشون کنی. 🚀\n\n"
        f"🟢 پروکسی‌های فعال: <b>{stats['active']}</b>\n"
        f"⚡ میانگین پینگ: <b>{stats['avg_ping'] or '—'}ms</b>\n"
        f"🔗 مجموع اتصال‌ها: <b>{stats['uses']}</b>\n\n"
        f"از دکمهٔ زیر وارد شو 👇",
        reply_markup=main_keyboard(cfg, is_admin),
        parse_mode="HTML",
    )


async def cmd_help(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    cfg: Config = context.bot_data["cfg"]
    user = update.effective_user
    is_admin = cfg.is_admin(user.id if user else None)
    text = (
        "📚 <b>راهنما</b>\n\n"
        "🌐 <b>پروکسی‌ها</b> — از دکمهٔ زیر یا /proxies وارد شو؛ لیست پروکسی‌های "
        "فعال با پینگ لحظه‌ای، کپی با یک ضربه و اتصال مستقیم.\n\n"
        "🆔 /id — نمایش شناسهٔ تلگرامی شما\n"
        "🔄 /proxies — باز کردن مینی‌اپ پروکسی‌ها"
    )
    if is_admin:
        text += (
            "\n\n🧰 <b>دستورات مدیریتی:</b>\n"
            "➕ /add &lt;لینک&gt; — افزودن پروکسی (با «|» برچسب هم بده: "
            "/add 🇩🇪 آلمان | لینک)\n"
            "📋 /list — لیست پروکسی‌ها با دکمه‌های مدیریتی\n"
            "🗑 /del &lt;id&gt; — حذف\n"
            "🔁 /status &lt;id&gt; &lt;active|used&gt; — تغییر وضعیت\n"
            "📡 /ping — تست همهٔ پروکسی‌ها (یا /ping &lt;id&gt;)\n"
            "📊 /stats — آمار\n"
            "🛠 /panel — پنل مدیریت (مینی‌اپ)\n"
            "📌 /menu — نمایش دکمهٔ منوی ربات"
        )
    await update.message.reply_text(text, parse_mode="HTML",
                                    reply_markup=main_keyboard(cfg, is_admin))


async def cmd_id(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    user = update.effective_user
    chat = update.effective_chat
    await update.message.reply_text(
        f"👤 شناسهٔ شما: <code>{user.id}</code>\n"
        f"💬 شناسهٔ چت: <code>{chat.id}</code>\n\n"
        f"برای تنظیم ادمین، این عدد را در فایل <code>.env</code> بگذارید:\n"
        f"<code>ADMIN_IDS={user.id}</code>",
        parse_mode="HTML",
    )


async def cmd_proxies(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    cfg: Config = context.bot_data["cfg"]
    db: Database = context.bot_data["db"]
    rows = await db.list(status="active", limit=5)
    if not rows:
        await update.message.reply_text(
            "فعلاً پروکسی فعالی موجود نیست. 🙁\nلیست به‌زودی آپدیت می‌شه؛ "
            "می‌تونی از دکمهٔ زیر وارد بشی:",
            reply_markup=main_keyboard(cfg, False),
        )
        return
    lines = ["<b>🟢 پروکسی‌های برتر (بر اساس پینگ):</b>\n"]
    for r in rows:
        ping = f"{r['ping_ms']}ms" if r["ping_ms"] is not None else "—"
        label = r["label"] or f"پروکسی #{r['id']}"
        lines.append(f"• {label} — <code>{r['server']}:{r['port']}</code> ⚡{ping}")
    await update.message.reply_text(
        "\n".join(lines) + "\n\n🌐 برای مشاهدهٔ کامل و اتصال:",
        parse_mode="HTML",
        reply_markup=main_keyboard(cfg, cfg.is_admin(update.effective_user.id)),
    )
