// Everything the extension saves lives in chrome.storage.local, in this browser only.
// Keys:
//   settings              { userName, selectedStoreId }
//   stores                { storeId: store }
//   vehicles_<storeId>    { VIN: vehicle }
//   log_<storeId>         [ posted log entries ]
(function (root) {
  const local = () => chrome.storage.local;

  async function get(key, fallback) {
    const r = await local().get(key);
    return r[key] === undefined ? fallback : r[key];
  }
  async function set(key, value) { await local().set({ [key]: value }); }

  function localDate(d) {
    d = d ? new Date(d) : new Date();
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function newStore(fields) {
    const T = root.MA_Template;
    return Object.assign({
      id: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())),
      name: '',
      dailyLimit: 10,
      maxPhotos: 20,
      conditionNew: 'Excellent',
      conditionUsed: 'Good',
      template: T ? T.STARTER_TEMPLATE : '',
      disclaimer: T ? T.STARTER_DISCLAIMER : '',
      mapping: null,
      createdAt: new Date().toISOString()
    }, fields || {});
  }

  const S = {
    localDate,
    newStore,

    async getSettings() { return Object.assign({ userName: '', selectedStoreId: null }, await get('settings', {})); },
    async saveSettings(patch) {
      const s = await S.getSettings();
      await set('settings', Object.assign(s, patch));
      return s;
    },

    async getStores() { return await get('stores', {}); },
    async getStore(id) { return (await S.getStores())[id] || null; },
    async saveStore(store) {
      const name = String(store.name || '').trim();
      if (!name) throw new Error('Store name is required.');
      const limit = parseInt(store.dailyLimit, 10);
      if (!(limit >= 1 && limit <= 500)) throw new Error('Daily limit must be a number from 1 to 500.');
      const maxPhotos = parseInt(store.maxPhotos, 10);
      if (!(maxPhotos >= 1 && maxPhotos <= 50)) throw new Error('Max photos must be a number from 1 to 50.');
      const stores = await S.getStores();
      stores[store.id] = Object.assign({}, store, { name, dailyLimit: limit, maxPhotos });
      await set('stores', stores);
      return stores[store.id];
    },
    async deleteStore(id) {
      const stores = await S.getStores();
      delete stores[id];
      await set('stores', stores);
      await local().remove(['vehicles_' + id, 'log_' + id]);
      const st = await S.getSettings();
      if (st.selectedStoreId === id) await S.saveSettings({ selectedStoreId: null });
    },

    async getVehicles(storeId) { return await get('vehicles_' + storeId, {}); },
    async saveVehicles(storeId, vehicles) { await set('vehicles_' + storeId, vehicles); },
    async updateVehicle(storeId, vin, patch) {
      const all = await S.getVehicles(storeId);
      if (!all[vin]) throw new Error('Vehicle not found: ' + vin);
      all[vin] = Object.assign({}, all[vin], patch);
      await S.saveVehicles(storeId, all);
      return all[vin];
    },

    async getLog(storeId) { return await get('log_' + storeId, []); },
    async saveLog(storeId, log) { await set('log_' + storeId, log); },

    async postedToday(storeId) {
      const today = localDate();
      return (await S.getLog(storeId)).filter(e => e.localDate === today).length;
    },

    async markFilled(storeId, vin) {
      const v = (await S.getVehicles(storeId))[vin];
      if (v && v.status === 'not_posted') return S.updateVehicle(storeId, vin, { status: 'filled', filledAt: new Date().toISOString() });
      return v;
    },

    async markPosted(storeId, vin, listingUrl) {
      const store = await S.getStore(storeId);
      const settings = await S.getSettings();
      const all = await S.getVehicles(storeId);
      const v = all[vin];
      if (!v) throw new Error('Vehicle not found.');
      const now = new Date().toISOString();
      all[vin] = Object.assign({}, v, { status: 'posted', listingUrl, postedAt: now, postedPrice: v.price, postedBy: settings.userName || '' });
      const log = await S.getLog(storeId);
      log.push({
        id: vin + '_' + now,
        postedAt: now,
        localDate: localDate(now),
        store: store ? store.name : '',
        stock: v.stock, vin, year: v.year, make: v.make, model: v.model, trim: v.trim,
        price: v.price, listingUrl, postedBy: settings.userName || '', removedAt: ''
      });
      await S.saveVehicles(storeId, all);
      await S.saveLog(storeId, log);
      return all[vin];
    },

    // For a mistake: puts the vehicle back in the queue and takes its entry out of the log.
    async undoPosted(storeId, vin) {
      const all = await S.getVehicles(storeId);
      const v = all[vin];
      if (!v) return;
      const log = (await S.getLog(storeId)).filter(e => e.id !== vin + '_' + v.postedAt);
      all[vin] = Object.assign({}, v, { status: 'not_posted', listingUrl: '', postedAt: '', postedPrice: null, postedBy: '' });
      await S.saveVehicles(storeId, all);
      await S.saveLog(storeId, log);
    },

    async acknowledgePrice(storeId, vin) {
      const v = (await S.getVehicles(storeId))[vin];
      if (v) await S.updateVehicle(storeId, vin, { postedPrice: v.price });
    },

    // A person confirmed the listing is marked sold or deleted on Facebook.
    async markRemoved(storeId, vin) {
      const all = await S.getVehicles(storeId);
      const v = all[vin];
      if (!v) return;
      delete all[vin];
      const log = await S.getLog(storeId);
      const entry = log.find(e => e.id === vin + '_' + v.postedAt);
      if (entry) entry.removedAt = new Date().toISOString();
      await S.saveVehicles(storeId, all);
      await S.saveLog(storeId, log);
    },

    async backup() {
      const data = await local().get(null);
      return { app: 'andbeyond-marketplace-assistant', version: 1, exportedAt: new Date().toISOString(), data };
    },
    async restore(obj) {
      if (!obj || obj.app !== 'andbeyond-marketplace-assistant' || typeof obj.data !== 'object') {
        throw new Error('That file is not a Marketplace Assistant backup.');
      }
      await local().clear();
      await local().set(obj.data);
    }
  };

  root.MA_Store = S;
})(typeof globalThis !== 'undefined' ? globalThis : this);
