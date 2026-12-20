const S = MA_Store;
const $ = id => document.getElementById(id);
const STATUS = MA_Inventory.STATUS;
const TABS = [['all', 'All'], ['not_posted', 'Not posted'], ['filled', 'Filled'], ['posted', 'Posted'], ['needs_removal', 'Needs removal']];
const ORDER = { needs_removal: 0, filled: 1, not_posted: 2, posted: 3 };

const state = { storeId: null, store: null, vehicles: {}, tab: 'all', q: '', selected: null, activeTab: null, onFbPage: false, today: 0 };

function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v);
  });
  kids.flat().forEach(k => e.append(k instanceof Node ? k : document.createTextNode(String(k))));
  return e;
}
function msg(text, kind) {
  $('dMsg').innerHTML = '';
  if (text) $('dMsg').append(el('div', { class: 'msg ' + (kind || 'ok') }, text));
}
const title = v => [v.year, v.make, v.model, v.trim].filter(Boolean).join(' ') || v.vin;
const openSettings = () => chrome.runtime.openOptionsPage();
$('openSettings').onclick = openSettings;
$('openSettings1').onclick = openSettings;

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  state.activeTab = tab || null;
  state.onFbPage = !!(tab && tab.url && MA_FB.pageMatch.test(tab.url));
  const stores = await S.getStores();
  const ids = Object.keys(stores).sort((a, b) => stores[a].name.localeCompare(stores[b].name));
  if (!ids.length) { $('empty').classList.remove('hidden'); return; }
  $('app').classList.remove('hidden');
  const settings = await S.getSettings();
  state.storeId = stores[settings.selectedStoreId] ? settings.selectedStoreId : ids[0];
  const pick = $('storePick');
  ids.forEach(id => pick.append(el('option', { value: id }, stores[id].name)));
  pick.value = state.storeId;
  pick.onchange = async () => { await S.saveSettings({ selectedStoreId: pick.value }); state.selected = null; await loadStore(pick.value); };
  $('search').oninput = e => { state.q = e.target.value.trim().toLowerCase(); renderList(); };
  $('dClose').onclick = () => { state.selected = null; render(); };
  await loadStore(state.storeId);
}

async function loadStore(id) {
  state.storeId = id;
  state.store = await S.getStore(id);
  state.vehicles = await S.getVehicles(id);
  state.today = await S.postedToday(id);
  render();
}

function render() {
  const limit = state.store.dailyLimit;
  const tc = $('todayCount');
  tc.textContent = 'Posted today: ' + state.today + ' of ' + limit;
  tc.className = state.today >= limit ? 'full' : '';
  const ps = $('pageState');
  ps.textContent = state.onFbPage ? 'On the create listing page' : 'Not on the create listing page';
  ps.className = 'small ' + (state.onFbPage ? 'on' : 'off');
  renderTabs();
  renderList();
  renderDetail();
}

function renderTabs() {
  const all = Object.values(state.vehicles);
  const nav = $('tabs');
  nav.innerHTML = '';
  TABS.forEach(([key, label]) => {
    const n = key === 'all' ? all.length : all.filter(v => v.status === key).length;
    nav.append(el('button', { class: state.tab === key ? 'active' : '', onclick: () => { state.tab = key; renderTabs(); renderList(); } }, label + ' ' + n));
  });
}

function renderList() {
  const list = $('list');
  list.innerHTML = '';
  let items = Object.values(state.vehicles);
  if (state.tab !== 'all') items = items.filter(v => v.status === state.tab);
  if (state.q) {
    items = items.filter(v => [v.year, v.make, v.model, v.trim, v.stock, v.vin].join(' ').toLowerCase().includes(state.q));
  }
  items.sort((a, b) =>
    (ORDER[a.status] - ORDER[b.status]) ||
    (MA_Inventory.hasPriceChange(b) - MA_Inventory.hasPriceChange(a)) ||
    String(b.addedAt || '').localeCompare(String(a.addedAt || '')) ||
    title(a).localeCompare(title(b)));
  if (!items.length) {
    list.append(el('li', { class: 'none' }, Object.keys(state.vehicles).length ? 'Nothing here.' : 'No inventory yet. Import a CSV in Settings.'));
    return;
  }
  items.forEach(v => {
    const badges = el('div', { class: 'b' }, el('span', { class: 'badge ' + v.status }, STATUS[v.status]));
    if (MA_Inventory.hasPriceChange(v)) badges.append(el('span', { class: 'badge price' }, 'Price changed'));
    list.append(el('li', { class: state.selected === v.vin ? 'sel' : '', onclick: () => { state.selected = v.vin; render(); } },
      el('div', {},
        el('div', { class: 't' }, title(v)),
        el('div', { class: 's' }, [v.stock ? 'Stock ' + v.stock : '', MA_Fields.fmtMoney(v.price), v.mileage !== null ? MA_Fields.fmtMiles(v.mileage) + ' mi' : '', (v.photos || []).length + ' photos'].filter(Boolean).join(' · '))),
      badges));
  });
}

function renderDetail() {
  const v = state.vehicles[state.selected];
  $('detail').classList.toggle('hidden', !v);
  if (!v) return;
  msg('');
  $('dTitle').textContent = title(v);
  $('dSub').textContent = [v.condition, v.stock ? 'Stock ' + v.stock : '', 'VIN ' + v.vin].filter(Boolean).join(' · ');
  $('dDesc').textContent = MA_Template.render(state.store.template, v, state.store);

  const flags = $('dFlags');
  flags.innerHTML = '';
  if (MA_Inventory.hasPriceChange(v)) {
    flags.append(el('div', { class: 'msg warn' },
      'Price changed from ' + MA_Fields.fmtMoney(v.postedPrice) + ' to ' + MA_Fields.fmtMoney(v.price) + '. Edit the price on Facebook, then click "Price updated".'));
  }
  if (v.status === 'needs_removal') {
    flags.append(el('div', { class: 'msg err' }, v.removalFrom === 'filled'
      ? 'No longer in inventory. This vehicle was filled but never marked posted. Check your Marketplace listings and remove it if it was published.'
      : 'No longer in inventory. Open the listing and mark it sold or delete it.'));
  }

  const a = $('dActions');
  a.innerHTML = '';
  if (v.status === 'not_posted' || v.status === 'filled') {
    const full = state.today >= state.store.dailyLimit;
    const fillBtn = el('button', { onclick: () => doFill(v) }, v.status === 'filled' ? 'Fill again' : 'Fill the form');
    if (!state.onFbPage || full) fillBtn.disabled = true;
    a.append(fillBtn);
    if (full) a.append(el('div', { class: 'small muted' }, 'Daily limit reached. Fill opens again tomorrow.'));
    else if (!state.onFbPage) a.append(el('div', { class: 'small muted' }, 'Open Marketplace, start a new vehicle listing, then open this popup again.'));
    a.append(postedForm(v));
  }
  if (v.status === 'posted' || v.status === 'needs_removal') {
    if (v.listingUrl) a.append(el('div', { class: 'small' }, 'Listing: ', el('a', { href: v.listingUrl, target: '_blank', rel: 'noopener' }, v.listingUrl)));
    if (v.postedAt) a.append(el('div', { class: 'small muted' }, 'Posted ' + new Date(v.postedAt).toLocaleString() + (v.postedBy ? ' by ' + v.postedBy : '')));
    const row = el('div', { class: 'row' });
    if (MA_Inventory.hasPriceChange(v)) {
      row.append(el('button', { onclick: async () => { await S.acknowledgePrice(state.storeId, v.vin); await loadStore(state.storeId); } }, 'Price updated'));
    }
    if (v.status === 'needs_removal') {
      row.append(el('button', { onclick: async () => {
        if (!confirm('Confirm ' + title(v) + ' is marked sold or deleted on Facebook. It leaves the queue; the report keeps it.')) return;
        await S.markRemoved(state.storeId, v.vin);
        state.selected = null;
        await loadStore(state.storeId);
      } }, 'Removed from Facebook'));
    } else {
      row.append(el('button', { class: 'secondary', onclick: async () => {
        if (!confirm('Move ' + title(v) + ' back to Not posted and take it out of the posting log? Use this only if it was marked Posted by mistake.')) return;
        await S.undoPosted(state.storeId, v.vin);
        await loadStore(state.storeId);
      } }, 'Undo posted'));
    }
    a.append(row);
  }
}

function postedForm(v) {
  const input = el('input', { type: 'url', placeholder: 'Paste the listing link after you publish', 'aria-label': 'Listing link' });
  const btn = el('button', { class: 'secondary', onclick: async () => {
    const url = input.value.trim();
    if (!/^https:\/\/([a-z]+\.)?facebook\.com\/\S+/i.test(url)) { msg('Paste the full Facebook listing link, starting with https://www.facebook.com/', 'err'); return; }
    await S.markPosted(state.storeId, v.vin, url);
    await loadStore(state.storeId);
    msg('Marked Posted.');
  } }, 'Mark posted');
  return el('div', { class: 'row' }, input, btn);
}

function photoOrigins(v) {
  const set = new Set();
  (v.photos || []).slice(0, state.store.maxPhotos).forEach(u => { try { set.add(new URL(u).origin + '/*'); } catch (e) { /* skip */ } });
  return Array.from(set);
}

function doFill(v) {
  // Asking for photo access must happen right on the click, before anything else.
  const origins = photoOrigins(v);
  const ask = origins.length ? chrome.permissions.request({ origins }) : Promise.resolve(true);
  msg('Filling. Downloading ' + Math.min((v.photos || []).length, state.store.maxPhotos) + ' photos first…', 'warn');
  ask.catch(() => false).then(granted => {
    if (!granted && origins.length) msg('Photo access was not allowed. Filling without photos…', 'warn');
    return chrome.runtime.sendMessage({ type: 'fill', storeId: state.storeId, vin: v.vin, tabId: state.activeTab.id });
  }).then(async report => {
    if (!report || !report.ok) { msg((report && report.error) || 'Fill did not finish.', 'err'); return; }
    await loadStore(state.storeId);
    const manual = report.manual.length ? ' Do by hand: ' + report.manual.map(m => m.field).join(', ') + '.' : '';
    msg('Filled ' + report.filled.length + ' fields and ' + report.photos.attached + ' photos.' + manual + ' Review everything, then click Next and Publish yourself.', manual ? 'warn' : 'ok');
  }).catch(err => msg(err.message, 'err'));
}

init();
