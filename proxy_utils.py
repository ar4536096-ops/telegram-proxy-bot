"""Parse / format / ping Telegram proxies (MTProto & SOCKS5)."""
from __future__ import annotations

import asyncio
import re
import time
from typing import Any, Optional
from urllib.parse import parse_qs, unquote, urlencode, urlparse


class ProxyParseError(ValueError):
    """Raised when a proxy link cannot be parsed."""


# --------------------------------------------------------------------- helpers
def _q(qs: dict[str, list[str]], key: str, default: str = "") -> str:
    v = qs.get(key)
    return (v[0] if v else default) or default


def _split_hostport(netloc: str) -> tuple[str, int]:
    netloc = netloc.strip()
    if not netloc:
        raise ProxyParseError("آدرس سرور خالی است")
    if netloc.startswith("["):  # ipv6 literal
        m = re.match(r"^\[([^\]]+)\]:(\d{1,5})$", netloc)
        if not m:
            raise ProxyParseError("پورت نامعتبر است")
        return m.group(1), int(m.group(2))
    if ":" not in netloc:
        raise ProxyParseError("پورت مشخص نشده است")
    host, _, port = netloc.rpartition(":")
    if not host:
        raise ProxyParseError("آدرس سرور خالی است")
    return host, _check_port(port)


def _check_port(port: str) -> int:
    try:
        p = int(str(port).strip())
    except (TypeError, ValueError):
        raise ProxyParseError(f"پورت نامعتبر است: {port}") from None
    if not (1 <= p <= 65535):
        raise ProxyParseError(f"پورت خارج از محدوده است: {port}")
    return p


def _finish(ptype: str, server: str, port, secret: str = "",
            username: str = "", password: str = "") -> dict:
    server = (server or "").strip().strip("[]")
    if not server or " " in server:
        raise ProxyParseError("آدرس سرور نامعتبر است")
    port_i = _check_port(port)
    ptype = "mtproto" if ptype == "mtproto" else "socks"
    secret = (secret or "").strip()
    if ptype == "mtproto" and not secret:
        raise ProxyParseError("secret برای پروکسی MTProto لازم است")
    return {
        "type": ptype,
        "server": server,
        "port": port_i,
        "secret": secret,
        "username": unquote(username or "").strip(),
        "password": unquote(password or "").strip(),
    }


_BARE_RE = re.compile(
    r"^(?:(?P<user>[^@\s]+)(?::(?P<pw>[^@\s]*))?@)?"
    r"(?P<host>[^:\s]+):(?P<port>\d{1,5})(?::(?P<secret>\S+))?$"
)


# ---------------------------------------------------------------------- parse
def parse_proxy(raw: str) -> dict:
    """Parse a single proxy link into a normalized dict.

    Supported formats:
      tg://proxy?server=&port=&secret=
      tg://socks?server=&port=&user=&pass=
      https://t.me/proxy?server=&port=&secret=
      https://t.me/socks?server=&port=&user=&pass=
      mtproto://host:port?secret=
      socks5://user:pass@host:port   (also socks4://)
      user:pass@host:port
      host:port:secret
      host:port                      (treated as SOCKS5)
    """
    text = (raw or "").strip().strip("<>").strip()
    if not text:
        raise ProxyParseError("لینک خالی است")
    # clean wrapping punctuation and HTML-escaped ampersands
    text = text.rstrip(".,;)]}'\"")
    text = text.replace("&amp;", "&")

    candidates = [text]
    if "%" in text:
        decoded = unquote(text)
        if decoded and decoded != text:
            candidates.append(decoded)

    last_err: Optional[ProxyParseError] = None
    for cand in candidates:
        try:
            return _parse_one(cand)
        except ProxyParseError as e:
            last_err = e
    raise last_err or ProxyParseError("فرمت لینک قابل شناسایی نیست")


def _parse_one(text: str) -> dict:
    # URL-like links -----------------------------------------------
    if "://" in text or text.startswith("t.me/"):
        if text.startswith("t.me/"):
            text = "https://" + text
        u = urlparse(text)
        scheme = (u.scheme or "").lower()
        target = f"{u.netloc}{u.path}".lower().rstrip("/")
        qs = parse_qs(u.query, keep_blank_values=True)

        if scheme in {"tg", "http", "https"}:
            def _ends(name: str) -> bool:
                return target == name or target.endswith("/" + name)

            if _ends("proxy"):
                return _finish(
                    "mtproto",
                    _q(qs, "server"),
                    _q(qs, "port"),
                    secret=_q(qs, "secret"),
                )
            if _ends("socks"):
                return _finish(
                    "socks",
                    _q(qs, "server"),
                    _q(qs, "port"),
                    username=_q(qs, "user"),
                    password=_q(qs, "pass"),
                )
            raise ProxyParseError("لینک تلگرامی شناخته نشد (proxy/socks)")

        if scheme == "mtproto":
            host, port = _split_hostport(u.netloc)
            return _finish("mtproto", host, port, secret=_q(qs, "secret"))

        if scheme in {"socks", "socks4", "socks5", "socks4a"}:
            netloc = u.netloc
            user = pw = ""
            if "@" in netloc:
                auth, netloc = netloc.rsplit("@", 1)
                if ":" in auth:
                    user, pw = auth.split(":", 1)
                else:
                    user = auth
            host, port = _split_hostport(netloc)
            return _finish("socks", host, port, username=user, password=pw)

        raise ProxyParseError(f"پروتکل پشتیبانی نمی‌شود: {scheme}://")

    # bare formats: user:pass@host:port / host:port:secret / host:port
    m = _BARE_RE.match(text)
    if m:
        host = m.group("host")
        port = m.group("port")
        secret = m.group("secret") or ""
        if secret:
            return _finish("mtproto", host, port, secret=secret)
        return _finish(
            "socks", host, port,
            username=m.group("user") or "", password=m.group("pw") or "",
        )
    raise ProxyParseError("فرمت لینک قابل شناسایی نیست")


# --------------------------------------------------------- multi-link extract
_LINK_RE = re.compile(
    r"(?:tg|https?|socks[45]?[a]?|mtproto)://\S+"
    r"|t\.me/\S+"
    r"|[^\s@]+@[^\s:]+:\d{1,5}"
    r"|(?:\d{1,3}(?:\.\d{1,3}){3}|[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}):\d{1,5}(?::\S+)?",
    re.IGNORECASE,
)


def extract_links(text: str) -> tuple[list[str], list[str]]:
    """Split a blob of text into candidate links and unparseable lines."""
    good: list[str] = []
    bad: list[str] = []
    for line in (text or "").splitlines():
        line = line.strip()
        if not line:
            continue
        found = _LINK_RE.findall(line)
        if found:
            good.extend(found)
        elif _BARE_RE.match(line.replace(" ", "")):
            good.append(line.replace(" ", ""))
        else:
            bad.append(line)
    return good, bad


# ------------------------------------------------------------------- links
def build_links(p: dict) -> dict:
    """Deep links that open the proxy inside Telegram."""
    if p.get("type") == "mtproto":
        q = urlencode({"server": p["server"], "port": p["port"], "secret": p.get("secret", "")})
        return {"tg": f"tg://proxy?{q}", "web": f"https://t.me/proxy?{q}"}
    q: dict[str, Any] = {"server": p["server"], "port": p["port"]}
    if p.get("username"):
        q["user"] = p["username"]
    if p.get("password"):
        q["pass"] = p["password"]
    enc = urlencode(q)
    return {"tg": f"tg://socks?{enc}", "web": f"https://t.me/socks?{enc}"}


def serialize(p: dict, public: bool = False) -> dict:
    out = {
        "id": p["id"],
        "type": p["type"],
        "server": p["server"],
        "port": p["port"],
        "secret": p.get("secret", ""),
        "username": p.get("username", ""),
        "password": p.get("password", ""),
        "label": p.get("label", "") or "",
        "wheel_label": p.get("wheel_label", "") or "",
        "status": p.get("status", "active"),
        "ping_ms": p.get("ping_ms"),
        "uses": int(p.get("uses") or 0),
        "created_at": p.get("created_at"),
        "host_port": f"{p['server']}:{p['port']}",
        "links": build_links(p),
    }
    return out


# -------------------------------------------------------------------- ping
async def tcp_ping(host: str, port: int, timeout: float = 4.0) -> Optional[int]:
    """TCP connect latency in ms, or None if unreachable."""
    t0 = time.perf_counter()
    try:
        _reader, writer = await asyncio.wait_for(
            asyncio.open_connection(host, int(port)), timeout=timeout
        )
        ms = int(round((time.perf_counter() - t0) * 1000))
        try:
            writer.close()
            await writer.wait_closed()
        except Exception:
            pass
        return ms
    except Exception:
        return None


# ------------------------------------------------------------- demo dataset
DEMO_PROXIES: list[dict] = [
    {"type": "mtproto", "server": "185.199.108.153", "port": 443,
     "secret": "ee00000000000000000000000000000000000000000000000000",
     "label": "آلمان · فرانکفورت", "status": "active", "ping_ms": 34, "uses": 128},
    {"type": "mtproto", "server": "5.9.243.117", "port": 8443,
     "secret": "dd0000000000000000000000000000000000000000000000000000000000000000",
     "label": "فرانسه · پاریس", "status": "active", "ping_ms": 57, "uses": 96},
    {"type": "socks", "server": "103.152.44.9", "port": 1080,
     "username": "", "password": "",
     "label": "هلند · آمستردام", "status": "active", "ping_ms": 76, "uses": 64},
    {"type": "mtproto", "server": "178.62.199.34", "port": 443,
     "secret": "ee112233445566778899aabbccddeeff00112233445566778899",
     "label": "ترکیه · استانبول", "status": "active", "ping_ms": 92, "uses": 41},
    {"type": "socks", "server": "45.77.55.201", "port": 8080,
     "username": "freeuser", "password": "freepass",
     "label": "آمریکا · نیویورک", "status": "active", "ping_ms": 121, "uses": 17},
    {"type": "mtproto", "server": "159.65.20.116", "port": 8080,
     "secret": "eeabcdef11223344556677889900aabbccddeeff11223344",
     "label": "ژاپن · توکیو", "status": "used", "ping_ms": None, "uses": 230},
]
