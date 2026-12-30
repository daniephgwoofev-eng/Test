// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const ROUTE = require('../js/route.js');
const TL = require('../js/timeline.js');
const CAM = require('../js/camera.js');
const { muxH264 } = require('../js/mp4-muxer.js');

test('route has the 22 requested legs in order, each starting where the previous ended', () => {
  assert.equal(ROUTE.legs.length, 22);
  const modes = ROUTE.legs.map((l) => l[2]);
  assert.equal(modes.filter((m) => m === 'plane').length, 10);
  assert.equal(modes.filter((m) => m === 'hsr').length, 10);
  assert.equal(modes.filter((m) => m === 'van').length, 2);
  assert.deepEqual(ROUTE.legs[11], ['bangkok', 'chiangmai', 'van']);
  assert.deepEqual(ROUTE.legs[21], ['qingdao', 'bangkok', 'plane']);
  for (let i = 1; i < ROUTE.legs.length; i++) assert.equal(ROUTE.legs[i][0], ROUTE.legs[i - 1][1]);
});

test('total duration is within the requested 35–45 s', () => {
  const tl = TL.buildTimeline(ROUTE);
  assert.ok(tl.total >= 35 && tl.total <= 45, `got ${tl.total}`);
});

test('cumulative stats: start at Bangkok, end with 2 countries / 12 cities, km counts up monotonically', () => {
  const tl = TL.buildTimeline(ROUTE);
  const start = TL.stateAt(tl, 0.5);
  assert.equal(start.phase, 'intro');
  assert.equal(start.cities, 1);
  assert.equal(start.countries, 1);
  assert.equal(start.cumKm, 0);
  const end = TL.stateAt(tl, tl.total);
  assert.equal(end.phase, 'outro');
  assert.equal(end.cities, 12);
  assert.equal(end.countries, 2);
  assert.ok(Math.abs(end.cumKm - tl.totalKm) < 1e-6);
  let prev = 0;
  for (let t = 0; t <= tl.total; t += 1 / 30) {
    const s = TL.stateAt(tl, t);
    assert.ok(s.cumKm >= prev - 1e-9, `km went down at ${t}`);
    prev = s.cumKm;
  }
});

test('repeat visits are not double-counted', () => {
  const tl = TL.buildTimeline(ROUTE);
  // After leg 7 (Chengdu → Bangkok) we are back at the origin: still 6 unique cities.
  const s = TL.stateAt(tl, tl.legs[6].t2 - 0.01);
  assert.equal(s.cities, 6);
});

test('phases: travel then dwell for each leg', () => {
  const tl = TL.buildTimeline(ROUTE);
  const leg = tl.legs[4];
  assert.equal(TL.stateAt(tl, (leg.t0 + leg.t1) / 2).phase, 'travel');
  assert.equal(TL.stateAt(tl, (leg.t1 + leg.t2) / 2).phase, 'dwell');
  assert.equal(TL.stateAt(tl, (leg.t1 + leg.t2) / 2).legIndex, 4);
});

test('timeline rejects a broken route', () => {
  const bad = { ...ROUTE, legs: [['bangkok', 'kunming', 'plane'], ['dali', 'lijiang', 'hsr']] };
  assert.throws(() => TL.buildTimeline(bad), /does not start/);
  assert.throws(() => TL.buildTimeline({ ...ROUTE, legs: [['bangkok', 'kunming', 'rocket']] }), /Unknown mode/);
});

test('camera: look-at point lands on the anchor, scale matches span, north is up', () => {
  const P = CAM.createProjector({ width: 1080, height: 1920, focal: 1900, pitchDeg: 45, anchorY: 900 });
  const v = P.view({ cx: 1000, cy: 2000, span: 540 });
  const c = P.project(v, 1000, 2000);
  assert.ok(Math.abs(c[0] - 540) < 1e-9 && Math.abs(c[1] - 900) < 1e-9);
  const east = P.project(v, 1001, 2000);
  assert.ok(Math.abs(east[0] - c[0] - 2) < 1e-3, '2 px per km when span = 540 km');
  const north = P.project(v, 1000, 2100);
  assert.ok(north[1] < c[1], 'north is up the screen');
  // perspective: 100 km north looks shorter than 100 km south
  const south = P.project(v, 1000, 1900);
  assert.ok(c[1] - north[1] < south[1] - c[1]);
  // height lifts a point up the screen
  assert.ok(P.project(v, 1000, 2000, 50)[1] < c[1]);
});

test('mercator: equator maps to y = 0, longitude is linear', () => {
  const [x, y] = CAM.merc(10, 0);
  assert.ok(Math.abs(y) < 1e-9);
  assert.ok(Math.abs(x - (6371 * Math.PI) / 18) < 1e-9);
});

// --- MP4 muxer: parse the boxes back and check the sample table points at the right bytes ---
function parseBoxes(buf, start = 0, end = buf.length) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const out = [];
  for (let o = start; o < end; ) {
    const size = dv.getUint32(o);
    const type = String.fromCharCode(...buf.subarray(o + 4, o + 8));
    out.push({ type, start: o, size, body: o + 8 });
    assert.ok(size >= 8 && o + size <= end, `bad box ${type}`);
    o += size;
  }
  return out;
}
function find(buf, path) {
  let boxes = parseBoxes(buf);
  let box;
  for (const [i, type] of path.entries()) {
    box = boxes.find((b) => b.type === type);
    assert.ok(box, `missing ${path.slice(0, i + 1).join('/')}`);
    let bodyStart = box.body;
    if (type === 'stsd') bodyStart += 8; // version/flags + entry count
    if (type === 'dref') bodyStart += 8;
    if (type === 'avc1') bodyStart += 78; // visual sample entry fields
    if (i < path.length - 1) boxes = parseBoxes(buf, bodyStart, box.start + box.size);
  }
  return box;
}

test('muxH264 writes a structurally valid faststart MP4', () => {
  const avcC = new Uint8Array([1, 0x64, 0, 0x28, 0xff, 0xe1, 0, 4, 0x67, 1, 2, 3, 1, 0, 2, 0x68, 9]);
  const samples = Array.from({ length: 45 }, (_, i) => ({ data: new Uint8Array(10 + i).fill(i), key: i % 30 === 0 }));
  const mp4 = muxH264({ width: 1080, height: 1920, fps: 30, avcC, samples });
  const top = parseBoxes(mp4).map((b) => b.type);
  assert.deepEqual(top, ['ftyp', 'moov', 'mdat']);

  const dv = new DataView(mp4.buffer);
  const mvhd = find(mp4, ['moov', 'mvhd']);
  assert.equal(dv.getUint32(mvhd.body + 12), 1000); // timescale
  assert.equal(dv.getUint32(mvhd.body + 16), 1500); // 45 frames @ 30 fps = 1.5 s

  const tkhd = find(mp4, ['moov', 'trak', 'tkhd']);
  assert.equal(dv.getUint32(tkhd.body + 76) >>> 16, 1080);
  assert.equal(dv.getUint32(tkhd.body + 80) >>> 16, 1920);

  const stss = find(mp4, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stss']);
  assert.equal(dv.getUint32(stss.body + 4), 2);
  assert.equal(dv.getUint32(stss.body + 8), 1);
  assert.equal(dv.getUint32(stss.body + 12), 31);

  const avcCBox = find(mp4, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd', 'avc1', 'avcC']);
  assert.deepEqual([...mp4.subarray(avcCBox.body, avcCBox.start + avcCBox.size)], [...avcC]);

  const stco = find(mp4, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stco']);
  const offset = dv.getUint32(stco.body + 8);
  const mdat = parseBoxes(mp4).find((b) => b.type === 'mdat');
  assert.equal(offset, mdat.body);
  // the 3rd sample starts after the first two
  assert.equal(mp4[offset + 10 + 11], 2);
});

test('muxH264 rejects a stream that does not start with a keyframe', () => {
  assert.throws(() => muxH264({ width: 2, height: 2, fps: 30, avcC: new Uint8Array(4), samples: [{ data: new Uint8Array(1), key: false }] }), /keyframe/);
});
