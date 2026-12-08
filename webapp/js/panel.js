/* Admin panel — iOS style: segmented · inset list · action sheet · alert */
(function () {
  'use strict';
  const U = window.UI;
  const $ = function (id) { return document.getElementById(id); };

  // icons ---------------------------------------------------------------
  $('brandMark').innerHTML = U.icons.lock;
  $('refreshBtn').innerHTML = U.icons.refresh;
  $('addIc').innerHTML = U.icons.plus;
  $('listIc').innerHTML = U.icons.server;
  $('pemptyIc').innerHTML = U.icons.search;
  $('lockIc').innerHTML = U.icons.lock;
  $('a1').innerHTML = U.icons.pulse;
  $('a2').innerHTML = U.icons.swap;
  $('a3').innerHTML = U.icons.edit;
  $('a4').innerHTML = U.icons.trash;

  const state = { list: [], status: 'all', q: '', current: null, editing: null };

  // ------------------------------------------------------------- helpers
  function typeIcon(p) { return p.type === 'mtproto' ? U.icons.shield : U.icons.globe; }

  function rowHtml(p, i) {
    const label = U.stripFlags(p.label) || ('پروکسی #' + p.id);
    const on = p.status === 'active';
    return (
      '<button class="iorow" data-id="' + p.id + '" style="animation-delay:' + Math.min(i * 40, 280) + 'ms">' +
        '<span class="r-ico ' + p.type + '">' + typeIcon(p) + '</span>' +
        '<span class="r-main">' +
          '<span class="r-t">' + U.escapeHtml(label) + '</span>' +
          '<span class="r-s">' + U.escapeHtml(p.host_port) + ' · ' + (p.type === 'mtproto' ? 'MTProto' : 'SOCKS5') + '</span>' +
        '</span>' +
        '<span class="r-meta">' +
          '<span class="ping-badge ' + U.pingClass(p.ping_ms) + '" style="padding:3px 8px;font-size:11px"><i class="dot"></i>' +
            (p.ping_ms == null ? '—' : p.ping_ms) + '</span>' +
          '<span class="dot-status ' + (on ? 'on' : 'off') + '"><i class="d"></i>' + (on ? 'فعال' : 'استفاده') + '</span>' +
        '</span>' +
        '<span class="r-chev">' + U.icons.chev + '</span>' +
      '</button>'
    );
  }

  function renderList() {
    const rows = state.list;
    $('listCount').textContent = rows.length ? rows.length + ' مورد' : '';
    if (!rows.length) {
      $('plist').classList.add('hidden');
      $('pempty').classList.remove('hidden');
      return;
    }
    $('pempty').classList.add('hidden');
    $('plist').classList.remove('hidden');
    $('plist').innerHTML = rows.map(rowHtml).join('');
  }

  function renderStats(s) {
    U.countUp($('psTotal'), s.total);
    U.countUp($('psActive'), s.active);
    U.countUp($('psUsed'), s.used);
    U.countUp($('psPing'), s.avg_ping);
    const t = Math.max(1, s.total);
    $('barActive').style.width = Math.round((s.active / t) * 100) + '%';
    $('barUsed').style.width = Math.round((s.used / t) * 100) + '%';
    $('barPing').style.width = Math.min(100, Math.round((s.avg_ping / 300) * 100)) + '%';
  }

  // --------------------------------------------------------------- data
  async function loadStats() { renderStats(await U.api('/api/admin/stats')); }

  async function loadList() {
    let qs = '?status=' + encodeURIComponent(state.status);
    if (state.q) qs += '&q=' + encodeURIComponent(state.q);
    state.list = await U.api('/api/admin/proxies' + qs);
    renderList();
  }

  async function refresh() {
    await Promise.all([loadStats(), loadList()]).catch(function (e) {
      U.toast(e.message, 'err');
    });
  }

  // ---------------------------------------------------------------- add
  async function addProxies() {
    const input = $('addInput').value.trim();
    if (!input) { U.toast('اول لینک‌ها رو وارد کن', 'err'); U.haptic('error'); return; }
    const btn = $('addBtn');
    btn.disabled = true;
    const old = btn.textContent;
    btn.innerHTML = '<span class="spin">⏳</span> در حال افزودن…';
    try {
      const res = await U.api('/api/admin/proxies', {
        method: 'POST',
        body: { input: input, label: $('addLabel').value.trim() }
      });
      const n = res.added.length, m = res.errors.length;
      if (n) { U.haptic('success'); U.toast(n + ' پروکسی اضافه شد ✓'); $('addInput').value = ''; }
      if (m) { U.toast(n + ' اضافه شد، ' + m + ' ناموفق', 'err'); console.warn(res.errors); }
      await refresh();
    } catch (e) {
      U.haptic('error'); U.toast(e.message, 'err');
    } finally {
      btn.disabled = false; btn.textContent = old;
    }
  }

  // -------------------------------------------------------- action sheet
  function openBack(el) { el.classList.add('open'); }
  function closeBack(el) { el.classList.remove('open'); }

  function openActions(p) {
    state.current = p;
    const label = U.stripFlags(p.label) || ('پروکسی #' + p.id);
    $('asTitle').textContent = '#' + p.id + ' · ' + label + ' — ' + p.host_port;
    openBack($('actionBack'));
    U.haptic('light');
  }

  async function handleAction(a) {
    const p = state.current;
    if (!p) return;
    closeBack($('actionBack'));
    try {
      if (a === 'ping') {
        U.toast('در حال تست…');
        const fresh = await U.api('/api/admin/proxies/' + p.id + '/ping', { method: 'POST' });
        Object.assign(p, fresh);
        renderList(); loadStats();
        if (fresh.ping_ms != null) { U.haptic('success'); U.toast(fresh.ping_ms + ' ms ✓'); }
        else { U.haptic('error'); U.toast('پاسخ نداد ✗', 'err'); }
      } else if (a === 'status') {
        U.haptic('medium');
        const next = p.status === 'active' ? 'used' : 'active';
        const fresh = await U.api('/api/admin/proxies/' + p.id + '/status', {
          method: 'POST', body: { status: next }
        });
        Object.assign(p, fresh);
        renderList(); loadStats();
        U.toast(next === 'active' ? 'فعال شد ●' : 'استفاده‌شده شد ◆');
      } else if (a === 'edit') {
        openEdit(p);
      } else if (a === 'del') {
        openDelete(p);
      }
    } catch (e) {
      U.haptic('error'); U.toast(e.message, 'err');
    }
  }

  // ---------------------------------------------------------------- edit
  function openEdit(p) {
    state.editing = p;
    $('editId').textContent = '#' + p.id;
    $('edLabel').value = p.label || '';
    $('edWheel').value = p.wheel_label || '';
    $('edStatus').value = p.status;
    $('edType').value = p.type;
    $('edServer').value = p.server;
    $('edPort').value = p.port;
    $('edSecret').value = p.secret || '';
    $('edUser').value = p.username || '';
    $('edPass').value = p.password || '';
    syncType();
    openBack($('editBack'));
  }

  function syncType() {
    const isMt = $('edType').value === 'mtproto';
    $('edSecretWrap').classList.toggle('hidden', !isMt);
    $('edAuthWrap').classList.toggle('hidden', isMt);
  }
  $('edType').addEventListener('change', syncType);

  async function saveEdit() {
    const p = state.editing;
    if (!p) return;
    const btn = $('edSave');
    btn.disabled = true;
    try {
      const fresh = await U.api('/api/admin/proxies/' + p.id, {
        method: 'PUT',
        body: {
          label: $('edLabel').value.trim(),
          wheel_label: $('edWheel').value.trim(),
          status: $('edStatus').value,
          type: $('edType').value,
          server: $('edServer').value.trim(),
          port: parseInt($('edPort').value, 10),
          secret: $('edSecret').value.trim(),
          username: $('edUser').value.trim(),
          password: $('edPass').value.trim()
        }
      });
      Object.assign(p, fresh);
      renderList(); loadStats();
      closeBack($('editBack'));
      U.haptic('success'); U.toast('ذخیره شد ✓');
    } catch (e) {
      U.haptic('error'); U.toast(e.message, 'err');
    } finally { btn.disabled = false; }
  }

  // --------------------------------------------------------------- delete
  function openDelete(p) {
    state.current = p;
    const label = U.stripFlags(p.label) || p.host_port;
    $('delDesc').textContent = '«' + label + '» حذف بشه؟ این عمل برگشت‌پذیر نیست.';
    openBack($('delBack'));
    U.haptic('medium');
  }

  async function confirmDelete() {
    const p = state.current;
    if (!p) return;
    try {
      await U.api('/api/admin/proxies/' + p.id, { method: 'DELETE' });
      closeBack($('delBack'));
      U.haptic('success'); U.toast('حذف شد ✓');
      await refresh();
    } catch (e) {
      U.haptic('error'); U.toast(e.message, 'err');
    }
  }

  // ------------------------------------------------------------- ping all
  async function pingAll() {
    const btn = $('pingAllBtn');
    btn.disabled = true;
    const old = btn.textContent;
    btn.innerHTML = '<span class="spin">⏳</span>';
    try {
      const res = await U.api('/api/admin/ping-all', { method: 'POST' });
      renderStats(res.stats);
      state.list = res.proxies;
      renderList();
      U.haptic('success'); U.toast('تست همه انجام شد ✓');
    } catch (e) {
      U.haptic('error'); U.toast(e.message, 'err');
    } finally {
      btn.disabled = false; btn.textContent = old;
    }
  }

  // -------------------------------------------------------------- events
  $('addBtn').addEventListener('click', addProxies);
  $('clearAddBtn').addEventListener('click', function () {
    $('addInput').value = ''; $('addLabel').value = ''; $('addInput').focus();
  });
  $('pingAllBtn').addEventListener('click', pingAll);
  $('refreshBtn').addEventListener('click', function () {
    $('refreshBtn').classList.add('spin');
    refresh().finally(function () {
      setTimeout(function () { $('refreshBtn').classList.remove('spin'); }, 400);
    });
  });

  // segmented — pill anchored at RIGHT (RTL: first segment is rightmost)
  const seg = $('statusSeg');
  const segPill = $('segPill');
  segPill.style.left = 'auto';
  segPill.style.right = '3px';
  function movePillR(i) { segPill.style.transform = 'translateX(' + (-i * 100) + '%)'; }
  movePillR(0);

  seg.addEventListener('click', function (ev) {
    const b = ev.target.closest('button[data-s]');
    if (!b) return;
    const btns = Array.prototype.slice.call(seg.querySelectorAll('button'));
    const i = btns.indexOf(b);
    btns.forEach(function (x, j) { x.classList.toggle('active', j === i); });
    movePillR(i);
    state.status = b.dataset.s;
    U.haptic('light');
    loadList().catch(function (e) { U.toast(e.message, 'err'); });
  });

  $('searchInput').addEventListener('input', U.debounce(function () {
    state.q = $('searchInput').value.trim();
    loadList().catch(function (e) { U.toast(e.message, 'err'); });
  }, 300));

  $('plist').addEventListener('click', function (ev) {
    const row = ev.target.closest('.iorow');
    if (!row) return;
    const p = state.list.find(function (x) { return String(x.id) === row.dataset.id; });
    if (p) openActions(p);
  });

  $('actionBack').addEventListener('click', function (ev) {
    if (ev.target === $('actionBack')) closeBack($('actionBack'));
    const b = ev.target.closest('.as-btn');
    if (b) handleAction(b.dataset.a);
  });
  $('asCancel').addEventListener('click', function () { closeBack($('actionBack')); });

  $('edSave').addEventListener('click', saveEdit);
  $('edCancel').addEventListener('click', function () { closeBack($('editBack')); });
  $('editBack').addEventListener('click', function (ev) {
    if (ev.target === $('editBack')) closeBack($('editBack'));
  });

  $('delConfirm').addEventListener('click', confirmDelete);
  $('delCancel').addEventListener('click', function () { closeBack($('delBack')); });
  $('delBack').addEventListener('click', function (ev) {
    if (ev.target === $('delBack')) closeBack($('delBack'));
  });

  // ---------------------------------------------------------------- boot
  async function boot() {
    try {
      const me = await U.api('/api/admin/whoami');
      $('meChip').textContent = '👤 ' + (me.first_name || me.username || 'مدیر');
      $('lock').classList.add('hidden');
      $('panel').classList.remove('hidden');
      await refresh();
      setInterval(refresh, 45000);
    } catch (e) {
      $('panel').classList.add('hidden');
      $('lock').classList.remove('hidden');
    }
  }
  boot();
})();
