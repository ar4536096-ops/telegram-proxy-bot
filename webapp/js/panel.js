/* Admin panel */
(function () {
  'use strict';
  const U = window.UI;

  const $ = function (id) { return document.getElementById(id); };
  const el = {
    lock: $('lock'), panel: $('panel'),
    meChip: $('meChip'),
    stTotal: $('stTotal'), stActive: $('stActive'), stUsed: $('stUsed'), stPing: $('stPing'),
    addInput: $('addInput'), addLabel: $('addLabel'),
    addBtn: $('addBtn'), clearAddBtn: $('clearAddBtn'),
    statusFilters: $('statusFilters'), pingAllBtn: $('pingAllBtn'),
    searchInput: $('searchInput'),
    plist: $('plist'), pempty: $('pempty'), listCount: $('listCount'),
    editModal: $('editModal'), delModal: $('delModal')
  };

  const state = { list: [], status: 'all', q: '', editing: null, deleting: null };

  // ------------------------------------------------------------ helpers
  function typeOf(p) { return p.type === 'mtproto' ? 'MTProto' : 'SOCKS5'; }

  function rowHtml(p, i) {
    const label = p.label || ('پروکسی #' + p.id);
    const glyph = U.avatarGlyph(label, '🌐');
    const stTx = p.status === 'active' ? 'فعال' : 'استفاده‌شده';
    return (
      '<div class="prow" data-id="' + p.id + '" style="animation-delay:' + Math.min(i * 45, 300) + 'ms">' +
        '<div class="prow-top">' +
          '<div class="pc-avatar" style="--h:' + U.hue(p.id) + '">' + U.escapeHtml(glyph) + '</div>' +
          '<div class="prow-info">' +
            '<div class="t">' + U.escapeHtml(label) + '</div>' +
            '<div class="s">' + U.escapeHtml(p.host_port) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="prow-meta">' +
          '<span class="badge type">' + typeOf(p) + '</span>' +
          '<span class="badge ' + U.pingClass(p.ping_ms) + '">⚡ ' + U.escapeHtml(U.fmtPing(p.ping_ms)) + '</span>' +
          '<span class="badge status-' + (p.status === 'active' ? 'active' : 'used') + '">' + stTx + '</span>' +
          '<span class="badge uses">🔗 ' + p.uses + '</span>' +
        '</div>' +
        '<div class="prow-actions">' +
          '<button class="act ping" data-act="ping">📡 تست</button>' +
          '<button class="act status" data-act="status">🔁 وضعیت</button>' +
          '<button class="act edit" data-act="edit">✏️ ویرایش</button>' +
          '<button class="act del" data-act="del">🗑 حذف</button>' +
        '</div>' +
      '</div>'
    );
  }

  function renderList() {
    const rows = state.list;
    el.listCount.textContent = rows.length ? '(' + rows.length + ')' : '';
    if (!rows.length) {
      el.plist.classList.add('hidden');
      el.pempty.classList.remove('hidden');
      return;
    }
    el.pempty.classList.add('hidden');
    el.plist.classList.remove('hidden');
    el.plist.innerHTML = rows.map(rowHtml).join('');
  }

  function renderStats(s) {
    el.stTotal.textContent = s.total;
    el.stActive.textContent = s.active;
    el.stUsed.textContent = s.used;
    el.stPing.textContent = s.avg_ping ? s.avg_ping + 'ms' : '—';
  }

  // ------------------------------------------------------------ data
  async function loadStats() {
    renderStats(await U.api('/api/admin/stats'));
  }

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

  // ------------------------------------------------------------ add
  async function addProxies() {
    const input = el.addInput.value.trim();
    if (!input) { U.toast('اول لینک‌ها را وارد کنید', 'err'); U.haptic('error'); return; }
    el.addBtn.disabled = true;
    const old = el.addBtn.textContent;
    el.addBtn.innerHTML = '<span class="spin">⏳</span> در حال افزودن…';
    try {
      const res = await U.api('/api/admin/proxies', {
        method: 'POST',
        body: { input: input, label: el.addLabel.value.trim() }
      });
      const n = res.added.length, m = res.errors.length;
      if (n) { U.haptic('success'); U.toast('✅ ' + n + ' پروکسی اضافه شد'); el.addInput.value = ''; }
      if (m) {
        U.toast('⚠️ ' + n + ' اضافه شد، ' + m + ' ناموفق', 'err');
        console.warn('add errors:', res.errors);
      }
      await refresh();
    } catch (e) {
      U.haptic('error');
      U.toast(e.message, 'err');
    } finally {
      el.addBtn.disabled = false;
      el.addBtn.textContent = old;
    }
  }

  // ------------------------------------------------------------ actions
  async function rowAction(act, id) {
    const p = state.list.find(function (x) { return String(x.id) === String(id); });
    if (!p) return;
    try {
      if (act === 'ping') {
        U.haptic('light');
        U.toast('📡 در حال تست…');
        const fresh = await U.api('/api/admin/proxies/' + id + '/ping', { method: 'POST' });
        Object.assign(p, fresh);
        renderList();
        if (fresh.ping_ms != null) { U.haptic('success'); U.toast('⚡ ' + fresh.ping_ms + ' ms'); }
        else { U.haptic('error'); U.toast('❌ پاسخ نداد', 'err'); }
        loadStats();
      } else if (act === 'status') {
        U.haptic('medium');
        const next = p.status === 'active' ? 'used' : 'active';
        const fresh = await U.api('/api/admin/proxies/' + id + '/status', {
          method: 'POST', body: { status: next }
        });
        Object.assign(p, fresh);
        renderList();
        loadStats();
        U.toast(next === 'active' ? '🟢 فعال شد' : '🟠 استفاده‌شده شد');
      } else if (act === 'edit') {
        openEdit(p);
      } else if (act === 'del') {
        openDelete(p);
      }
    } catch (e) {
      U.haptic('error');
      U.toast(e.message, 'err');
    }
  }

  async function pingAll() {
    el.pingAllBtn.disabled = true;
    const old = el.pingAllBtn.innerHTML;
    el.pingAllBtn.innerHTML = '<span class="spin">📡</span> تست…';
    try {
      const res = await U.api('/api/admin/ping-all', { method: 'POST' });
      renderStats(res.stats);
      state.list = res.proxies;
      renderList();
      U.haptic('success');
      U.toast('✅ تست همه انجام شد');
    } catch (e) {
      U.haptic('error');
      U.toast(e.message, 'err');
    } finally {
      el.pingAllBtn.disabled = false;
      el.pingAllBtn.innerHTML = old;
    }
  }

  // ------------------------------------------------------------ edit modal
  function openModal(m) { m.classList.add('open'); }
  function closeModal(m) { m.classList.remove('open'); }

  function openEdit(p) {
    state.editing = p;
    $('editId').textContent = '#' + p.id;
    $('edLabel').value = p.label || '';
    $('edStatus').value = p.status;
    $('edType').value = p.type;
    $('edServer').value = p.server;
    $('edPort').value = p.port;
    $('edSecret').value = p.secret || '';
    $('edUser').value = p.username || '';
    $('edPass').value = p.password || '';
    syncTypeFields();
    openModal(el.editModal);
    U.haptic('light');
  }

  function syncTypeFields() {
    const isMt = $('edType').value === 'mtproto';
    $('edSecretWrap').classList.toggle('hidden', !isMt);
    $('edAuthWrap').classList.toggle('hidden', isMt);
  }
  $('edType').addEventListener('change', syncTypeFields);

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
      renderList();
      loadStats();
      closeModal(el.editModal);
      U.haptic('success');
      U.toast('✅ ذخیره شد');
    } catch (e) {
      U.haptic('error');
      U.toast(e.message, 'err');
    } finally {
      btn.disabled = false;
    }
  }

  // ------------------------------------------------------- delete modal
  function openDelete(p) {
    state.deleting = p;
    $('delDesc').textContent = (p.label || p.host_port) + ' حذف شود؟';
    openModal(el.delModal);
    U.haptic('medium');
  }

  async function confirmDelete() {
    const p = state.deleting;
    if (!p) return;
    try {
      await U.api('/api/admin/proxies/' + p.id, { method: 'DELETE' });
      closeModal(el.delModal);
      U.haptic('success');
      U.toast('🗑 حذف شد');
      await refresh();
    } catch (e) {
      U.haptic('error');
      U.toast(e.message, 'err');
    }
  }

  // ------------------------------------------------------------ events
  el.addBtn.addEventListener('click', addProxies);
  el.clearAddBtn.addEventListener('click', function () {
    el.addInput.value = ''; el.addLabel.value = ''; el.addInput.focus();
  });
  el.pingAllBtn.addEventListener('click', pingAll);

  el.statusFilters.addEventListener('click', function (ev) {
    const chip = ev.target.closest('.chip');
    if (!chip) return;
    state.status = chip.dataset.s;
    el.statusFilters.querySelectorAll('.chip').forEach(function (c) {
      c.classList.toggle('active', c === chip);
    });
    U.haptic('light');
    loadList().catch(function (e) { U.toast(e.message, 'err'); });
  });

  el.searchInput.addEventListener('input', U.debounce(function () {
    state.q = el.searchInput.value.trim();
    loadList().catch(function (e) { U.toast(e.message, 'err'); });
  }, 300));

  el.plist.addEventListener('click', function (ev) {
    const btn = ev.target.closest('[data-act]');
    if (!btn) return;
    const row = btn.closest('.prow');
    if (row) rowAction(btn.dataset.act, row.dataset.id);
  });

  $('edSave').addEventListener('click', saveEdit);
  $('edCancel').addEventListener('click', function () { closeModal(el.editModal); });
  $('delConfirm').addEventListener('click', confirmDelete);
  $('delCancel').addEventListener('click', function () { closeModal(el.delModal); });
  [el.editModal, el.delModal].forEach(function (m) {
    m.addEventListener('click', function (ev) { if (ev.target === m) closeModal(m); });
  });

  // ------------------------------------------------------------ boot
  async function boot() {
    try {
      const me = await U.api('/api/admin/whoami');
      const name = me.first_name || me.username || 'مدیر';
      el.meChip.textContent = '👤 ' + name;
      el.lock.classList.add('hidden');
      el.panel.classList.remove('hidden');
      await refresh();
      setInterval(refresh, 45000);
    } catch (e) {
      el.panel.classList.add('hidden');
      el.lock.classList.remove('hidden');
      if (e.message && e.message.indexOf('دسترسی') === -1 && e.message.indexOf('احراز') === -1) {
        U.toast(e.message, 'err');
      }
    }
  }

  boot();
})();
