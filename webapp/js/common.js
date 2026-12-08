/* Shared: Telegram bridge · matte-dark theme · API · icons · utils */
(function () {
  'use strict';

  const TG = (window.Telegram && window.Telegram.WebApp) || null;
  window.__TG = TG;
  if (TG) { try { TG.ready(); TG.expand(); } catch (e) {} }

  // ---------------------------------------------- force matte dark identity
  document.documentElement.dataset.theme = 'dark';
  document.documentElement.style.colorScheme = 'dark';
  if (TG) {
    try { TG.setHeaderColor('#0a0a0b'); } catch (e) {}
    try { TG.setBackgroundColor('#0a0a0b'); } catch (e) {}
  }

  // ------------------------------------------------------------- API
  function authHeaders() {
    const h = {};
    if (TG && TG.initData) h['X-Init-Data'] = TG.initData;
    else h['X-Demo'] = '1';
    return h;
  }

  async function api(path, opts) {
    opts = opts || {};
    const headers = Object.assign({}, opts.headers || {}, authHeaders());
    const init = { method: opts.method || 'GET', headers: headers };
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    let res, data;
    try { res = await fetch(path, init); }
    catch (e) { throw new Error('اتصال به سرور برقرار نشد'); }
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok || !data || data.ok === false) {
      throw new Error((data && data.error) || ('خطای سرور (' + res.status + ')'));
    }
    return data.data;
  }

  // ------------------------------------------------------------- icons
  const S = function (inner, extra) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"' + (extra || '') + '>' + inner + '</svg>';
  };
  const icons = {
    bolt: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 2 4.8 13.1c-.4.5 0 1.3.7 1.3H11l-1.6 7c-.2.9 1 1.4 1.5.7L19.4 11c.4-.5 0-1.3-.7-1.3h-5.5l1.8-6.7c.2-.9-1-1.4-1.5-.7L13 2z"/></svg>',
    server: S('<rect x="3.5" y="3.5" width="17" height="7" rx="2"/><rect x="3.5" y="13.5" width="17" height="7" rx="2"/><path d="M7 7h.01M7 17h.01"/><path d="M11 7h6M11 17h6"/>'),
    wheel: S('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.4"/><path d="M12 3.5v6M20.5 12h-6M12 20.5v-6M3.5 12h6"/>'),
    game: S('<path d="M6.5 9h11a4 4 0 0 1 3.9 4.9l-.7 3.4A2.6 2.6 0 0 1 16.8 18.7c-.9 0-1.7-.5-2.2-1.2L13.5 15.7h-3l-1.1 1.8c-.5.7-1.3 1.2-2.2 1.2a2.6 2.6 0 0 1-2.5-1.6l-.7-3.4A4 4 0 0 1 6.5 9z"/><path d="M8.7 12.2v2.4M7.5 13.4h2.4"/><circle cx="15.6" cy="12.7" r=".7" fill="currentColor" stroke="none"/><circle cx="17.6" cy="14.6" r=".7" fill="currentColor" stroke="none"/>'),
    user: S('<circle cx="12" cy="8" r="3.6"/><path d="M4.8 20c.9-3.4 3.8-5.4 7.2-5.4s6.3 2 7.2 5.4"/>'),
    refresh: S('<path d="M20 11a8 8 0 1 0-.6 4"/><path d="M20 4.5V11h-6"/>'),
    copy: S('<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M5.5 14.5A2 2 0 0 1 4 12.6V6a2 2 0 0 1 2-2h6.6a2 2 0 0 1 1.9 1.5"/>'),
    link: S('<path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 0 0-5.7-5.7l-1.3 1.3"/><path d="M13.5 10.5a4 4 0 0 0-5.7 0l-2.6 2.6a4 4 0 1 0 5.7 5.7l1.3-1.3"/>'),
    shield: S('<path d="M12 3.2 5 6v5.2c0 4.4 3 7.9 7 9.6 4-1.7 7-5.2 7-9.6V6l-7-2.8z"/><path d="M9.2 12.2l1.9 1.9 3.7-3.9"/>'),
    globe: S('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.3 2.3 3.5 5.3 3.5 8.5s-1.2 6.2-3.5 8.5c-2.3-2.3-3.5-5.3-3.5-8.5S9.7 5.8 12 3.5z"/>'),
    chev: S('<path d="M9.5 5.5 16 12l-6.5 6.5"/>'),
    check: S('<path d="M5 12.5 10 17.5 19.5 7"/>'),
    x: S('<path d="M6 6l12 12M18 6 6 18"/>'),
    plus: S('<path d="M12 5v14M5 12h14"/>'),
    search: S('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
    trash: S('<path d="M4.5 7h15M9.5 7V5.5A1.5 1.5 0 0 1 11 4h2a1.5 1.5 0 0 1 1.5 1.5V7"/><path d="M6.5 7l.8 12A2 2 0 0 0 9.3 21h5.4a2 2 0 0 0 2-1.9L17.5 7"/><path d="M10.5 11v6M13.5 11v6"/>'),
    edit: S('<path d="M14.5 5.5 18.5 9.5M4 20l1-4.2L16.1 4.7a1.6 1.6 0 0 1 2.3 0l.9.9a1.6 1.6 0 0 1 0 2.3L8.2 19 4 20z"/>'),
    pulse: S('<path d="M3.5 12h4l2.5-6 4 12 2.5-6h4"/>'),
    swap: S('<path d="M7 4.5 4 7.5l3 3"/><path d="M4 7.5h13a3 3 0 0 1 0 6"/><path d="M17 19.5l3-3-3-3"/><path d="M20 16.5H7a3 3 0 0 1 0-6"/>'),
    lock: S('<rect x="5.5" y="10.5" width="13" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/><circle cx="12" cy="15.5" r="1.2" fill="currentColor" stroke="none"/>'),
    chart: S('<path d="M4 20V9.5M10 20V4.5M16 20v-7M21 20H3.5"/>'),
    share: S('<path d="M12 15V4"/><path d="M8 7.5 12 3.5l4 4"/><path d="M5.5 12.5v6A2 2 0 0 0 7.5 20.5h9a2 2 0 0 0 2-2v-6"/>'),
    info: S('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".9" fill="currentColor" stroke="none"/>'),
    target: S('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/>'),
    speed: S('<path d="M4.5 17a7.5 7.5 0 1 1 15 0"/><path d="M12 17l4.2-6.6"/><circle cx="12" cy="17" r="1.35" fill="currentColor" stroke="none"/><path d="M5.4 12.8l1.5.5M18.6 12.8l-1.5.5M12 7.2v1.7"/>'),
    flag: S('<path d="M6 21V4.5"/><path d="M6 4.5h11l-2.4 3.6L17 12H6"/>')
  };

  // ------------------------------------------------------------ UI utils
  let toastTimer = null;
  function toast(msg, kind) {
    let el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast'; el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.toggle('err', kind === 'err');
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2300);
  }

  function haptic(kind) {
    if (!TG || !TG.HapticFeedback) return;
    try {
      if (kind === 'success') TG.HapticFeedback.notificationOccurred('success');
      else if (kind === 'error') TG.HapticFeedback.notificationOccurred('error');
      else TG.HapticFeedback.impactOccurred(kind || 'light');
    } catch (e) {}
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); resolve(); } catch (e) { reject(e); }
      document.body.removeChild(ta);
    });
  }

  function pingClass(ms) {
    if (ms == null) return 'ping-na';
    if (ms < 100) return 'ping-good';
    if (ms < 200) return 'ping-mid';
    return 'ping-bad';
  }
  function fmtPing(ms) { return ms == null ? '—' : ms + ' ms'; }

  /* remove flag emojis (regional indicator pairs) + variation selectors */
  function stripFlags(s) {
    return String(s || '')
      .replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, '')
      .replace(/[\u{FE0F}\u{200D}]/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function hue(id) { return (Number(id) * 47) % 360; }

  function debounce(fn, ms) {
    let t = null;
    return function () {
      const args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  /* animate a number from 0 → value */
  function countUp(el, target, dur) {
    if (!el) return;
    const end = Number(target) || 0;
    const start = performance.now();
    dur = dur || 700;
    function frame(now) {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = String(Math.round(end * eased));
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  /* store helpers (per-device personal stats) */
  const store = {
    get: function (k, d) {
      try { const v = localStorage.getItem('pb_' + k); return v == null ? d : JSON.parse(v); }
      catch (e) { return d; }
    },
    set: function (k, v) {
      try { localStorage.setItem('pb_' + k, JSON.stringify(v)); } catch (e) {}
    },
    inc: function (k) {
      const v = store.get(k, 0) + 1; store.set(k, v); return v;
    }
  };

  window.UI = {
    TG: TG, api: api, icons: icons, toast: toast, haptic: haptic,
    escapeHtml: escapeHtml, copyText: copyText, pingClass: pingClass,
    fmtPing: fmtPing, stripFlags: stripFlags, hue: hue, debounce: debounce,
    countUp: countUp, store: store, authHeaders: authHeaders
  };
})();
