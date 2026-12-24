/* Kilo Pay — offline work & pay tracker. Pay = kg × rate (default 1.3 ₪). */
(() => {
  'use strict';

  const STORAGE_KEY = 'kilopay.v1';
  const DEFAULT_RATE = 1.3;

  // ---------- Helpers ----------
  const $ = (sel) => document.querySelector(sel);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const payFor = (kg, rate) => round2(kg * rate);
  const money = (n) => '₪' + round2(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const moneyShort = (n) => '₪' + round2(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
  const kgFmt = (n) => round2(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const dayKey = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const fmtDateTime = (iso) => `${fmtDate(iso)} · ${fmtTime(iso)}`;
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toLocalInput = (iso) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }

  // ---------- State ----------
  function newSheet(name) {
    return { id: uid(), name, rate: DEFAULT_RATE, createdAt: new Date().toISOString(), entries: [] };
  }
  function defaultSheetName() {
    return 'Sheet · ' + new Date().toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && Array.isArray(s.sheets) && s.sheets.length) return s;
      }
    } catch (e) { console.error('Load failed', e); }
    const first = newSheet(defaultSheetName());
    return { version: 1, sheets: [first], activeSheetId: first.id, lastBackupAt: null };
  }

  let state = load();
  const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  const activeSheet = () => state.sheets.find((s) => s.id === state.activeSheetId) || state.sheets[0];

  function sheetTotals(sheet) {
    const kg = sheet.entries.reduce((a, e) => a + e.kg, 0);
    const pay = sheet.entries.reduce((a, e) => a + payFor(e.kg, sheet.rate), 0);
    const days = new Set(sheet.entries.map((e) => dayKey(e.at))).size;
    return { kg: round2(kg), pay: round2(pay), days };
  }

  // ---------- Rendering ----------
  function renderSheetSelect() {
    const sel = $('#sheetSelect');
    sel.innerHTML = state.sheets
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((s) => `<option value="${s.id}" ${s.id === state.activeSheetId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`)
      .join('');
  }

  function renderDashboard() {
    const sheet = activeSheet();
    const t = sheetTotals(sheet);
    $('#heroSheetName').textContent = sheet.name;
    $('#statPay').textContent = money(t.pay);
    $('#statKg').textContent = kgFmt(t.kg);
    $('#statRate').textContent = sheet.rate;
    $('#statDays').textContent = t.days;
    $('#statAvg').textContent = t.days ? money(t.pay / t.days) : '₪0';
    $('#statAvgKg').textContent = t.days ? kgFmt(t.kg / t.days) + ' kg' : '0';

    // Group by day
    const byDay = new Map();
    for (const e of sheet.entries) {
      const k = dayKey(e.at);
      byDay.set(k, (byDay.get(k) || 0) + payFor(e.kg, sheet.rate));
    }

    // Week (starting Sunday) and month
    const now = new Date();
    const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    let week = 0, month = 0;
    for (const e of sheet.entries) {
      const d = new Date(e.at);
      const p = payFor(e.kg, sheet.rate);
      if (d >= weekStart) week += p;
      if (d >= monthStart) month += p;
    }
    $('#statWeek').textContent = money(week);
    $('#statMonth').textContent = money(month);

    // Best day
    let best = null;
    for (const [k, v] of byDay) if (!best || v > best.v) best = { k, v };
    $('#statBest').textContent = best ? money(best.v) : '—';
    $('#statBestDate').textContent = best ? fmtDate(best.k + 'T12:00:00') : '';

    // Chart: last 14 work days
    const days = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-14);
    const chart = $('#chart');
    if (!days.length) {
      chart.innerHTML = '<p class="empty">Log some work to see your chart.</p>';
    } else {
      const max = Math.max(...days.map((d) => d[1])) || 1;
      chart.innerHTML = days.map(([k, v]) => {
        const d = new Date(k + 'T12:00:00');
        const h = Math.max(2, (v / max) * 100);
        return `<div class="bar-wrap"><div class="bar" style="height:${h}%"><span>${moneyShort(v)}</span></div><div class="bar-label">${d.getDate()}/${d.getMonth() + 1}</div></div>`;
      }).join('');
    }

    // All sheets
    let allPay = 0, allKg = 0;
    for (const s of state.sheets) { const st = sheetTotals(s); allPay += st.pay; allKg += st.kg; }
    $('#statAllPay').textContent = money(allPay);
    $('#statAllKg').textContent = kgFmt(allKg) + ' kg';
    $('#statAllSheets').textContent = state.sheets.length;
  }

  function renderEntries() {
    const sheet = activeSheet();
    const list = $('#entryList');
    const entries = sheet.entries.slice().sort((a, b) => b.at.localeCompare(a.at));
    $('#entryCount').textContent = entries.length ? `(${entries.length})` : '';
    $('#entryEmpty').style.display = entries.length ? 'none' : 'block';
    list.innerHTML = entries.map((e) => `
      <li class="entry">
        <div class="entry-main">
          <div class="entry-date">${fmtDate(e.at)}</div>
          <div class="entry-meta">${fmtTime(e.at)}${e.note ? ' · ' + escapeHtml(e.note) : ''}</div>
        </div>
        <div>
          <div class="entry-pay">${money(payFor(e.kg, sheet.rate))}</div>
          <div class="entry-kg">${kgFmt(e.kg)} kg</div>
        </div>
        <button data-edit="${e.id}" aria-label="Edit entry">✎</button>
      </li>`).join('');
  }

  function renderSheets() {
    const list = $('#sheetList');
    list.innerHTML = state.sheets
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((s) => {
        const t = sheetTotals(s);
        const current = s.id === state.activeSheetId;
        return `
        <li class="sheet ${current ? 'current' : ''}">
          <div class="sheet-head">
            <div>
              <div class="sheet-name">${escapeHtml(s.name)}</div>
              <div class="muted small">Created ${fmtDate(s.createdAt)}</div>
            </div>
            ${current ? '<span class="badge">Active</span>' : ''}
          </div>
          <div class="sheet-stats">
            <span><strong>${money(t.pay)}</strong></span>
            <span class="muted">${kgFmt(t.kg)} kg</span>
            <span class="muted">${t.days} day${t.days === 1 ? '' : 's'}</span>
          </div>
          <div class="sheet-actions">
            ${current ? '' : `<button class="btn primary" data-open="${s.id}">Open</button>`}
            <button class="btn" data-rename="${s.id}">Rename</button>
            <button class="btn danger" data-delete="${s.id}">Delete</button>
          </div>
        </li>`;
      }).join('');
  }

  function renderBackupInfo() {
    $('#lastBackup').textContent = state.lastBackupAt ? 'Last backup: ' + fmtDateTime(state.lastBackupAt) : 'No backup made yet.';
  }

  function renderAll() {
    renderSheetSelect();
    renderDashboard();
    renderEntries();
    renderSheets();
    renderBackupInfo();
  }

  // ---------- Navigation ----------
  function showView(name) {
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === name));
    window.scrollTo(0, 0);
    if (name === 'log') updateNowLabel();
  }
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => showView(t.dataset.view)));

  // ---------- Logging ----------
  const kgInput = $('#kgInput');
  function updatePreview() {
    const kg = parseFloat(kgInput.value) || 0;
    $('#payPreview').textContent = money(payFor(kg, activeSheet().rate));
  }
  function updateNowLabel() {
    $('#nowLabel').textContent = 'Will be saved with: ' + fmtDateTime(new Date().toISOString());
  }
  kgInput.addEventListener('input', updatePreview);
  setInterval(() => { if ($('#view-log').classList.contains('active')) updateNowLabel(); }, 30000);

  $('#logForm').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const kg = parseFloat(kgInput.value);
    if (!(kg > 0)) { toast('Enter the kilograms first'); return; }
    const sheet = activeSheet();
    sheet.entries.push({ id: uid(), kg: round2(kg), at: new Date().toISOString(), note: $('#noteInput').value.trim() });
    save();
    kgInput.value = '';
    $('#noteInput').value = '';
    updatePreview();
    kgInput.blur();
    renderAll();
    toast(`Saved ${kgFmt(kg)} kg → ${money(payFor(kg, sheet.rate))}`);
  });

  // ---------- Edit entry ----------
  const dlg = $('#editDialog');
  let editingId = null;
  $('#entryList').addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-edit]');
    if (!btn) return;
    const e = activeSheet().entries.find((x) => x.id === btn.dataset.edit);
    if (!e) return;
    editingId = e.id;
    $('#editKg').value = e.kg;
    $('#editDate').value = toLocalInput(e.at);
    $('#editNote').value = e.note || '';
    dlg.showModal();
  });
  $('#editForm').addEventListener('submit', (ev) => {
    const action = ev.submitter && ev.submitter.value;
    if (action !== 'save') return;
    const e = activeSheet().entries.find((x) => x.id === editingId);
    const kg = parseFloat($('#editKg').value);
    const date = new Date($('#editDate').value);
    if (!e || !(kg > 0) || isNaN(date)) { ev.preventDefault(); toast('Check the values'); return; }
    e.kg = round2(kg);
    e.at = date.toISOString();
    e.note = $('#editNote').value.trim();
    save(); renderAll(); toast('Entry updated');
  });
  $('#editDelete').addEventListener('click', () => {
    if (!confirm('Delete this entry?')) return;
    const sheet = activeSheet();
    sheet.entries = sheet.entries.filter((x) => x.id !== editingId);
    save(); dlg.close(); renderAll(); toast('Entry deleted');
  });

  // ---------- Sheets ----------
  function createSheet() {
    const name = prompt('Name for the new pay sheet:', defaultSheetName());
    if (name === null) return;
    const s = newSheet(name.trim() || defaultSheetName());
    state.sheets.push(s);
    state.activeSheetId = s.id;
    save(); renderAll(); updatePreview();
    toast('New sheet created — previous sheets are kept');
  }
  $('#newSheetBtn').addEventListener('click', createSheet);
  $('#newSheetTop').addEventListener('click', createSheet);
  $('#sheetSelect').addEventListener('change', (ev) => {
    state.activeSheetId = ev.target.value;
    save(); renderAll(); updatePreview();
  });
  $('#sheetList').addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.open) {
      state.activeSheetId = b.dataset.open;
      save(); renderAll(); updatePreview(); toast('Sheet opened');
    } else if (b.dataset.rename) {
      const s = state.sheets.find((x) => x.id === b.dataset.rename);
      const name = prompt('Rename sheet:', s.name);
      if (name && name.trim()) { s.name = name.trim(); save(); renderAll(); }
    } else if (b.dataset.delete) {
      const s = state.sheets.find((x) => x.id === b.dataset.delete);
      const t = sheetTotals(s);
      if (!confirm(`Delete "${s.name}" (${t.days} days, ${money(t.pay)})? This cannot be undone.\n\nTip: export a backup first.`)) return;
      state.sheets = state.sheets.filter((x) => x.id !== s.id);
      if (!state.sheets.length) state.sheets.push(newSheet(defaultSheetName()));
      if (!state.sheets.some((x) => x.id === state.activeSheetId)) state.activeSheetId = state.sheets[0].id;
      save(); renderAll(); toast('Sheet deleted');
    }
  });

  // ---------- Export / Import ----------
  async function saveJsonFile(filename, data) {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    // iPhone: share sheet lets you "Save to Files"
    try {
      const file = new File([blob], filename, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        return true;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return false;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  }
  const stamp = () => dayKey(new Date().toISOString());

  $('#exportAll').addEventListener('click', async () => {
    const data = { app: 'kilo-pay', version: 1, exportedAt: new Date().toISOString(), sheets: state.sheets, activeSheetId: state.activeSheetId };
    if (await saveJsonFile(`kilopay-backup-${stamp()}.json`, data)) {
      state.lastBackupAt = new Date().toISOString(); save(); renderBackupInfo(); toast('Backup exported');
    }
  });
  $('#exportCurrent').addEventListener('click', async () => {
    const s = activeSheet();
    const safe = s.name.replace(/[^\w\-]+/g, '_').slice(0, 40);
    const data = { app: 'kilo-pay', version: 1, exportedAt: new Date().toISOString(), sheets: [s], totals: sheetTotals(s) };
    if (await saveJsonFile(`kilopay-${safe}-${stamp()}.json`, data)) toast('Sheet exported');
  });

  let importMode = 'merge';
  $('#importMerge').addEventListener('click', () => { importMode = 'merge'; $('#importFile').click(); });
  $('#importReplace').addEventListener('click', () => { importMode = 'replace'; $('#importFile').click(); });
  $('#importFile').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const sheets = (data && Array.isArray(data.sheets)) ? data.sheets : null;
      const valid = sheets && sheets.every((s) => s && s.id && typeof s.name === 'string' && Array.isArray(s.entries)
        && s.entries.every((e) => e && e.id && typeof e.kg === 'number' && typeof e.at === 'string'));
      if (!valid || !sheets.length) throw new Error('Not a Kilo Pay backup');
      for (const s of sheets) { if (typeof s.rate !== 'number') s.rate = DEFAULT_RATE; if (!s.createdAt) s.createdAt = new Date().toISOString(); }

      if (importMode === 'replace') {
        if (!confirm(`Replace ALL current data with ${sheets.length} sheet(s) from the file?`)) return;
        state.sheets = sheets;
        state.activeSheetId = sheets.some((s) => s.id === data.activeSheetId) ? data.activeSheetId : sheets[0].id;
        toast('Data restored');
      } else {
        let added = 0, mergedEntries = 0;
        for (const s of sheets) {
          const existing = state.sheets.find((x) => x.id === s.id);
          if (!existing) { state.sheets.push(s); added++; continue; }
          const ids = new Set(existing.entries.map((e) => e.id));
          for (const e of s.entries) if (!ids.has(e.id)) { existing.entries.push(e); mergedEntries++; }
        }
        toast(`Imported ${added} sheet(s), ${mergedEntries} extra entries`);
      }
      save(); renderAll(); updatePreview();
    } catch (err) {
      alert('Could not import file: ' + err.message);
    }
  });

  // ---------- Storage & offline ----------
  async function initStorage() {
    if (navigator.storage && navigator.storage.persist) {
      try {
        const persisted = await navigator.storage.persist();
        $('#storageInfo').textContent = persisted ? 'Storage: persistent ✓' : 'Tip: add the app to your Home Screen so iOS keeps your data. Export backups regularly.';
      } catch { /* ignore */ }
    }
  }
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW failed', e)));
  }

  renderAll();
  updatePreview();
  initStorage();
})();
