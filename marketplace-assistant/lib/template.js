// Builds a listing description from the store's template.
(function (root) {
  const F = root.MA_Fields || (typeof require !== 'undefined' ? require('./fields.js') : null);

  const STARTER_TEMPLATE = [
    '{year} {make} {model} {trim}',
    '',
    'Price: {price}',
    'Mileage: {mileage} miles',
    'Exterior: {ext_color}',
    'Interior: {int_color}',
    'Transmission: {transmission}',
    'Fuel: {fuel}',
    'Stock: {stock}',
    'VIN: {vin}',
    '',
    '{description}',
    '',
    'Send us a message to check availability or set up a test drive at {store}.',
    '',
    '{disclaimer}'
  ].join('\n');

  const STARTER_DISCLAIMER = 'Price excludes tax, title, license and dealer fees. Vehicle subject to prior sale. Please confirm all details with the dealership before purchase.';

  const PLACEHOLDERS = ['year', 'make', 'model', 'trim', 'mileage', 'price', 'stock', 'vin', 'body', 'ext_color', 'int_color', 'transmission', 'fuel', 'condition', 'description', 'store', 'disclaimer'];

  function values(vehicle, store) {
    return {
      year: vehicle.year || '',
      make: vehicle.make || '',
      model: vehicle.model || '',
      trim: vehicle.trim || '',
      mileage: F.fmtMiles(vehicle.mileage),
      price: F.fmtMoney(vehicle.price),
      stock: vehicle.stock || '',
      vin: vehicle.vin || '',
      body: vehicle.bodyStyle || '',
      ext_color: vehicle.extColor || '',
      int_color: vehicle.intColor || '',
      transmission: vehicle.transmission || '',
      fuel: vehicle.fuel || '',
      condition: vehicle.condition || '',
      description: vehicle.description || '',
      store: (store && store.name) || '',
      disclaimer: (store && store.disclaimer) || ''
    };
  }

  // A line whose placeholders all came out empty is dropped, so "Interior: " never shows up blank.
  // Unknown placeholders such as {colour} are left as typed so a typo is easy to spot in review.
  function render(template, vehicle, store) {
    const vals = values(vehicle, store);
    const lines = String(template || '').split('\n').map(line => {
      const found = line.match(/\{([a-z_]+)\}/gi) || [];
      const known = found.filter(t => t.slice(1, -1).toLowerCase() in vals);
      const out = line.replace(/\{([a-z_]+)\}/gi, (m, k) => {
        k = k.toLowerCase();
        return k in vals ? String(vals[k]) : m;
      });
      if (known.length && known.length === found.length && known.every(t => String(vals[t.slice(1, -1).toLowerCase()]).trim() === '')) return null;
      return out.replace(/[ \t]+$/, '').replace(/ {2,}/g, ' ');
    }).filter(l => l !== null);
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  const api = { render, STARTER_TEMPLATE, STARTER_DISCLAIMER, PLACEHOLDERS };
  root.MA_Template = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
