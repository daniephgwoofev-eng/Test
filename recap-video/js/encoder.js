// Frame-exact MP4 export in the browser: WebCodecs H.264 encoder + js/mp4-muxer.js.
// Not real-time: every frame is rendered and encoded in order, so the output is identical on any machine.
(function (root) {
  const CODECS = ['avc1.640028', 'avc1.4D0028', 'avc1.42E028', 'avc1.42E032'];

  async function pickCodec(width, height, bitrate, fps) {
    if (typeof VideoEncoder === 'undefined') throw new Error('This browser has no WebCodecs VideoEncoder');
    for (const codec of CODECS) {
      const cfg = { codec, width, height, bitrate, framerate: fps, avc: { format: 'avc' } };
      const res = await VideoEncoder.isConfigSupported(cfg);
      if (res.supported) return cfg;
    }
    throw new Error('H.264 encoding is not supported in this browser');
  }

  /**
   * @param recap object from RecapRenderer.createRecap
   * @param opts.onProgress (done, total) => void
   * @returns {Promise<Uint8Array>} MP4 bytes
   */
  async function exportMp4(recap, { bitrate = 8_000_000, keyEvery = 60, onProgress } = {}) {
    const { canvas, fps, width, height, totalFrames } = recap;
    const cfg = await pickCodec(width, height, bitrate, fps);
    const samples = [];
    let avcC = null;
    let failure = null;
    const encoder = new VideoEncoder({
      output(chunk, meta) {
        const desc = meta && meta.decoderConfig && meta.decoderConfig.description;
        if (desc && !avcC) avcC = ArrayBuffer.isView(desc) ? new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength).slice() : new Uint8Array(desc).slice();
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        samples.push({ data, key: chunk.type === 'key', ts: chunk.timestamp });
      },
      error(e) {
        failure = e;
      },
    });
    encoder.configure({ ...cfg, latencyMode: 'quality', bitrateMode: 'variable' });

    const frameUs = 1e6 / fps;
    for (let i = 0; i < totalFrames; i++) {
      if (failure) throw failure;
      recap.renderFrame(i);
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * frameUs), duration: Math.round(frameUs) });
      encoder.encode(frame, { keyFrame: i % keyEvery === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 0));
      if (onProgress && i % 10 === 0) onProgress(i, totalFrames);
    }
    await encoder.flush();
    encoder.close();
    if (failure) throw failure;
    if (!avcC) throw new Error('encoder did not provide avcC');
    samples.sort((a, b) => a.ts - b.ts);
    if (onProgress) onProgress(totalFrames, totalFrames);
    return root.Mp4Muxer.muxH264({ width, height, fps, avcC, samples });
  }

  root.RecapEncoder = { exportMp4 };
})(window);
