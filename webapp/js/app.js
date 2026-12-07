/* Mini-app: proxies · wheel · reaction game · account */
(function () {
  'use strict';
  const U = window.UI;
  const $ = function (id) { return document.getElementById(id); };

  // inject icons ----------------------------------------------------------
  $('brandMark').innerHTML = U.icons.bolt;
  $('refreshBtn').innerHTML = U.icons.refresh;
  $('emptyIc').innerHTML = U.icons.server;
  $('emptyRetry').innerHTML = 'تلاش دوباره';
  ['ic-connect', 'ic-server2'].forEach(function (id) { $(id).innerHTML = U.icons.link; });
  $('ic-best').innerHTML = U.icons.target;
  $('ic-wheel').innerHTML = U.icons.wheel;
  $('ic-panel').innerHTML = U.icons.lock;
  $('ic-share').innerHTML = U.icons.share;
  $('ic-info').innerHTML = U.icons.info;
  ['chev1', 'chev2', 'chev3', 'chev4'].forEach(function (id) { $(id).innerHTML = U.icons.chev; });
  (function () {
    const tabs = document.querySelectorAll('.tabbar .tab');
    const iconFor = [U.icons.server, U.icons.wheel, U.icons.game, U.icons.user];
    tabs.forEach(function (t, i) { t.querySelector('.ti').innerHTML = iconFor[i]; });
  })();

  // ---------------------------------------------------------------- tabs
  const tabbar = $('tabbar');
  const tabInd = $('tabInd');
  let pageIndex = 0;

  // anchor indicator at the RIGHT (RTL: tab #0 is rightmost) → move left per index
  tabInd.style.left = 'auto';
  tabInd.style.right = '8px';

  function switchPage(idx) {
    pageIndex = idx;
    tabbar.querySelectorAll('.tab').forEach(function (t, i) {
      t.classList.toggle('active', i === idx);
    });
    tabInd.style.transform = 'translateX(' + (-idx * 100) + '%)';
    document.querySelectorAll('.page').forEach(function (p, i) {
      p.classList.toggle('active', i === idx);
    });
    if (idx === 1) buildWheel();
    if (idx === 3) renderAccount();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  tabbar.addEventListener('click', function (ev) {
    const tab = ev.target.closest('.tab');
    if (!tab) return;
    const idx = Array.prototype.indexOf.call(tabbar.querySelectorAll('.tab'), tab);
    if (idx === pageIndex) return;
    U.haptic('light');
    switchPage(idx);
  });

  // ============================================================== PROXIES
  let all = [];
  let filter = 'all';

  function filtered() {
    return all.filter(function (p) {
      if (filter === 'fast') return p.ping_ms != null && p.ping_ms < 100;
      if (filter === 'mtproto') return p.type === 'mtproto';
      if (filter === 'socks') return p.type === 'socks';
      return true;
    });
  }

  function typeTag(p) {
    return p.type === 'mtproto'
      ? '<span class="tag mt">MTProto</span>'
      : '<span class="tag sk">SOCKS5</span>';
  }
  function typeIcon(p) {
    return p.type === 'mtproto' ? U.icons.shield : U.icons.globe;
  }

  function cardHtml(p, i) {
    const label = U.stripFlags(p.label) || ('پروکسی #' + p.id);
    return (
      '<article class="pcard" data-id="' + p.id + '" style="animation-delay:' + Math.min(i * 55, 330) + 'ms">' +
        '<div class="pc-top">' +
          '<span class="pc-ico ' + p.type + '">' + typeIcon(p) + '</span>' +
          '<div class="pc-main">' +
            '<h3>' + U.escapeHtml(label) + '</h3>' +
            '<div class="pc-sub">' + typeTag(p) +
              '<span class="tag">#' + p.id + '</span>' +
            '</div>' +
          '</div>' +
          '<span class="ping-badge ' + U.pingClass(p.ping_ms) + '"><i class="dot"></i>' + U.escapeHtml(U.fmtPing(p.ping_ms)) + '</span>' +
        '</div>' +
        '<div class="host-row">' +
          '<code>' + U.escapeHtml(p.host_port) + '</code>' +
          '<button class="copy-mini" data-act="copy-host" aria-label="کپی">' + U.icons.copy + '</button>' +
        '</div>' +
        '<div class="pc-actions">' +
          '<button class="btn btn-secondary" data-act="copy">کپی لینک</button>' +
          '<button class="btn btn-primary" data-act="connect">' + U.icons.bolt + 'اتصال مستقیم</button>' +
        '</div>' +
      '</article>'
    );
  }

  function render() {
    const rows = filtered();
    $('skeleton').classList.add('hidden');
    if (!rows.length) {
      $('list').classList.add('hidden');
      $('empty').classList.remove('hidden');
      if (all.length) {
        $('emptyTitle').textContent = 'موردی با این فیلتر نیست';
        $('emptyText').textContent = 'فیلتر دیگه‌ای رو امتحان کن.';
      } else {
        $('emptyTitle').textContent = 'پروکسی فعالی نیست';
        $('emptyText').textContent = 'لیست به‌زودی آپدیت می‌شه.';
      }
      return;
    }
    $('empty').classList.add('hidden');
    $('list').classList.remove('hidden');
    $('list').innerHTML = rows.map(cardHtml).join('');
  }

  function renderStats(s) {
    U.countUp($('stActive'), s.active);
    U.countUp($('stPing'), s.avg_ping);
    U.countUp($('stUses'), s.uses);
  }

  async function load() {
    $('refreshBtn').classList.add('spin');
    try {
      const res = await Promise.all([U.api('/api/stats'), U.api('/api/proxies')]);
      renderStats(res[0]);
      all = res[1] || [];
      render();
      buildWheel();
    } catch (e) {
      $('skeleton').classList.add('hidden');
      U.toast(e.message, 'err');
      if (!all.length) {
        $('empty').classList.remove('hidden');
        $('emptyTitle').textContent = 'خطا در دریافت لیست';
        $('emptyText').textContent = e.message;
      }
    } finally {
      $('refreshBtn').classList.remove('spin');
    }
  }

  function findProxy(id) {
    return all.find(function (p) { return String(p.id) === String(id); });
  }

  async function connect(p) {
    U.haptic('medium');
    U.api('/api/click/' + p.id, { method: 'POST' }).catch(function () {});
    U.store.inc('clicks');
    const link = (p.links && p.links.tg) || '';
    if (link) {
      const a = document.createElement('a');
      a.href = link; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
    }
  }

  async function copyLink(p, msg) {
    try {
      await U.copyText((p.links && p.links.web) || '');
      U.haptic('success');
      U.toast(msg || 'لینک کپی شد ✓');
    } catch (e) {
      U.haptic('error');
      U.toast('کپی انجام نشد', 'err');
    }
  }

  // proxy card actions (delegated — works for list + wheel result)
  function bindCardActions(root) {
    root.addEventListener('click', function (ev) {
      const btn = ev.target.closest('[data-act]');
      if (!btn) return;
      const card = btn.closest('[data-id]');
      if (!card) return;
      const p = findProxy(card.dataset.id);
      if (!p) return;
      const act = btn.dataset.act;
      if (act === 'connect') connect(p);
      else if (act === 'copy') copyLink(p);
      else if (act === 'copy-host') copyLink(p, 'آدرس کپی شد ✓');
    });
  }
  bindCardActions($('list'));

  $('filters').addEventListener('click', function (ev) {
    const chip = ev.target.closest('.chip');
    if (!chip) return;
    U.haptic('light');
    filter = chip.dataset.f;
    $('filters').querySelectorAll('.chip').forEach(function (c) {
      c.classList.toggle('active', c === chip);
    });
    render();
  });

  $('refreshBtn').addEventListener('click', load);
  $('emptyRetry').addEventListener('click', function () {
    $('skeleton').classList.remove('hidden');
    $('empty').classList.add('hidden');
    load();
  });

  // =============================================================== WHEEL
  let wheelRotation = 0;
  let wheelBusy = false;
  let wheelProxies = [];

  function buildWheel() {
    const active = all.filter(function (p) { return p.status === 'active'; });
    wheelProxies = active.slice(0, 8);
    const wheel = $('wheel');
    const labels = $('wheelLabels');
    if (wheelProxies.length < 2) {
      wheel.style.background = 'conic-gradient(#1c1c1f 0deg 360deg)';
      labels.innerHTML = '';
      $('spinBtn').disabled = true;
      $('wheelNote').textContent = 'حداقل ۲ پروکسی فعال لازمه';
      return;
    }
    $('spinBtn').disabled = false;
    const n = wheelProxies.length;
    const seg = 360 / n;
    const stops = [];
    for (let i = 0; i < n; i++) {
      const c = i % 2 === 0 ? '#17171a' : '#2c2c33';
      stops.push(c + ' ' + (i * seg) + 'deg ' + ((i + 1) * seg) + 'deg');
    }
    wheel.style.background = 'conic-gradient(' + stops.join(',') + ')';
    // labels — radius in PX (percentage translate would use label's own size)
    const r = Math.round((labels.clientWidth || 300) * 0.33);
    labels.innerHTML = wheelProxies.map(function (p, i) {
      const mid = i * seg + seg / 2;
      const name = U.stripFlags(p.label).split('·')[0].trim() || ('#' + p.id);
      const short = name.length > 12 ? name.slice(0, 11) + '…' : name;
      return '<span class="wheel-label" style="transform:translate(-50%,-50%) rotate(' + mid +
        'deg) translateY(-' + r + 'px) rotate(' + (-mid) + 'deg)">' + U.escapeHtml(short) + '</span>';
    }).join('');
    $('wheelNote').textContent = n + ' پروکسی در گردونه';
  }

  $('spinBtn').addEventListener('click', function () {
    if (wheelBusy || wheelProxies.length < 2) return;
    wheelBusy = true;
    const btn = $('spinBtn');
    btn.disabled = true;
    U.haptic('medium');
    U.store.inc('spins');
    $('wheelResult').innerHTML = '';

    const n = wheelProxies.length;
    const seg = 360 / n;
    const winner = Math.floor(Math.random() * n);
    // pointer at top; segment i occupies [i*seg,(i+1)*seg) clockwise from top.
    // after rotating clockwise by R, content under pointer is at (360 - R%360)%360
    // we want that == winner*seg + small offset inside segment
    const offset = seg * (0.25 + Math.random() * 0.5);
    const targetMod = (winner * seg + offset) % 360;
    const currentMod = ((wheelRotation % 360) + 360) % 360;
    let delta = (targetMod - currentMod + 360) % 360;
    wheelRotation += 360 * 5 + delta;
    $('wheel').style.transform = 'rotate(' + wheelRotation + 'deg)';

    setTimeout(function () {
      wheelBusy = false;
      btn.disabled = false;
      U.haptic('success');
      showWheelResult(wheelProxies[winner]);
    }, 4750);
  });

  function showWheelResult(p) {
    const label = U.stripFlags(p.label) || ('پروکسی #' + p.id);
    $('rsBody').innerHTML =
      '<div class="pcard" data-id="' + p.id + '" style="animation:none">' +
        '<div class="pc-top">' +
          '<span class="pc-ico ' + p.type + '">' + typeIcon(p) + '</span>' +
          '<div class="pc-main"><h3>' + U.escapeHtml(label) + '</h3>' +
          '<div class="pc-sub">' + typeTag(p) + '</div></div>' +
          '<span class="ping-badge ' + U.pingClass(p.ping_ms) + '"><i class="dot"></i>' + U.escapeHtml(U.fmtPing(p.ping_ms)) + '</span>' +
        '</div>' +
        '<div class="host-row"><code>' + U.escapeHtml(p.host_port) + '</code></div>' +
        '<div class="pc-actions">' +
          '<button class="btn btn-secondary" data-act="copy">کپی لینک</button>' +
          '<button class="btn btn-primary" data-act="connect">' + U.icons.bolt + 'اتصال مستقیم</button>' +
        '</div>' +
      '</div>';
    $('resultBack').classList.add('open');
  }

  $('rsClose').addEventListener('click', function () {
    $('resultBack').classList.remove('open');
  });
  $('resultBack').addEventListener('click', function (ev) {
    if (ev.target === $('resultBack')) $('resultBack').classList.remove('open');
  });
  bindCardActions($('rsBody'));

  // ================================================================ GAME
  const pad = $('pad');
  let gState = 'idle'; // idle | waiting | ready | result | tooearly
  let readyAt = 0;
  let waitTimer = null;

  function gameRender() {
    const best = U.store.get('best', null);
    const last = U.store.get('last', null);
    const count = U.store.get('plays', 0);
    $('gBest').textContent = best == null ? '—' : best;
    $('gLast').textContent = last == null ? '—' : last;
    $('gCount').textContent = count;
    const aBest = $('aBest');
    if (aBest) aBest.textContent = best == null ? '—' : best + ' ms';
  }

  function padSet(state, title, hint, ms) {
    pad.className = 'reaction-pad state-' + state;
    $('padTitle').textContent = title;
    $('padHint').textContent = hint || '';
    const badge = $('padBadge');
    if (ms != null) {
      badge.classList.remove('hidden');
      badge.textContent = ms + ' ms';
      const wrap = document.createElement('div');
      wrap.className = 'rp-ms';
      wrap.textContent = ms;
      $('padHint').before(wrap);
    } else {
      badge.classList.add('hidden');
    }
    const olds = pad.querySelectorAll('.rp-ms');
    if (ms == null) olds.forEach(function (o) { o.remove(); });
    else if (olds.length > 1) olds.forEach(function (o, i) { if (i < olds.length - 1) o.remove(); });
  }

  function gameStart() {
    if (gState === 'waiting') {
      // too early!
      clearTimeout(waitTimer);
      gState = 'tooearly';
      U.haptic('error');
      $('gameMsg').textContent = 'زود زدی! ⏱ صبر کن سبز بشه';
      padSet('tooearly', 'زود بود!', 'دوباره امتحان کن');
      setTimeout(function () {
        gState = 'idle';
        padSet('wait', 'آماده‌ای؟', 'صبر کن تا سبز بشه…');
        $('gameMsg').textContent = '';
      }, 1400);
      return;
    }
    if (gState === 'ready') {
      const rt = Math.max(1, Math.round(performance.now() - readyAt));
      gState = 'result';
      U.haptic('success');
      U.store.set('last', rt);
      U.store.inc('plays');
      const best = U.store.get('best', null);
      if (best == null || rt < best) {
        U.store.set('best', rt);
        $('gameMsg').textContent = '🏆 رکورد جدید!';
      } else if (rt < 200) {
        $('gameMsg').textContent = '⚡ اعصاب فولادی!';
      } else if (rt < 300) {
        $('gameMsg').textContent = '👍 عالی بود';
      } else {
        $('gameMsg').textContent = 'خوبه، باز هم تلاش کن';
      }
      padSet('result', 'شدی!', 'برای دور بعد بزن', rt);
      gameRender();
      setTimeout(function () {
        if (gState === 'result') {
          gState = 'idle';
          padSet('wait', 'آماده‌ای؟', 'صبر کن تا سبز بشه…');
          $('gameMsg').textContent = '';
        }
      }, 2600);
      return;
    }
    // idle / result → start new round
    clearTimeout(waitTimer);
    gState = 'waiting';
    $('gameMsg').textContent = '';
    padSet('wait', 'صبر…', 'هنوز سبز نشده!');
    const delay = 1100 + Math.random() * 2600;
    waitTimer = setTimeout(function () {
      gState = 'ready';
      readyAt = performance.now();
      U.haptic('light');
      padSet('ready', 'بزن!', 'الان!');
    }, delay);
  }

  pad.addEventListener('click', gameStart);

  // ============================================================== ACCOUNT
  let isAdmin = false;

  function tgUser() {
    const u = (U.TG && U.TG.initDataUnsafe && U.TG.initDataUnsafe.user) || null;
    return u;
  }

  function renderAccount() {
    const u = tgUser();
    const name = u ? ((u.first_name || '') + (u.last_name ? ' ' + u.last_name : '')) : 'کاربر عزیز';
    $('uName').textContent = name;
    $('uUsername').textContent = u && u.username ? '@' + u.username : '—';

    const av = $('avBox');
    if (u && u.photo_url) {
      av.innerHTML = '<img src="' + U.escapeHtml(u.photo_url) + '" alt="">';
    } else {
      av.textContent = (name || '?').trim().charAt(0);
    }

    const badges = [];
    if (u && u.is_premium) badges.push('<span class="mini-badge">⭐ پرمیوم</span>');
    if (u) badges.push('<span class="mini-badge id">ID ' + u.id + '</span>');
    if (isAdmin) badges.push('<span class="mini-badge admin">مدیر</span>');
    $('uBadges').innerHTML = badges.join('');

    $('aClicks').textContent = U.store.get('clicks', 0);
    $('aSpins').textContent = U.store.get('spins', 0);
    const best = U.store.get('best', null);
    $('aBest').textContent = best == null ? '—' : best + ' ms';

    $('rowPanel').classList.toggle('hidden', !isAdmin);
    gameRender();
  }

  // admin check (authoritative: server-side initData validation)
  U.api('/api/admin/whoami').then(function (me) {
    isAdmin = !!(me && me.id);
    if (isAdmin) renderAccount();
  }).catch(function () { isAdmin = false; });

  $('rowPanel').addEventListener('click', function () {
    U.haptic('light');
    window.location.href = '/panel';
  });
  $('rowShare').addEventListener('click', function () {
    U.haptic('light');
    const url = 'https://t.me/share/url?url=' + encodeURIComponent('https://t.me/MsssProxybot') +
      '&text=' + encodeURIComponent('پروکسی پرسرعت و رایگان تلگرام 🚀');
    if (U.TG && U.TG.openTelegramLink) U.TG.openTelegramLink(url);
    else window.open(url, '_blank');
  });
  $('rowProxy').addEventListener('click', function () {
    U.haptic('light');
    switchPage(0);
  });
  $('rowAbout').addEventListener('click', function () {
    U.haptic('light');
    U.toast('نسخه 2.0 · پروکسی پرسرعت تلگرام');
  });

  // ================================================================= INIT
  setInterval(load, 60000);
  load();
  gameRender();
})();
