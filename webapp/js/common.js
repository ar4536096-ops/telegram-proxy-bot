/* Shared helpers: Telegram WebApp bridge, API client, UI utils */
(function () {
  'use strict';

  const TG = (window.Telegram && window.Telegram.WebApp) || null;
  window.__TG = TG;

  if (TG) {
    try { TG.ready(); TG.expand(); } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------- theme
  function applyTheme() {
    const scheme = (TG && TG.colorScheme) ? TG.colorScheme : 'dark';
    document.documentElement.dataset.theme = scheme;
    if (TG) {
      const bg = scheme === 'light' ? '#eef3fb' : '#070b16';
      try { TG.setHeaderColor(bg); } catch (e) { /* ignore */ }
      try { TG.setBackgroundColor(bg); } catch (e) { /* ignore */ }
    }
  }
  applyTheme();
  if (TG && TG.onEvent) {
    try { TG.onEvent('themeChanged', applyTheme); } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------- API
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
    try {
      res = await fetch(path, init);
    } catch (e) {
      throw new Error('اتصال به سرور برقرار نشد');
    }
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok || !data || data.ok === false) {
      throw new Error((data && data.error) || ('خطای سرور (' + res.status + ')'));
    }
    return data.data;
  }

  // ---------------------------------------------------------- UI utils
  let toastTimer = null;
  function toast(msg, kind) {
    let el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.toggle('err', kind === 'err');
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }

  function haptic(kind) {
    if (!TG || !TG.HapticFeedback) return;
    try {
      if (kind === 'success') TG.HapticFeedback.notificationOccurred('success');
      else if (kind === 'error') TG.HapticFeedback.notificationOccurred('error');
      else TG.HapticFeedback.impactOccurred(kind || 'light');
    } catch (e) { /* ignore */ }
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
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); resolve(); }
      catch (e) { reject(e); }
      document.body.removeChild(ta);
    });
  }

  function pingClass(ms) {
    if (ms == null) return 'ping-na';
    if (ms < 100) return 'ping-good';
    if (ms < 200) return 'ping-mid';
    return 'ping-bad';
  }

  function fmtPing(ms) {
    return ms == null ? 'بدون پاسخ' : ms + ' ms';
  }

  // deterministic hue from id for avatars
  function hue(id) {
    return (Number(id) * 47) % 360;
  }

  // first flag emoji (or letter) from label
  function avatarGlyph(label, fallback) {
    const s = String(label || '');
    const m = s.match(/[\u{1F1E6}-\u{1F1FF}]{2}/u);
    if (m) return m[0];
    const ch = s.replace(/[^\p{L}\p{N}]/gu, '').charAt(0);
    return ch || fallback || '🌐';
  }

  function debounce(fn, ms) {
    let t = null;
    return function () {
      const args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  window.UI = {
    TG: TG,
    api: api,
    toast: toast,
    haptic: haptic,
    escapeHtml: escapeHtml,
    copyText: copyText,
    pingClass: pingClass,
    fmtPing: fmtPing,
    hue: hue,
    avatarGlyph: avatarGlyph,
    debounce: debounce,
    authHeaders: authHeaders
  };
})();
