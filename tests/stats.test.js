// Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/stats.js');

test('haversine: Bangkok → Kunming is about 1,250 km', () => {
  const km = S.haversineKm({ lat: 13.7563, lng: 100.5018 }, { lat: 25.0389, lng: 102.7183 });
  assert.ok(km > 1200 && km < 1300, `got ${km}`);
});

test('haversine: same point is 0', () => {
  assert.equal(S.haversineKm({ lat: 10, lng: 10 }, { lat: 10, lng: 10 }), 0);
});

test('buildLegs sorts by date when all stops are dated', () => {
  const trips = [
    { city: 'C', country: 'X', lat: 0, lng: 20, date: '2024-03-01' },
    { city: 'A', country: 'X', lat: 0, lng: 0, date: '2024-01-01' },
    { city: 'B', country: 'Y', lat: 0, lng: 10, date: '2024-02-01' },
  ];
  assert.deepEqual(S.buildLegs(trips).map((l) => `${l.from.city}${l.to.city}`), ['AB', 'BC']);
});

test('buildLegs keeps listed order when any stop is undated, and takes mode from destination', () => {
  const trips = [
    { city: 'C', country: 'X', lat: 0, lng: 20, date: '', mode: '' },
    { city: 'A', country: 'X', lat: 0, lng: 0, date: '2024-01-01', mode: 'plane' },
    { city: 'B', country: 'Y', lat: 0, lng: 10, date: '', mode: 'hsr' },
  ];
  const legs = S.buildLegs(trips);
  assert.deepEqual(legs.map((l) => `${l.from.city}${l.to.city}:${l.mode}`), ['CA:plane', 'AB:hsr']);
});

test('computeStats counts unique places and per-mode totals', () => {
  const trips = [
    { city: 'Paris', country: 'France', lat: 48.85, lng: 2.35, date: '' },
    { city: 'Rome', country: 'Italy', lat: 41.9, lng: 12.5, date: '', mode: 'plane' },
    { city: 'paris', country: 'france', lat: 48.85, lng: 2.35, date: '', mode: 'train' },
  ];
  const s = S.computeStats(trips);
  assert.equal(s.stops, 3);
  assert.equal(s.legs, 2);
  assert.equal(s.countries, 2);
  assert.equal(s.cities, 2);
  assert.equal(s.byMode.plane.count, 1);
  assert.equal(s.byMode.train.count, 1);
  assert.ok(Math.abs(s.byMode.plane.km - s.byMode.train.km) < 1e-9);
});

test('computeStats on empty list', () => {
  const s = S.computeStats([]);
  assert.equal(s.totalKm, 0);
  assert.equal(s.longestLeg, null);
  assert.deepEqual(s.byMode, {});
});

test('uniquePlaces merges repeat visits', () => {
  const p = S.uniquePlaces([
    { city: 'Bangkok', country: 'Thailand', lat: 1, lng: 1 },
    { city: 'Tokyo', country: 'Japan', lat: 2, lng: 2 },
    { city: 'Bangkok', country: 'Thailand', lat: 1, lng: 1 },
  ]);
  assert.deepEqual(p.map((x) => [x.city, x.visits]), [['Bangkok', 2], ['Tokyo', 1]]);
});

test('yearsOf ignores undated stops', () => {
  assert.deepEqual(S.yearsOf([{ date: '' }, { date: '2025-01-01' }, { date: '2024-05-01' }]), ['2024', '2025']);
});

test('validateTrip: date and mode are optional but must be valid when given', () => {
  const ok = { city: 'A', country: 'B', lat: '10', lng: '20' };
  assert.equal(S.validateTrip(ok), null);
  assert.equal(S.validateTrip({ ...ok, date: '', mode: '' }), null);
  assert.equal(S.validateTrip({ ...ok, date: '2024-01-01', mode: 'hsr' }), null);
  assert.ok(S.validateTrip({ ...ok, date: '01/01/2024' }));
  assert.ok(S.validateTrip({ ...ok, mode: 'rocket' }));
  assert.ok(S.validateTrip({ ...ok, city: ' ' }));
  assert.ok(S.validateTrip({ ...ok, lat: 91 }));
  assert.ok(S.validateTrip({ ...ok, lat: '' }));
  assert.ok(S.validateTrip({ ...ok, lng: 'abc' }));
  assert.ok(S.validateTrip(null));
});

test('default route matches the 22 legs provided', () => {
  global.window = {};
  require('../js/sample-trips.js');
  const trips = global.window.SAMPLE_TRIPS;
  for (const t of trips) assert.equal(S.validateTrip(t), null, t.city);
  const legs = S.buildLegs(trips);
  assert.equal(legs.length, 22);
  assert.equal(`${legs[0].from.city}->${legs[0].to.city}:${legs[0].mode}`, 'Bangkok->Kunming:plane');
  assert.equal(`${legs[11].from.city}->${legs[11].to.city}:${legs[11].mode}`, 'Bangkok->Chiang Mai:van');
  assert.equal(`${legs[21].from.city}->${legs[21].to.city}:${legs[21].mode}`, 'Qingdao->Bangkok:plane');
  const s = S.computeStats(trips);
  assert.equal(s.byMode.plane.count, 10);
  assert.equal(s.byMode.hsr.count, 10);
  assert.equal(s.byMode.van.count, 2);
  assert.equal(s.countries, 2);
  assert.equal(s.cities, 12);
});
