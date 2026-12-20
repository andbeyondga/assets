// Compares a new inventory import with what the store already has.
// Vehicles are matched by VIN.
(function (root) {
  const F = root.MA_Fields || (typeof require !== 'undefined' ? require('./fields.js') : null);

  const STATUS = {
    not_posted: 'Not posted',
    filled: 'Filled',
    posted: 'Posted',
    needs_removal: 'Needs removal'
  };

  function hasPriceChange(v) {
    return (v.status === 'posted' || v.status === 'needs_removal') &&
      v.postedPrice !== null && v.postedPrice !== undefined &&
      v.price !== null && v.price !== undefined &&
      Math.round(v.postedPrice) !== Math.round(v.price);
  }

  // existing: { VIN: vehicle }. incoming: array of vehicles from fields.toVehicles.
  function reconcile(existing, incoming, nowISO) {
    const result = {};
    const seen = new Set();
    const summary = { added: 0, updated: 0, priceChanged: 0, needsRemoval: 0, returned: 0, dropped: 0, total: incoming.length };

    incoming.forEach(inc => {
      seen.add(inc.vin);
      const ex = existing[inc.vin];
      if (!ex) {
        result[inc.vin] = Object.assign({}, inc, { status: 'not_posted', addedAt: nowISO, lastSeenAt: nowISO });
        summary.added++;
        return;
      }
      const merged = Object.assign({}, ex);
      F.DATA_KEYS.forEach(k => { merged[k] = inc[k]; });
      merged.lastSeenAt = nowISO;
      if (ex.status === 'needs_removal') {
        merged.status = ex.removalFrom || 'posted';
        delete merged.removalFrom;
        delete merged.missingSince;
        summary.returned++;
      }
      if (hasPriceChange(merged) && !hasPriceChange(ex)) summary.priceChanged++;
      result[inc.vin] = merged;
      summary.updated++;
    });

    Object.keys(existing).forEach(vin => {
      if (seen.has(vin)) return;
      const ex = existing[vin];
      if (ex.status === 'posted' || ex.status === 'filled') {
        result[vin] = Object.assign({}, ex, { status: 'needs_removal', removalFrom: ex.status, missingSince: nowISO });
        summary.needsRemoval++;
      } else if (ex.status === 'needs_removal') {
        result[vin] = ex;
      } else {
        summary.dropped++;
      }
    });

    return { vehicles: result, summary };
  }

  const api = { STATUS, reconcile, hasPriceChange };
  root.MA_Inventory = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
