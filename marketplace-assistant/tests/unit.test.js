// Logic tests. Run from the marketplace-assistant folder: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const CSV = require('../lib/csv.js');
const F = require('../lib/fields.js');
const T = require('../lib/template.js');
const I = require('../lib/inventory.js');

const sample = fs.readFileSync(path.join(__dirname, '../sample/sample-inventory.csv'), 'utf8');
const update = fs.readFileSync(path.join(__dirname, '../sample/sample-inventory-update.csv'), 'utf8');

test('csv parses quotes, commas, line breaks and BOM', () => {
  const p = CSV.parse('\uFEFFa,b,c\r\n1,"x, y","he said ""hi"""\n2,"multi\nline",\n\n');
  assert.deepStrictEqual(p.headers, ['a', 'b', 'c']);
  assert.strictEqual(p.records.length, 2);
  assert.strictEqual(p.records[0].b, 'x, y');
  assert.strictEqual(p.records[0].c, 'he said "hi"');
  assert.strictEqual(p.records[1].b, 'multi\nline');
});

test('csv writer round-trips and blocks formulas', () => {
  const out = CSV.stringify(['a', 'b'], [['=SUM(1)', 'x,"y"']]);
  const back = CSV.parse(out);
  assert.strictEqual(back.records[0].a, "'=SUM(1)");
  assert.strictEqual(back.records[0].b, 'x,"y"');
});

test('mapping guesses sample headers', () => {
  const p = CSV.parse(sample);
  const m = F.guessMapping(p.headers);
  assert.strictEqual(m.vin, 'VIN');
  assert.strictEqual(m.stock, 'Stock #');
  assert.strictEqual(m.trim, 'Series');
  assert.strictEqual(m.mileage, 'Odometer');
  assert.strictEqual(m.extColor, 'Colour');
  assert.strictEqual(m.intColor, 'Interior Color');
  assert.strictEqual(m.condition, 'New/Used');
  assert.strictEqual(m.description, 'Comments');
  assert.deepStrictEqual(m.photos, ['Photo URLs']);
});

test('rows become clean vehicles', () => {
  const p = CSV.parse(sample);
  const { vehicles, skipped } = F.toVehicles(p.records, F.guessMapping(p.headers));
  assert.strictEqual(vehicles.length, 5);
  assert.strictEqual(skipped, 0);
  const camry = vehicles[0];
  assert.strictEqual(camry.price, 23995);
  assert.strictEqual(camry.mileage, 34250);
  assert.strictEqual(camry.year, 2021);
  assert.strictEqual(camry.photos.length, 4);
  assert.strictEqual(vehicles[2].condition, 'New');
});

test('photos split across separators and columns', () => {
  assert.deepStrictEqual(F.splitPhotos(['https://a/1.jpg, https://a/2.jpg|https://a/3.jpg', 'https://a/1.jpg', 'not a url']),
    ['https://a/1.jpg', 'https://a/2.jpg', 'https://a/3.jpg']);
});

test('template fills placeholders and drops empty lines', () => {
  const v = { year: 2020, make: 'Nissan', model: 'Rogue', trim: '', mileage: 47120, price: 19750, stock: 'N5005', vin: 'X', intColor: '', description: '' };
  const out = T.render('{year} {make} {model} {trim}\nPrice: {price}\nInterior: {int_color}\nMiles: {mileage}\n\n{description}\n\n{disclaimer}\nTypo: {colour}', v, { name: 'Store', disclaimer: 'Plus fees.' });
  assert.strictEqual(out, '2020 Nissan Rogue\nPrice: $19,750\nMiles: 47,120\n\nPlus fees.\nTypo: {colour}');
});

test('reconcile: new import, then update with sold and price change', () => {
  const p1 = CSV.parse(sample);
  const map = F.guessMapping(p1.headers);
  const first = I.reconcile({}, F.toVehicles(p1.records, map).vehicles, '2026-12-01T10:00:00Z');
  assert.strictEqual(first.summary.added, 5);
  const v = first.vehicles;
  // Camry and Malibu posted, Rogue filled, others not posted
  Object.assign(v.TESTVIN0000000001, { status: 'posted', postedPrice: 23995, listingUrl: 'https://www.facebook.com/marketplace/item/1' });
  Object.assign(v.TESTVIN0000000004, { status: 'posted', postedPrice: 12900, listingUrl: 'https://www.facebook.com/marketplace/item/4' });
  const p2 = CSV.parse(update);
  const second = I.reconcile(v, F.toVehicles(p2.records, map).vehicles, '2026-12-02T10:00:00Z');
  const s = second.summary;
  assert.strictEqual(s.added, 1);
  assert.strictEqual(s.needsRemoval, 1);
  assert.strictEqual(s.priceChanged, 1);
  assert.strictEqual(second.vehicles.TESTVIN0000000004.status, 'needs_removal');
  assert.strictEqual(second.vehicles.TESTVIN0000000004.listingUrl, 'https://www.facebook.com/marketplace/item/4');
  assert.ok(I.hasPriceChange(second.vehicles.TESTVIN0000000001));
  assert.strictEqual(second.vehicles.TESTVIN0000000006.status, 'not_posted');
  // Malibu comes back in stock: back to posted
  const third = I.reconcile(second.vehicles, F.toVehicles(p1.records, map).vehicles, '2026-12-03T10:00:00Z');
  assert.strictEqual(third.vehicles.TESTVIN0000000004.status, 'posted');
  assert.strictEqual(third.summary.returned, 1);
  // Jeep was never posted and is gone again: dropped from queue
  assert.strictEqual(third.vehicles.TESTVIN0000000006, undefined);
  assert.strictEqual(third.summary.dropped, 1);
});

test('filled vehicle that disappears is flagged, not dropped', () => {
  const r = I.reconcile({ A: { vin: 'A', status: 'filled' } }, [], 'now');
  assert.strictEqual(r.vehicles.A.status, 'needs_removal');
  assert.strictEqual(r.vehicles.A.removalFrom, 'filled');
});
