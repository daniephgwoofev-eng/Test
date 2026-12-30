// Page entry point.
//   index.html            → plays the recap in real time (loops)
//   index.html?export=1   → renders every frame and downloads travel_recap.mp4
//   index.html?render=1   → idle; an automation script drives window.Recap.renderFrame(i)
(async function () {
  const params = new URLSearchParams(location.search);
  const canvas = document.getElementById('stage');
  const status = document.getElementById('status');
  const fps = Number(params.get('fps')) === 60 ? 60 : 30;

  const recap = await window.RecapRenderer.createRecap(canvas, {
    route: window.RECAP_ROUTE,
    mapData: window.MAP_DATA,
    fontData: window.FONT_DATA,
    vehicles: window.RecapVehicles,
    fps,
  });

  const job = { progress: 0, bytes: null, error: null };

  async function exportBytes() {
    job.bytes = null;
    job.error = null;
    try {
      job.bytes = await window.RecapEncoder.exportMp4(recap, {
        onProgress: (d, n) => {
          job.progress = d / n;
          if (status) status.textContent = `Rendering ${Math.round(job.progress * 100)}%`;
        },
      });
    } catch (e) {
      job.error = String(e && e.message ? e.message : e);
      throw e;
    }
    return job.bytes.length;
  }

  function downloadBytes(bytes) {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'travel_recap.mp4';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    if (status) status.textContent = `Done: ${(bytes.length / 1e6).toFixed(1)} MB`;
    return bytes.length;
  }

  async function exportAndDownload() {
    await exportBytes();
    return downloadBytes(job.bytes);
  }

  window.Recap = {
    ...recap,
    job,
    exportBytes,
    exportAndDownload,
    // Download the result of the last exportBytes() call (lets automation start and collect separately).
    downloadLast: () => downloadBytes(job.bytes),
    // PNG of frame i as base64 (used by render/render.mjs → FFmpeg)
    framePng(i) {
      recap.renderFrame(i);
      return canvas.toDataURL('image/png').slice('data:image/png;base64,'.length);
    },
  };
  document.body.dataset.ready = '1';

  if (params.has('render')) {
    recap.renderFrame(0);
    return;
  }
  if (params.has('export')) {
    status.hidden = false;
    exportAndDownload().catch((e) => (status.textContent = 'Export failed: ' + e.message));
    return;
  }

  // Real-time preview
  let start = null;
  let frame = -1;
  function tick(now) {
    if (start === null) start = now;
    const target = Math.floor(((now - start) / 1000) * fps);
    if (target >= recap.totalFrames + fps) {
      start = now; // loop after a 1 s hold
      frame = -1;
    } else if (target !== frame && target < recap.totalFrames) {
      // Step every frame in order so the camera path matches the exported video.
      while (frame < target) recap.renderFrame(++frame);
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
