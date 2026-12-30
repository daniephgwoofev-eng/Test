// Minimal MP4 (ISO BMFF) muxer for a single H.264 video track with constant frame rate.
// Input samples are AVCC (length-prefixed NAL units), exactly what WebCodecs emits with avc.format = 'avc'.
// The moov box is written before mdat ("faststart"), so the file plays while downloading.
(function (root) {
  function u32(n) {
    return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  }
  const u16 = (n) => [(n >>> 8) & 255, n & 255];
  const str = (s) => [...s].map((c) => c.charCodeAt(0));
  const zeros = (n) => new Array(n).fill(0);

  // box(type, ...parts) where parts are byte arrays or Uint8Arrays.
  function box(type, ...parts) {
    const size = 8 + parts.reduce((s, p) => s + p.length, 0);
    const out = new Uint8Array(size);
    out.set([...u32(size), ...str(type)], 0);
    let o = 8;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }
  const full = (type, version, flags, ...parts) => box(type, [version, (flags >>> 16) & 255, (flags >>> 8) & 255, flags & 255], ...parts);

  const MATRIX = [...u32(0x00010000), ...u32(0), ...u32(0), ...u32(0), ...u32(0x00010000), ...u32(0), ...u32(0), ...u32(0), ...u32(0x40000000)];

  /**
   * @param {{width:number,height:number,fps:number,avcC:Uint8Array,samples:{data:Uint8Array,key:boolean}[]}} o
   * @returns {Uint8Array} complete .mp4 file
   */
  function muxH264({ width, height, fps, avcC, samples }) {
    if (!samples.length) throw new Error('no samples');
    if (!samples[0].key) throw new Error('first sample must be a keyframe');
    const timescale = fps * 1000;
    const delta = 1000;
    const duration = samples.length * delta; // in media timescale
    const movieTimescale = 1000;
    const movieDuration = Math.round((samples.length / fps) * 1000);

    const ftyp = box('ftyp', str('isom'), u32(512), str('isom'), str('iso2'), str('avc1'), str('mp41'));

    const buildMoov = (chunkOffset) => {
      const mvhd = full('mvhd', 0, 0, u32(0), u32(0), u32(movieTimescale), u32(movieDuration), u32(0x00010000), u16(0x0100), zeros(10), MATRIX, zeros(24), u32(2));
      const tkhd = full('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(movieDuration), zeros(8), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(width << 16), u32(height << 16));
      const mdhd = full('mdhd', 0, 0, u32(0), u32(0), u32(timescale), u32(duration), u16(0x55c4), u16(0));
      const hdlr = full('hdlr', 0, 0, u32(0), str('vide'), zeros(12), str('VideoHandler'), [0]);
      const vmhd = full('vmhd', 0, 1, u16(0), zeros(6));
      const dinf = box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1)));
      const compressor = zeros(32);
      const avc1 = box('avc1', zeros(6), u16(1), u16(0), u16(0), zeros(12), u16(width), u16(height), u32(0x00480000), u32(0x00480000), u32(0), u16(1), compressor, u16(0x0018), u16(0xffff), box('avcC', avcC));
      const stsd = full('stsd', 0, 0, u32(1), avc1);
      const stts = full('stts', 0, 0, u32(1), u32(samples.length), u32(delta));
      const keys = [];
      samples.forEach((s, i) => s.key && keys.push(...u32(i + 1)));
      const stss = full('stss', 0, 0, u32(keys.length / 4), keys);
      const stsc = full('stsc', 0, 0, u32(1), u32(1), u32(samples.length), u32(1));
      const sizes = new Uint8Array(samples.length * 4);
      samples.forEach((s, i) => sizes.set(u32(s.data.length), i * 4));
      const stsz = full('stsz', 0, 0, u32(0), u32(samples.length), sizes);
      const stco = full('stco', 0, 0, u32(1), u32(chunkOffset));
      const stbl = box('stbl', stsd, stts, stss, stsc, stsz, stco);
      const minf = box('minf', vmhd, dinf, stbl);
      const mdia = box('mdia', mdhd, hdlr, minf);
      const trak = box('trak', tkhd, mdia);
      return box('moov', mvhd, trak);
    };

    // moov size does not depend on the offset value, so build once to measure, then for real.
    const moovSize = buildMoov(0).length;
    const dataSize = samples.reduce((s, x) => s + x.data.length, 0);
    if (8 + dataSize > 0xffffffff) throw new Error('video too large for 32-bit mdat');
    const offset = ftyp.length + moovSize + 8;
    const moov = buildMoov(offset);

    const out = new Uint8Array(ftyp.length + moov.length + 8 + dataSize);
    let o = 0;
    out.set(ftyp, o);
    o += ftyp.length;
    out.set(moov, o);
    o += moov.length;
    out.set([...u32(8 + dataSize), ...str('mdat')], o);
    o += 8;
    for (const s of samples) {
      out.set(s.data, o);
      o += s.data.length;
    }
    return out;
  }

  const api = { muxH264 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Mp4Muxer = api;
})(typeof window !== 'undefined' ? window : globalThis);
