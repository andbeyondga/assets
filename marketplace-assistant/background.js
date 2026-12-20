// Runs the Fill step after a person clicks Fill in the popup:
// downloads the vehicle's photos, then fills the form in the tab they are on.
importScripts('lib/fields.js', 'lib/template.js', 'lib/inventory.js', 'lib/storage.js');

const S = self.MA_Store;

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function downloadPhoto(url, index) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, credentials: 'omit' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const type = (res.headers.get('content-type') || 'image/jpeg').split(';')[0];
    if (!type.startsWith('image/')) throw new Error('not an image');
    const ext = (type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
    return { name: 'photo-' + String(index + 1).padStart(2, '0') + '.' + ext, type, b64: toBase64(await res.arrayBuffer()) };
  } finally {
    clearTimeout(timer);
  }
}

function fbValues(v, store) {
  const isNew = v.condition === 'New';
  return {
    year: v.year ? String(v.year) : '',
    make: v.make, model: v.model, trim: v.trim,
    mileage: v.mileage === null || v.mileage === undefined ? '' : String(v.mileage),
    price: v.price === null || v.price === undefined ? '' : String(Math.round(v.price)),
    bodyStyle: v.bodyStyle, extColor: v.extColor, intColor: v.intColor,
    transmission: v.transmission, fuel: v.fuel,
    newOrUsed: v.condition,
    conditionRating: isNew ? store.conditionNew : store.conditionUsed,
    description: MA_Template.render(store.template, v, store)
  };
}

async function fill({ storeId, vin, tabId }) {
  const store = await S.getStore(storeId);
  const v = (await S.getVehicles(storeId))[vin];
  if (!store || !v) return { ok: false, error: 'Vehicle not found. Reopen the popup.' };
  if (await S.postedToday(storeId) >= store.dailyLimit) {
    return { ok: false, error: 'Daily limit reached for ' + store.name + ' (' + store.dailyLimit + '). Try again tomorrow.' };
  }

  const urls = (v.photos || []).slice(0, store.maxPhotos);
  const results = await Promise.allSettled(urls.map(downloadPhoto));
  const photos = results.filter(r => r.status === 'fulfilled').map(r => r.value);
  const photoFailures = results.length - photos.length;

  await chrome.scripting.executeScript({ target: { tabId }, files: ['content/fb-selectors.js', 'content/fill.js'] });
  const [inj] = await chrome.scripting.executeScript({
    target: { tabId },
    func: payload => globalThis.MA_fill(payload),
    args: [{ values: fbValues(v, store), photos, photoFailures, label: [v.year, v.make, v.model, v.trim].filter(Boolean).join(' ') + (v.stock ? ' (' + v.stock + ')' : '') }]
  });
  const report = inj && inj.result;
  if (report && report.ok) await S.markFilled(storeId, vin);
  return report || { ok: false, error: 'The page did not answer. Reload the Facebook page and try again.' };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'fill') {
    fill(msg).then(sendResponse, err => sendResponse({ ok: false, error: err.message }));
    return true;
  }
  return false;
});
