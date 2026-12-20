const S = MA_Store;
const $ = id => document.getElementById(id);
const CONDITIONS = ['Excellent', 'Very good', 'Good', 'Fair', 'Poor'];
const SAMPLE_VEHICLE = {
  year: 2021, make: 'Toyota', model: 'Camry', trim: 'SE', mileage: 34250, price: 23995, stock: 'T1234',
  vin: '4T1G11AK0MU000000', bodyStyle: 'Sedan', extColor: 'Celestial Silver', intColor: 'Black',
  transmission: 'Automatic', fuel: 'Gasoline', condition: 'Used', description: 'One owner, clean history, new tires.'
};

let currentStoreId = null;
let pendingImport = null; // { headers, records }

function msg(el, text, kind) {
  el.innerHTML = '';
  if (!text) return;
  const d = document.createElement('div');
  d.className = 'msg ' + (kind || 'ok');
  d.textContent = text;
  el.appendChild(d);
}

function download(filename, text, type) {
  const blob = new Blob([text], { type: type || 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function safeName(s) { return String(s || 'store').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase(); }

// ---------- You ----------
async function loadUser() {
  $('userName').value = (await S.getSettings()).userName || '';
}
$('saveUser').addEventListener('click', async () => {
  await S.saveSettings({ userName: $('userName').value.trim() });
  msg($('userMsg'), 'Saved.');
});

// ---------- Stores ----------
function fillConditionSelect(sel) {
  sel.innerHTML = '';
  CONDITIONS.forEach(c => { const o = document.createElement('option'); o.value = c; o.textContent = c; sel.appendChild(o); });
}
fillConditionSelect($('sCondNew'));
fillConditionSelect($('sCondUsed'));
$('placeholderList').textContent = MA_Template.PLACEHOLDERS.map(p => '{' + p + '}').join(' ');

async function loadStores(selectId) {
  const stores = await S.getStores();
  const settings = await S.getSettings();
  const ids = Object.keys(stores).sort((a, b) => stores[a].name.localeCompare(stores[b].name));
  const pick = $('storePick');
  pick.innerHTML = '';
  if (!ids.length) {
    const o = document.createElement('option'); o.textContent = 'No stores yet'; o.value = ''; pick.appendChild(o);
    pick.disabled = true;
    currentStoreId = null;
    showStoreForm(S.newStore(), true);
    $('storeFormTitle').textContent = 'Add your first store';
    updateStoreDependent(null);
    return;
  }
  pick.disabled = false;
  ids.forEach(id => { const o = document.createElement('option'); o.value = id; o.textContent = stores[id].name; pick.appendChild(o); });
  currentStoreId = (selectId && stores[selectId]) ? selectId : (stores[settings.selectedStoreId] ? settings.selectedStoreId : ids[0]);
  pick.value = currentStoreId;
  await S.saveSettings({ selectedStoreId: currentStoreId });
  showStoreForm(stores[currentStoreId], false);
  updateStoreDependent(stores[currentStoreId]);
}

let editing = null;
function showStoreForm(store, isNew) {
  editing = Object.assign({}, store);
  $('storeForm').classList.remove('hidden');
  $('storeFormTitle').textContent = isNew ? 'New store' : 'Store details';
  $('sName').value = store.name;
  $('sLimit').value = store.dailyLimit;
  $('sPhotos').value = store.maxPhotos;
  $('sCondNew').value = store.conditionNew;
  $('sCondUsed').value = store.conditionUsed;
  $('sTemplate').value = store.template;
  $('sDisclaimer').value = store.disclaimer;
  $('deleteStore').classList.toggle('hidden', isNew);
  msg($('storeMsg'), '');
  renderPreview();
}

function formStore() {
  return Object.assign({}, editing, {
    name: $('sName').value,
    dailyLimit: $('sLimit').value,
    maxPhotos: $('sPhotos').value,
    conditionNew: $('sCondNew').value,
    conditionUsed: $('sCondUsed').value,
    template: $('sTemplate').value,
    disclaimer: $('sDisclaimer').value
  });
}

function renderPreview() {
  const st = formStore();
  $('preview').textContent = MA_Template.render(st.template, SAMPLE_VEHICLE, { name: st.name || 'Your Dealership', disclaimer: st.disclaimer });
}
['sName', 'sTemplate', 'sDisclaimer'].forEach(id => $(id).addEventListener('input', renderPreview));

function updateStoreDependent(store) {
  document.querySelectorAll('.storeNameText').forEach(el => { el.textContent = store ? store.name : 'this store'; });
  const disabled = !store;
  $('csvFile').disabled = disabled;
  $('exportLog').disabled = disabled;
  resetImport();
}

$('storePick').addEventListener('change', async e => {
  await S.saveSettings({ selectedStoreId: e.target.value });
  loadStores(e.target.value);
});
$('addStore').addEventListener('click', () => {
  showStoreForm(S.newStore(), true);
  $('sName').focus();
});
$('resetTemplate').addEventListener('click', () => {
  $('sTemplate').value = MA_Template.STARTER_TEMPLATE;
  renderPreview();
});
$('storeForm').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    const saved = await S.saveStore(formStore());
    await S.saveSettings({ selectedStoreId: saved.id });
    await loadStores(saved.id);
    msg($('storeMsg'), 'Store saved.');
  } catch (err) {
    msg($('storeMsg'), err.message, 'err');
  }
});
$('deleteStore').addEventListener('click', async () => {
  const store = await S.getStore(editing.id);
  if (!store) return;
  const typed = prompt('This deletes ' + store.name + ', its queue and its posting log. Download a backup first if you might need them.\n\nType the store name to confirm:');
  if (typed === null) return;
  if (typed.trim() !== store.name) { msg($('storeMsg'), 'Name did not match. Nothing was deleted.', 'err'); return; }
  await S.deleteStore(store.id);
  await loadStores();
});

// ---------- Import ----------
function resetImport() {
  pendingImport = null;
  $('csvFile').value = '';
  $('mapping').classList.add('hidden');
  $('photoAccess').classList.add('hidden');
}

$('csvFile').addEventListener('change', async e => {
  const file = e.target.files[0];
  msg($('importMsg'), '');
  $('photoAccess').classList.add('hidden');
  if (!file) return;
  const parsed = MA_CSV.parse(await file.text());
  if (!parsed.headers.length || !parsed.records.length) {
    msg($('importMsg'), 'That file has no rows we can read. Make sure it is a CSV with a header row.', 'err');
    return;
  }
  pendingImport = parsed;
  const store = await S.getStore(currentStoreId);
  const guessed = MA_Fields.guessMapping(parsed.headers);
  // Use the saved mapping where its columns still exist in this file.
  const mapping = Object.assign({}, guessed);
  if (store.mapping) {
    MA_Fields.FIELDS.forEach(f => {
      const saved = store.mapping[f.key];
      if (f.multi) {
        const keep = (saved || []).filter(h => parsed.headers.includes(h));
        if (keep.length) mapping[f.key] = keep;
      } else if (saved === '' || (saved && parsed.headers.includes(saved))) mapping[f.key] = saved;
    });
  }
  renderMapping(parsed, mapping);
});

function renderMapping(parsed, mapping) {
  const tbody = $('mapTable').querySelector('tbody');
  tbody.innerHTML = '';
  const first = parsed.records[0];
  MA_Fields.FIELDS.forEach(f => {
    const tr = document.createElement('tr');
    const tdLabel = document.createElement('td');
    tdLabel.innerHTML = '';
    tdLabel.textContent = f.label;
    if (f.required) { const s = document.createElement('span'); s.className = 'req'; s.textContent = ' *'; tdLabel.appendChild(s); }
    if (f.multi) { const s = document.createElement('div'); s.className = 'muted small'; s.textContent = 'Hold Ctrl (Cmd on Mac) to pick several columns'; tdLabel.appendChild(s); }
    const tdSel = document.createElement('td');
    const sel = document.createElement('select');
    sel.dataset.key = f.key;
    if (f.multi) sel.multiple = true;
    else { const none = document.createElement('option'); none.value = ''; none.textContent = '(not in file)'; sel.appendChild(none); }
    parsed.headers.forEach(h => {
      const o = document.createElement('option');
      o.value = h; o.textContent = h;
      if (f.multi ? (mapping[f.key] || []).includes(h) : mapping[f.key] === h) o.selected = true;
      sel.appendChild(o);
    });
    const tdSample = document.createElement('td');
    tdSample.className = 'sample';
    const updateSample = () => {
      const m = readMapping();
      const v = MA_Fields.toVehicle(first, m);
      tdSample.textContent = f.key === 'photos' ? (v.photos.length + ' photo link(s)') : (v[f.key] === null ? '' : String(v[f.key]));
      tdSample.title = tdSample.textContent;
    };
    sel.addEventListener('change', () => tbody.querySelectorAll('select').forEach(s => s._update && s._update()));
    sel._update = updateSample;
    tdSel.appendChild(sel);
    tr.append(tdLabel, tdSel, tdSample);
    tbody.appendChild(tr);
  });
  tbody.querySelectorAll('select').forEach(s => s._update());
  $('rowCount').textContent = '(' + parsed.records.length + ' rows)';
  $('mapping').classList.remove('hidden');
}

function readMapping() {
  const m = {};
  $('mapTable').querySelectorAll('select').forEach(sel => {
    m[sel.dataset.key] = sel.multiple ? Array.from(sel.selectedOptions).map(o => o.value) : sel.value;
  });
  return m;
}

$('cancelImport').addEventListener('click', () => { resetImport(); msg($('importMsg'), ''); });

$('runImport').addEventListener('click', async () => {
  if (!pendingImport) return;
  const mapping = readMapping();
  if (!mapping.vin) { msg($('importMsg'), 'Pick the VIN column first. Vehicles are matched by VIN.', 'err'); return; }
  const store = await S.getStore(currentStoreId);
  const { vehicles, skipped, duplicates } = MA_Fields.toVehicles(pendingImport.records, mapping);
  if (!vehicles.length) { msg($('importMsg'), 'No rows had a VIN, so nothing was imported. Check the VIN column.', 'err'); return; }
  const existing = await S.getVehicles(store.id);
  const { vehicles: merged, summary } = MA_Inventory.reconcile(existing, vehicles, new Date().toISOString());
  // A file with far fewer vehicles than before is usually the wrong file or a partial export.
  const postedBefore = Object.values(existing).filter(v => v.status === 'posted').length;
  if (postedBefore >= 5 && summary.needsRemoval > postedBefore / 2) {
    const ok = confirm(summary.needsRemoval + ' of ' + postedBefore + ' posted vehicles are missing from this file and would be flagged Needs removal.\n\nIs this the full, current inventory file for ' + store.name + '?');
    if (!ok) { msg($('importMsg'), 'Import cancelled. Nothing changed.', 'warn'); return; }
  }
  await S.saveVehicles(store.id, merged);
  await S.saveStore(Object.assign({}, store, { mapping, lastImportAt: new Date().toISOString() }));
  const parts = [
    summary.total + ' vehicles in file',
    summary.added + ' new',
    summary.updated + ' updated',
    summary.needsRemoval + ' flagged Needs removal',
    summary.priceChanged + ' price changes on posted listings',
    summary.dropped + ' unposted vehicles no longer in stock taken off the queue'
  ];
  if (summary.returned) parts.push(summary.returned + ' back in stock');
  if (skipped) parts.push(skipped + ' rows skipped with no VIN');
  if (duplicates) parts.push(duplicates + ' repeated VINs merged');
  resetImport();
  msg($('importMsg'), 'Imported. ' + parts.join(', ') + '.', summary.needsRemoval ? 'warn' : 'ok');
  await showPhotoAccess(merged);
});

function photoOrigins(vehicles) {
  const set = new Set();
  Object.values(vehicles).forEach(v => (v.photos || []).forEach(u => {
    try { set.add(new URL(u).origin + '/*'); } catch (e) { /* bad link, skip */ }
  }));
  return Array.from(set);
}

async function showPhotoAccess(vehicles) {
  const origins = photoOrigins(vehicles);
  if (!origins.length) return;
  const has = await chrome.permissions.contains({ origins });
  if (has) return;
  $('photoHosts').textContent = origins.map(o => o.replace(/\/\*$/, '')).join(', ');
  $('photoAccess').classList.remove('hidden');
  $('allowPhotos').onclick = async () => {
    const granted = await chrome.permissions.request({ origins });
    if (granted) { $('photoAccess').classList.add('hidden'); msg($('importMsg'), 'Photo downloads allowed.'); }
  };
}

// ---------- Reports ----------
(function initDates() {
  const now = new Date();
  $('to').value = S.localDate(now);
  $('from').value = S.localDate(new Date(now.getFullYear(), now.getMonth(), 1));
})();

$('exportLog').addEventListener('click', async () => {
  const store = await S.getStore(currentStoreId);
  if (!store) return;
  const from = $('from').value, to = $('to').value;
  if (!from || !to || from > to) { msg($('exportMsg'), 'Pick a From date on or before the To date.', 'err'); return; }
  const rows = (await S.getLog(store.id))
    .filter(e => e.localDate >= from && e.localDate <= to)
    .sort((a, b) => a.postedAt.localeCompare(b.postedAt));
  const headers = ['Date Posted', 'Time Posted', 'Store', 'Stock', 'VIN', 'Year', 'Make', 'Model', 'Trim', 'Price', 'Listing Link', 'Posted By', 'Removed Date'];
  const data = rows.map(e => [
    e.localDate, new Date(e.postedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
    e.store, e.stock, e.vin, e.year, e.make, e.model, e.trim, e.price === null ? '' : e.price,
    e.listingUrl, e.postedBy, e.removedAt ? S.localDate(e.removedAt) : ''
  ]);
  download(safeName(store.name) + '-posted-' + from + '-to-' + to + '.csv', MA_CSV.stringify(headers, data));
  msg($('exportMsg'), rows.length + ' posted vehicles in this report.');
});

// ---------- Backup ----------
$('doBackup').addEventListener('click', async () => {
  const b = await S.backup();
  download('marketplace-assistant-backup-' + S.localDate() + '.json', JSON.stringify(b, null, 1), 'application/json');
  msg($('backupMsg'), 'Backup downloaded. Keep it somewhere safe, like Google Drive.');
});
$('restoreFile').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let obj;
  try { obj = JSON.parse(await file.text()); } catch (err) { msg($('backupMsg'), 'That file could not be read as a backup.', 'err'); return; }
  if (!confirm('Restoring replaces everything in this browser (stores, queues, logs) with the backup from ' + (obj.exportedAt ? new Date(obj.exportedAt).toLocaleString() : 'that file') + '. Continue?')) return;
  try {
    await S.restore(obj);
    await loadUser();
    await loadStores();
    msg($('backupMsg'), 'Backup restored.');
  } catch (err) { msg($('backupMsg'), err.message, 'err'); }
});

loadUser();
loadStores();
