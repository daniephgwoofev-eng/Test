// Timing and cumulative stats for the recap. Pure functions (browser: window.RecapTimeline, Node: require).
(function (root) {
  const MODES = {
    plane: { th: 'เครื่องบิน', color: '#ff5a36' },
    hsr: { th: 'รถไฟความเร็วสูง', color: '#1e9bff' },
    van: { th: 'รถตู้', color: '#1fbf6b' },
  };

  const TIMING = {
    intro: 1.6, // seconds before the first departure
    dwell: 0.4, // pause at each arrival
    outro: 3.2, // summary at the end
  };

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

  function haversineKm(a, b) {
    const R = 6371;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  // Longer legs take longer, but short hops stay snappy so 22 legs fit in ~40 s.
  function travelSeconds(km) {
    return clamp(0.8 + km / 2600, 0.95, 2.1);
  }

  function buildTimeline(route) {
    const legs = [];
    let t = TIMING.intro;
    let kmBefore = 0;
    route.legs.forEach(([fromId, toId, mode], index) => {
      if (!route.places[fromId] || !route.places[toId]) throw new Error(`Unknown place in leg ${index + 1}`);
      if (!MODES[mode]) throw new Error(`Unknown mode "${mode}" in leg ${index + 1}`);
      if (index > 0 && route.legs[index - 1][1] !== fromId) throw new Error(`Leg ${index + 1} does not start where leg ${index} ended`);
      const from = { id: fromId, ...route.places[fromId] };
      const to = { id: toId, ...route.places[toId] };
      const km = haversineKm(from, to);
      const t0 = t;
      const t1 = t0 + travelSeconds(km);
      const t2 = t1 + TIMING.dwell;
      legs.push({ index, from, to, mode, km, t0, t1, t2, kmBefore, international: from.country !== to.country });
      kmBefore += km;
      t = t2;
    });

    // First arrival time per place (origin counts as visited at the start).
    const firstVisit = new Map();
    if (legs.length) firstVisit.set(legs[0].from.id, { place: legs[0].from, at: 0.35 });
    for (const leg of legs) if (!firstVisit.has(leg.to.id)) firstVisit.set(leg.to.id, { place: leg.to, at: leg.t1 });

    return {
      legs,
      totalKm: kmBefore,
      introEnd: TIMING.intro,
      outroStart: t,
      total: t + TIMING.outro,
      firstVisit: [...firstVisit.values()],
    };
  }

  // Everything the renderer needs to know at time t (seconds).
  function stateAt(tl, t) {
    const { legs } = tl;
    let phase;
    let leg = null;
    let raw = 0;
    if (t < tl.introEnd) {
      phase = 'intro';
      leg = legs[0];
    } else if (t >= tl.outroStart) {
      phase = 'outro';
      leg = legs[legs.length - 1];
      raw = 1;
    } else {
      leg = legs.find((l) => t < l.t2) || legs[legs.length - 1];
      if (t < leg.t1) {
        phase = 'travel';
        raw = (t - leg.t0) / (leg.t1 - leg.t0);
      } else {
        phase = 'dwell';
        raw = 1;
      }
    }
    const progress = easeInOutCubic(clamp(raw, 0, 1));
    const cumKm = phase === 'intro' ? 0 : leg.kmBefore + leg.km * progress;

    const visited = tl.firstVisit.filter((v) => v.at <= t);
    const countries = new Set(visited.map((v) => v.place.country)).size;

    return {
      t,
      phase,
      leg,
      legIndex: leg.index,
      raw,
      progress,
      cumKm,
      visited,
      cities: visited.length,
      countries,
    };
  }

  const api = { MODES, TIMING, clamp, easeInOutCubic, haversineKm, travelSeconds, buildTimeline, stateAt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RecapTimeline = api;
})(typeof window !== 'undefined' ? window : globalThis);
