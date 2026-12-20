// The vehicle fields we track, how to guess which CSV column holds each one,
// and how to turn one CSV row into a clean vehicle record.
(function (root) {
  const FIELDS = [
    { key: 'stock', label: 'Stock number', guess: ['stock', 'stock #', 'stock number', 'stock no', 'stocknum'] },
    { key: 'vin', label: 'VIN', required: true, guess: ['vin', 'vin number', 'vin #'] },
    { key: 'year', label: 'Year', guess: ['year', 'model year', 'yr'] },
    { key: 'make', label: 'Make', guess: ['make', 'manufacturer'] },
    { key: 'model', label: 'Model', guess: ['model', 'model name'] },
    { key: 'trim', label: 'Trim', guess: ['trim', 'series', 'trim level', 'style'] },
    { key: 'mileage', label: 'Mileage', guess: ['mileage', 'miles', 'odometer', 'odometer reading'] },
    { key: 'price', label: 'Price', guess: ['price', 'internet price', 'sale price', 'selling price', 'list price', 'asking price', 'retail price'] },
    { key: 'bodyStyle', label: 'Body style', guess: ['body style', 'body', 'body type', 'bodystyle'] },
    { key: 'extColor', label: 'Exterior color', guess: ['exterior color', 'ext color', 'exterior colour', 'color', 'colour', 'ext. color'] },
    { key: 'intColor', label: 'Interior color', guess: ['interior color', 'int color', 'interior colour', 'int. color'] },
    { key: 'transmission', label: 'Transmission', guess: ['transmission', 'trans', 'transmission type'] },
    { key: 'fuel', label: 'Fuel type', guess: ['fuel type', 'fuel', 'engine fuel type'] },
    { key: 'condition', label: 'Condition (new or used)', guess: ['condition', 'new/used', 'new used', 'type', 'stock type', 'vehicle condition', 'inventory type'] },
    { key: 'description', label: 'Description', guess: ['description', 'comments', 'dealer comments', 'vehicle description', 'notes'] },
    { key: 'photos', label: 'Photo URLs', multi: true, guess: ['photos', 'photo urls', 'photo url', 'image urls', 'image url', 'images', 'imageurls', 'photourls', 'image list', 'photo list'] }
  ];

  const DATA_KEYS = FIELDS.map(f => f.key);

  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

  // Returns { fieldKey: header } for single fields, { photos: [headers] } for photos.
  function guessMapping(headers) {
    const map = {};
    const used = new Set();
    FIELDS.forEach(f => {
      if (f.multi) return;
      for (const g of f.guess) {
        const h = headers.find(x => !used.has(x) && norm(x) === norm(g));
        if (h) { map[f.key] = h; used.add(h); break; }
      }
    });
    const photoField = FIELDS.find(f => f.key === 'photos');
    let photos = headers.filter(h => photoField.guess.some(g => norm(g) === norm(h)));
    if (!photos.length) photos = headers.filter(h => /photo|image|picture/i.test(h) && !used.has(h));
    map.photos = photos;
    return map;
  }

  function toNumber(v) {
    const s = String(v || '').replace(/[^0-9.]/g, '');
    if (!s) return null;
    const n = parseFloat(s);
    return isNaN(n) ? null : n;
  }

  function normCondition(v) {
    const s = String(v || '').toLowerCase().trim();
    if (!s) return '';
    if (/^n(ew)?$/.test(s) || /\bnew\b/.test(s)) return 'New';
    if (/^u(sed)?$/.test(s) || /used|pre-?owned|cpo|certified/.test(s)) return 'Used';
    return v.trim();
  }

  function splitPhotos(values) {
    const out = [];
    values.forEach(v => {
      String(v || '').split(/[\s,|;]+/).forEach(u => {
        u = u.trim();
        if (/^https?:\/\//i.test(u) && !out.includes(u)) out.push(u);
      });
    });
    return out;
  }

  // record: one CSV row as { header: value }. mapping: from guessMapping or the saved one.
  function toVehicle(record, mapping) {
    const get = key => (mapping[key] ? String(record[mapping[key]] || '').trim() : '');
    const year = toNumber(get('year'));
    const mileage = toNumber(get('mileage'));
    return {
      stock: get('stock'),
      vin: get('vin').toUpperCase().replace(/\s/g, ''),
      year: year ? Math.round(year) : null,
      make: get('make'),
      model: get('model'),
      trim: get('trim'),
      mileage: mileage !== null ? Math.round(mileage) : null,
      price: toNumber(get('price')),
      bodyStyle: get('bodyStyle'),
      extColor: get('extColor'),
      intColor: get('intColor'),
      transmission: get('transmission'),
      fuel: get('fuel'),
      condition: normCondition(get('condition')),
      description: get('description'),
      photos: splitPhotos((mapping.photos || []).map(h => record[h]))
    };
  }

  // Turns all rows into vehicles. Rows without a VIN are skipped; a repeated VIN keeps the last row.
  function toVehicles(records, mapping) {
    const byVin = new Map();
    let skipped = 0;
    records.forEach(r => {
      const v = toVehicle(r, mapping);
      if (!v.vin) { skipped++; return; }
      byVin.set(v.vin, v);
    });
    return { vehicles: Array.from(byVin.values()), skipped, duplicates: records.length - skipped - byVin.size };
  }

  function fmtMoney(n) { return n === null || n === undefined ? '' : '$' + Math.round(n).toLocaleString('en-US'); }
  function fmtMiles(n) { return n === null || n === undefined ? '' : Math.round(n).toLocaleString('en-US'); }

  const api = { FIELDS, DATA_KEYS, guessMapping, toVehicle, toVehicles, fmtMoney, fmtMiles, splitPhotos };
  root.MA_Fields = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
