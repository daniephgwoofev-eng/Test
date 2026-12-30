// Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/recorder.js');

test('pickMimeType prefers MP4 when supported', () => {
  assert.equal(R.pickMimeType(() => true), 'video/mp4;codecs=avc1.42E01E');
});

test('pickMimeType falls back to WebM (Firefox-like)', () => {
  const mime = R.pickMimeType((m) => m.startsWith('video/webm'));
  assert.equal(mime, 'video/webm;codecs=vp9');
  assert.equal(R.extensionFor(mime), 'webm');
});

test('pickMimeType returns null when nothing supported', () => {
  assert.equal(R.pickMimeType(() => false), null);
});

test('extensionFor mp4', () => {
  assert.equal(R.extensionFor('video/mp4;codecs=avc1'), 'mp4');
});

test('coverRect fills a 16:9 frame from a tall source, centered', () => {
  const r = R.coverRect(1000, 1000, 1920, 1080);
  assert.equal(r.w, 1920);
  assert.equal(r.h, 1920);
  assert.equal(r.x, 0);
  assert.equal(r.y, -420);
});

test('wrapText wraps by words and by characters for Thai', () => {
  const measure = (t) => t.length;
  assert.deepEqual(R.wrapText('aa bb cc', 5, measure), ['aa bb', 'cc']);
  assert.deepEqual(R.wrapText('กขคงจฉ', 4, measure), ['กขคง', 'จฉ']);
});
