/* User mini-app: proxy list */
(function () {
  'use strict';
  const U = window.UI;

  const el = {
    skeleton: document.getElementById('skeleton'),
    list: document.getElementById('list'),
    empty: document.getElementById('empty'),
    emptyTitle: document.getElementById('emptyTitle'),
    emptyText: document.getElementById('emptyText'),
    refresh: document.getElementById('refreshBtn'),
    filters: document.getElementById('filters'),
    stActive: document.getElementById('stActive'),
    stPing: document.getElementById('stPing'),
    stUses: document.getElementById('stUses')
  };

  let all = [];
  let filter = 'all';

  // ------------------------------------------------------------ render
  function filtered() {
    return all.filter(function (p) {
      if (filter === 'fast') return p.ping_ms != null && p.ping_ms < 100;
      if (filter === 'mtproto') return p.type === 'mtproto';
      if (filter === 'socks') return p.type === 'socks';
      return true;
    });
  }

  function cardHtml(p, i) {
    const label = p.label || ('پروکسی #' + p.id);
    const type = p.type === 'mtproto' ? 'MTProto' : 'SOCKS5';
    const glyph = U.avatarGlyph(label, '🌐');
    const hue = U.hue(p.id);
    return (
      '<article class="proxy-card" style="animation-delay:' + Math.min(i * 60, 360) + 'ms" data-id="' + p.id + '">' +
        '<div class="pc-head">' +
          '<div class="pc-avatar" style="--h:' + hue + '">' + U.escapeHtml(glyph) + '</div>' +
          '<div class="pc-title">' +
            '<h3>' + U.escapeHtml(label) + '</h3>' +
            '<div class="pc-meta">' +
              '<span class="badge type">' + type + '</span>' +
              '<span class="badge ' + U.pingClass(p.ping_ms) + '">⚡ ' + U.escapeHtml(U.fmtPing(p.ping_ms)) + '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="host-row">' +
          '<code>' + U.escapeHtml(p.host_port) + '</code>' +
          '<button class="copy-mini" data-act="copy-host" title="کپی آدرس">⧉</button>' +
        '</div>' +
        '<div class="pc-actions">' +
          '<button class="btn ghost" data-act="copy">📋 کپی لینک</button>' +
          '<button class="btn primary" data-act="connect">🔗 اتصال مستقیم</button>' +
        '</div>' +
      '</article>'
    );
  }

  function render() {
    const rows = filtered();
    el.skeleton.classList.add('hidden');
    if (!rows.length) {
      el.list.classList.add('hidden');
      el.empty.classList.remove('hidden');
      if (all.length) {
        el.emptyTitle.textContent = 'موردی با این فیلتر نیست';
        el.emptyText.textContent = 'فیلتر دیگه‌ای رو امتحان کن.';
      } else {
        el.emptyTitle.textContent = 'پروکسی فعالی نیست';
        el.emptyText.textContent = 'لیست به‌زودی آپدیت می‌شه، چند لحظه بعد دوباره سر بزن.';
      }
      return;
    }
    el.empty.classList.add('hidden');
    el.list.classList.remove('hidden');
    el.list.innerHTML = rows.map(cardHtml).join('');
  }

  function renderStats(s) {
    el.stActive.textContent = s.active;
    el.stPing.textContent = s.avg_ping ? s.avg_ping + 'ms' : '—';
    el.stUses.textContent = s.uses;
  }

  // ------------------------------------------------------------ data
  async function load() {
    el.refresh.classList.add('spin');
    try {
      const res = await Promise.all([U.api('/api/stats'), U.api('/api/proxies')]);
      renderStats(res[0]);
      all = res[1] || [];
      render();
    } catch (e) {
      el.skeleton.classList.add('hidden');
      U.toast(e.message, 'err');
      if (!all.length) {
        el.empty.classList.remove('hidden');
        el.emptyTitle.textContent = 'خطا در دریافت لیست';
        el.emptyText.textContent = e.message;
      }
    } finally {
      el.refresh.classList.remove('spin');
    }
  }

  // ------------------------------------------------------------ actions
  function findProxy(id) {
    return all.find(function (p) { return String(p.id) === String(id); });
  }

  async function connect(p) {
    U.haptic('medium');
    // fire-and-forget usage counter
    U.api('/api/click/' + p.id, { method: 'POST' }).catch(function () {});
    const link = (p.links && p.links.tg) || '';
    if (link) {
      const a = document.createElement('a');
      a.href = link;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  }

  async function copyLink(p, msg) {
    try {
      const link = (p.links && p.links.web) || '';
      await U.copyText(link);
      U.haptic('success');
      U.toast(msg || '✅ لینک کپی شد');
    } catch (e) {
      U.haptic('error');
      U.toast('کپی انجام نشد', 'err');
    }
  }

  // ------------------------------------------------------------ events
  el.list.addEventListener('click', function (ev) {
    const btn = ev.target.closest('[data-act]');
    if (!btn) return;
    const card = btn.closest('.proxy-card');
    if (!card) return;
    const p = findProxy(card.dataset.id);
    if (!p) return;
    const act = btn.dataset.act;
    if (act === 'connect') connect(p);
    else if (act === 'copy') copyLink(p);
    else if (act === 'copy-host') copyLink(p, '✅ آدرس کپی شد');
  });

  el.filters.addEventListener('click', function (ev) {
    const chip = ev.target.closest('.chip');
    if (!chip) return;
    U.haptic('light');
    filter = chip.dataset.f;
    el.filters.querySelectorAll('.chip').forEach(function (c) {
      c.classList.toggle('active', c === chip);
    });
    render();
  });

  el.refresh.addEventListener('click', load);
  document.getElementById('emptyRetry').addEventListener('click', function () {
    el.skeleton.classList.remove('hidden');
    el.empty.classList.add('hidden');
    load();
  });

  // auto refresh every 60s
  setInterval(load, 60000);

  load();
})();
