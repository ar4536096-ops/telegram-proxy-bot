/* Mini-app: proxies · real speed test · wheel · account */
(function () {
  'use strict';
  const U = window.UI;
  const $ = function (id) { return document.getElementById(id); };

  // icons ---------------------------------------------------------------
  $('brandMark').innerHTML = U.icons.bolt;
  $('refreshBtn').innerHTML = U.icons.refresh;
  $('emptyIc').innerHTML = U.icons.server;
  ['ic-connect', 'ic-server2'].forEach(function (id) { $(id).innerHTML = U.icons.link; });
  $('ic-best').innerHTML = U.icons.speed;
  $('ic-wheel').innerHTML = U.icons.wheel;
  $('ic-panel').innerHTML = U.icons.lock;
  $('ic-share').innerHTML = U.icons.share;
  $('ic-info').innerHTML = U.icons.info;
  ['chev1', 'chev2', 'chev3', 'chev4'].forEach(function (id) { $(id).innerHTML = U.icons.chev; });
  (function () {
    const tabs = document.querySelectorAll('.tabbar .tab');
    const iconFor = [U.icons.server, U.icons.speed, U.icons.wheel, U.icons.user];
    tabs.forEach(function (t, i) { t.querySelector('.ti').innerHTML = iconFor[i]; });
  })();

  // ---------------------------------------------------------------- tabs
  const tabbar = $('tabbar');
  const tabInd = $('tabInd');
  let pageIndex = 0;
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
    if (idx === 2) buildWheel();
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
            '<div class="pc-sub">' + typeTag(p) + '<span class="tag">#' + p.id + '</span></div>' +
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

  // ========================================================== SPEED TEST
  const CF = 'https://speed.cloudflare.com';
  let spdRunning = false;
  let spdMode = 'cf';

  function setRing(p) { $('spdRing').style.setProperty('--p', Math.max(0, Math.min(100, p))); }
  function setBar(p) { $('spdBar').style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + '%'; }
  function setStage(t) { $('spdStage').textContent = t; }
  function setUnit(t) { $('spdUnit').textContent = t; }

  async function probeCF() {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(function () { ctrl.abort(); }, 5000);
      await fetch(CF + '/__down?bytes=0&nc=' + Date.now(), { cache: 'no-store', signal: ctrl.signal });
      clearTimeout(timer);
      return true;
    } catch (e) {
      return false;
    }
  }

  async function pingOnce(useCF) {
    const url = useCF
      ? CF + '/__down?bytes=0&nc=' + Date.now() + '-' + Math.random()
      : '/api/health?nc=' + Date.now() + '-' + Math.random();
    const t0 = performance.now();
    await fetch(url, { cache: 'no-store' });
    return performance.now() - t0;
  }

  async function runSpeedTest() {
    if (spdRunning) return;
    spdRunning = true;
    const btn = $('spdStart');
    btn.disabled = true;
    btn.innerHTML = '<span class="spin">⏳</span> در حال تست…';
    $('spdQuality').classList.add('hidden');
    ['spdPing', 'spdDown', 'spdUp'].forEach(function (id) { $(id).textContent = '—'; });
    setBar(0); setRing(0);
    U.haptic('medium');

    try {
      spdMode = (await probeCF()) ? 'cf' : 'local';
      $('spdFoot').textContent = spdMode === 'cf'
        ? 'تست واقعی از طریق Cloudflare — نزدیک‌ترین سرور به شما'
        : 'تست از طریق سرور برنامه (حالت آفلاین)';

      // ---- PING (5 samples)
      setStage('در حال تست پینگ…');
      setUnit('ms');
      const times = [];
      for (let i = 0; i < 5; i++) {
        const ms = await pingOnce(spdMode === 'cf');
        times.push(ms);
        $('spdVal').textContent = String(Math.round(ms));
        setRing(6 + (i + 1) * 5);
        setBar((i + 1) * 0.08);
      }
      const ping = Math.round(times.reduce(function (a, b) { return a + b; }, 0) / times.length);
      $('spdPing').textContent = String(ping);

      // ---- DOWNLOAD (15 MB streamed, live Mbps)
      setStage('در حال تست دانلود…');
      setUnit('Mbps');
      const dlUrl = spdMode === 'cf'
        ? CF + '/__down?bytes=15000000&nc=' + Date.now()
        : '/api/speedtest?bytes=15000000&nc=' + Date.now();
      const res = await fetch(dlUrl, { cache: 'no-store' });
      const total = Number(res.headers.get('content-length')) || 15000000;
      const reader = res.body.getReader();
      let received = 0;
      const t0 = performance.now();
      while (true) {
        const r = await reader.read();
        if (r.done) break;
        received += r.value.length;
        const el = (performance.now() - t0) / 1000;
        if (el > 0.25) {
          $('spdVal').textContent = ((received * 8) / (el * 1e6)).toFixed(1);
        }
        const frac = received / total;
        setRing(30 + Math.min(0.66, frac * 0.66) * 100 * 0.99);
        setBar(0.08 + frac * 0.8);
      }
      const dlSec = Math.max(0.001, (performance.now() - t0) / 1000);
      const dl = (received * 8) / (dlSec * 1e6);
      $('spdDown').textContent = dl.toFixed(1);

      // ---- UPLOAD (5 MB)
      setStage('در حال تست آپلود…');
      setRing(97);
      const upN = 5 * 1024 * 1024;
      const buf = new Uint8Array(upN);
      const t1 = performance.now();
      if (spdMode === 'cf') {
        await fetch(CF + '/__up?nc=' + Date.now(), { method: 'POST', body: buf, cache: 'no-store' });
      } else {
        await fetch('/api/speedtest/up?nc=' + Date.now(), {
          method: 'POST', body: buf, cache: 'no-store'
        });
      }
      const upSec = Math.max(0.001, (performance.now() - t1) / 1000);
      const up = (upN * 8) / (upSec * 1e6);
      $('spdUp').textContent = up.toFixed(1);

      // ---- done
      setRing(100); setBar(1);
      $('spdVal').textContent = dl.toFixed(1);
      setUnit('Mbps');
      setStage('تست کامل شد ✓');
      showQuality(dl);
      const best = U.store.get('bestspeed', 0);
      if (dl > best) U.store.set('bestspeed', dl);
      U.haptic('success');
      U.toast('تست سرعت کامل شد ✓');
    } catch (e) {
      U.haptic('error');
      setStage('تست ناموفق: ' + e.message);
      U.toast(e.message, 'err');
    } finally {
      spdRunning = false;
      btn.disabled = false;
      btn.textContent = 'شروع تست سرعت';
    }
  }

  function showQuality(dl) {
    const q = $('spdQuality');
    let cls, text;
    if (dl >= 50) { cls = 'q-high'; text = '⚡ عالی — اینترنت فوق‌العاده‌ای داری!'; }
    else if (dl >= 20) { cls = 'q-good'; text = '👍 خوب — برای استریم و کار عالیه'; }
    else if (dl >= 8) { cls = 'q-mid'; text = '👌 متوسط — برای مرور وب کافیه'; }
    else { cls = 'q-low'; text = '🐢 ضعیف — وای‌فای رو عوض کن!'; }
    q.className = 'speed-quality ' + cls;
    q.textContent = text;
  }

  $('spdStart').addEventListener('click', runSpeedTest);

  // =============================================================== WHEEL
  let wheelRotation = 0;
  let wheelBusy = false;
  let wheelProxies = [];

  function wheelName(p) {
    const custom = (p.wheel_label || '').trim();
    if (custom) return custom;
    const fromLabel = U.stripFlags(p.label).split('·')[0].trim();
    return fromLabel || ('#' + p.id);
  }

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
    const LINE = 'rgba(255,255,255,.55)';
    const colors = ['#17171a', '#33333d'];
    const stops = [];
    for (let i = 0; i < n; i++) {
      const a = i * seg;
      const b = (i + 1) * seg;
      stops.push(colors[i % 2] + ' ' + a + 'deg ' + (b - 1.3) + 'deg');
      stops.push(LINE + ' ' + (b - 1.3) + 'deg ' + b + 'deg');
    }
    wheel.style.background = 'conic-gradient(' + stops.join(',') + ')';

    const r = Math.round((labels.clientWidth || 300) * 0.33);
    labels.innerHTML = wheelProxies.map(function (p, i) {
      const mid = i * seg + seg / 2;
      let name = wheelName(p);
      if (name.length > 13) name = name.slice(0, 12) + '…';
      return '<span class="wheel-label" style="transform:translate(-50%,-50%) rotate(' + mid +
        'deg) translateY(-' + r + 'px) rotate(' + (-mid) + 'deg)"><i>' + U.escapeHtml(name) + '</i></span>';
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
    const offset = seg * (0.25 + Math.random() * 0.5);
    const targetMod = (winner * seg + offset) % 360;
    const currentMod = ((wheelRotation % 360) + 360) % 360;
    const delta = (targetMod - currentMod + 360) % 360;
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

  // ============================================================== ACCOUNT
  let isAdmin = false;

  function tgUser() {
    return (U.TG && U.TG.initDataUnsafe && U.TG.initDataUnsafe.user) || null;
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
    const best = U.store.get('bestspeed', 0);
    $('aBest').textContent = best ? Number(best).toFixed(1) + ' Mbps' : '—';

    $('rowPanel').classList.toggle('hidden', !isAdmin);
  }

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
    U.toast('نسخه 2.1 · پروکسی پرسرعت تلگرام');
  });

  // ================================================================= INIT
  setInterval(load, 60000);
  load();
  renderAccount();
})();
