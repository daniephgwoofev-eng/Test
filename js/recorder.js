// Video export helpers: composite the globe canvas + overlay text into a 16:9 frame and record it.
// Pure helpers are exported for Node tests; the browser gets window.RecapRecorder.
(function (root) {
  // Preferred first: MP4 (Chrome 126+, Edge, Safari). WebM is the fallback (e.g. Firefox).
  const MIME_CANDIDATES = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];

  function pickMimeType(isSupported) {
    return MIME_CANDIDATES.find((m) => isSupported(m)) || null;
  }

  function extensionFor(mime) {
    return mime && mime.startsWith('video/mp4') ? 'mp4' : 'webm';
  }

  // Rect for drawing a src image into dst so it fully covers dst (center crop), like CSS object-fit: cover.
  function coverRect(srcW, srcH, dstW, dstH) {
    const scale = Math.max(dstW / srcW, dstH / srcH);
    const w = srcW * scale;
    const h = srcH * scale;
    return { x: (dstW - w) / 2, y: (dstH - h) / 2, w, h };
  }

  // Greedy word wrap. Thai has no spaces between words, so fall back to per-character breaks.
  function wrapText(text, maxWidth, measure) {
    const tokens = /\s/.test(text) ? text.split(/(\s+)/) : [...text];
    const lines = [];
    let line = '';
    for (const tok of tokens) {
      const next = line + tok;
      if (line && measure(next) > maxWidth) {
        lines.push(line.trimEnd());
        line = tok.trimStart();
      } else {
        line = next;
      }
    }
    if (line.trim()) lines.push(line.trimEnd());
    return lines;
  }

  function createRecorder({ sourceCanvas, getOverlay, width = 1920, height = 1080, fps = 30 }) {
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');
    const mimeType = pickMimeType((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
    if (!mimeType) throw new Error('เบราว์เซอร์นี้ไม่รองรับการบันทึกวิดีโอ (MediaRecorder)');

    let raf = 0;
    const chunks = [];
    const recorder = new MediaRecorder(out.captureStream(fps), { mimeType, videoBitsPerSecond: 10_000_000 });
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);

    function drawFrame() {
      ctx.fillStyle = '#000010';
      ctx.fillRect(0, 0, width, height);
      const src = sourceCanvas();
      if (src && src.width && src.height) {
        const r = coverRect(src.width, src.height, width, height);
        ctx.drawImage(src, r.x, r.y, r.w, r.h);
      }
      drawOverlay(getOverlay());
      raf = requestAnimationFrame(drawFrame);
    }

    function drawOverlay(o) {
      const font = "'Noto Sans Thai', 'Leelawadee UI', 'Thonburi', 'Sukhumvit Set', 'Tahoma', 'Segoe UI', system-ui, sans-serif";
      ctx.textBaseline = 'top';

      // Title, top-left
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = `600 40px ${font}`;
      ctx.fillText('🌏 Travel Recap', 60, 50);
      if (!o) return;

      // Card, bottom-left
      const pad = 36;
      const boxW = 760;
      ctx.font = `400 30px ${font}`;
      const noteLines = o.note ? wrapText(o.note, boxW - pad * 2, (t) => ctx.measureText(t).width).slice(0, 3) : [];
      const boxH = pad * 2 + 30 + 12 + 64 + 12 + 30 + noteLines.length * 42 + (noteLines.length ? 12 : 0);
      const x = 60;
      const y = height - boxH - 60;
      ctx.fillStyle = 'rgba(12,18,40,0.82)';
      roundRect(x, y, boxW, boxH, 24);
      ctx.fill();

      let cy = y + pad;
      ctx.fillStyle = '#9aa4c7';
      ctx.font = `400 28px ${font}`;
      ctx.fillText(o.step || '', x + pad, cy);
      cy += 30 + 12;
      ctx.fillStyle = '#ffb347';
      ctx.font = `700 56px ${font}`;
      ctx.fillText(o.title, x + pad, cy, boxW - pad * 2);
      cy += 64 + 12;
      ctx.fillStyle = '#e8ecff';
      ctx.font = `400 30px ${font}`;
      ctx.fillText(o.sub || '', x + pad, cy, boxW - pad * 2);
      cy += 30 + 12;
      ctx.fillStyle = '#c9d0ea';
      noteLines.forEach((l) => {
        ctx.fillText(l, x + pad, cy);
        cy += 42;
      });
    }

    function roundRect(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }

    return {
      mimeType,
      start() {
        drawFrame();
        recorder.start(1000);
      },
      // Resolves with { blob, filename }.
      stop() {
        return new Promise((resolve) => {
          recorder.onstop = () => {
            cancelAnimationFrame(raf);
            resolve({
              blob: new Blob(chunks, { type: mimeType.split(';')[0] }),
              filename: `travel-recap.${extensionFor(mimeType)}`,
            });
          };
          recorder.stop();
        });
      },
      cancel() {
        cancelAnimationFrame(raf);
        recorder.onstop = null;
        if (recorder.state !== 'inactive') recorder.stop();
      },
    };
  }

  const api = { MIME_CANDIDATES, pickMimeType, extensionFor, coverRect, wrapText, createRecorder };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RecapRecorder = api;
})(typeof window !== 'undefined' ? window : globalThis);
