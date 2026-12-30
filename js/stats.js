// Pure helpers for trip data. Works in the browser (window.TravelStats) and in Node (require).
// Data model: an ordered list of stops. Each stop's `mode` is how you travelled TO it from the previous stop.
(function (root) {
  const EARTH_RADIUS_KM = 6371;
  const EARTH_CIRCUMFERENCE_KM = 40075;

  const MODES = {
    plane: { label: 'เครื่องบิน', icon: '✈️', color: '#ffb347', ground: false },
    hsr: { label: 'รถไฟความเร็วสูง', icon: '🚄', color: '#4fc3f7', ground: true },
    train: { label: 'รถไฟ', icon: '🚆', color: '#80deea', ground: true },
    van: { label: 'รถตู้', icon: '🚐', color: '#8bea7b', ground: true },
    bus: { label: 'รถบัส', icon: '🚌', color: '#d4e157', ground: true },
    car: { label: 'รถยนต์', icon: '🚗', color: '#ff8a65', ground: true },
    boat: { label: 'เรือ', icon: '⛴️', color: '#b39dff', ground: true },
  };
  const UNKNOWN_MODE = { label: 'ไม่ระบุ', icon: '•', color: '#cfd8dc', ground: false };

  function modeInfo(mode) {
    return MODES[mode] || UNKNOWN_MODE;
  }

  function toRad(deg) {
    return (deg * Math.PI) / 180;
  }

  // Great-circle (straight-line) distance between two {lat, lng} points, in km.
  function haversineKm(a, b) {
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  // Order stops by date when every stop has one; otherwise keep the listed order.
  function sortByDate(trips) {
    const copy = [...trips];
    if (!copy.every((t) => t.date)) return copy;
    return copy.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }

  // Consecutive legs between stops. A leg's mode is the destination stop's mode.
  function buildLegs(trips) {
    const sorted = sortByDate(trips);
    const legs = [];
    for (let i = 1; i < sorted.length; i++) {
      const from = sorted[i - 1];
      const to = sorted[i];
      legs.push({ from, to, mode: to.mode || '', km: haversineKm(from, to) });
    }
    return legs;
  }

  const placeKey = (t) => `${t.city.trim().toLowerCase()}|${t.country.trim().toLowerCase()}`;

  function computeStats(trips) {
    const legs = buildLegs(trips);
    const totalKm = legs.reduce((sum, l) => sum + l.km, 0);
    const longest = legs.reduce((best, l) => (!best || l.km > best.km ? l : best), null);
    const byMode = {};
    for (const l of legs) {
      const m = (byMode[l.mode] = byMode[l.mode] || { count: 0, km: 0 });
      m.count++;
      m.km += l.km;
    }
    return {
      stops: trips.length,
      legs: legs.length,
      countries: new Set(trips.map((t) => t.country.trim().toLowerCase())).size,
      cities: new Set(trips.map(placeKey)).size,
      totalKm,
      earthLaps: totalKm / EARTH_CIRCUMFERENCE_KM,
      longestLeg: longest,
      byMode,
    };
  }

  // One entry per unique place, with how many times it was visited (for globe markers).
  function uniquePlaces(trips) {
    const map = new Map();
    for (const t of trips) {
      const k = placeKey(t);
      if (map.has(k)) map.get(k).visits++;
      else map.set(k, { ...t, visits: 1 });
    }
    return [...map.values()];
  }

  function yearsOf(trips) {
    return [...new Set(trips.filter((t) => t.date).map((t) => String(t.date).slice(0, 4)))].sort();
  }

  // Validate one stop coming from user input or an imported file.
  function validateTrip(t) {
    if (!t || typeof t !== 'object') return 'ข้อมูลไม่ใช่ object';
    if (typeof t.city !== 'string' || !t.city.trim()) return 'ต้องมีชื่อเมือง (city)';
    if (typeof t.country !== 'string' || !t.country.trim()) return 'ต้องมีชื่อประเทศ (country)';
    const lat = Number(t.lat);
    const lng = Number(t.lng);
    if (t.lat === '' || !Number.isFinite(lat) || lat < -90 || lat > 90) return 'lat ต้องอยู่ระหว่าง -90 ถึง 90';
    if (t.lng === '' || !Number.isFinite(lng) || lng < -180 || lng > 180) return 'lng ต้องอยู่ระหว่าง -180 ถึง 180';
    if (t.date != null && t.date !== '' && (typeof t.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)))
      return 'date ต้องอยู่ในรูปแบบ YYYY-MM-DD หรือเว้นว่าง';
    if (t.mode != null && t.mode !== '' && !MODES[t.mode])
      return `mode ต้องเป็นหนึ่งใน: ${Object.keys(MODES).join(', ')}`;
    return null;
  }

  function normalizeTrip(t) {
    return {
      city: t.city.trim(),
      country: t.country.trim(),
      lat: Number(t.lat),
      lng: Number(t.lng),
      date: typeof t.date === 'string' ? t.date : '',
      mode: typeof t.mode === 'string' ? t.mode : '',
      note: typeof t.note === 'string' ? t.note.trim() : '',
    };
  }

  const api = {
    MODES,
    modeInfo,
    haversineKm,
    sortByDate,
    buildLegs,
    computeStats,
    uniquePlaces,
    yearsOf,
    validateTrip,
    normalizeTrip,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TravelStats = api;
})(typeof window !== 'undefined' ? window : globalThis);
