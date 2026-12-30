// Draws one frame of the recap onto a 1080×1920 canvas. Everything (map, routes, vehicles, labels, HUD)
// is drawn on the canvas so exported frames match the preview exactly. Frames are deterministic:
// renderFrame(i) always produces the same image for the same i.
(function (root) {
  const { merc, createProjector, smooth } = root.RecapCamera;
  const TL = root.RecapTimeline;

  const W = 1080;
  const H = 1920;
  const PROJ = createProjector({ width: W, height: H, focal: 1900, pitchDeg: 45, anchorY: 900 });
  const FONT = "Kanit, 'Noto Sans Thai', sans-serif";

  const C = {
    water: '#cfe4f4',
    landVisited: '#ffffff',
    land: '#f1f3f6',
    landDepth: '#d3deea',
    coast: '#c3cdda',
    province: '#e0e5ec',
    river: '#c6dff1',
    countryLabel: '#b3bccb',
    ink: '#15203a',
    sub: '#6a7488',
    sky: '#eaf2fa',
  };
  const MODE_STYLE = {
    plane: { a: '#ffa21f', b: '#ff3b3b', ink: '#d94a1e', tint: 'rgba(255,110,50,0.14)' },
    hsr: { a: '#36b3ff', b: '#1584f0', ink: '#1273d1', tint: 'rgba(30,155,255,0.14)' },
    van: { a: '#33d17a', b: '#16a35a', ink: '#12924f', tint: 'rgba(31,191,107,0.15)' },
  };
  const COUNTRY_LABELS = {
    CHN: 'CHINA', THA: 'THAILAND', MMR: 'MYANMAR', LAO: 'LAOS', VNM: 'VIETNAM', KHM: 'CAMBODIA',
    MNG: 'MONGOLIA', KOR: 'KOREA', JPN: 'JAPAN', IND: 'INDIA', MYS: 'MALAYSIA', PHL: 'PHILIPPINES',
  };

  const clamp = TL.clamp;
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const easeOutBack = (t) => {
    const c1 = 1.9;
    const c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  };
  const easeOutCubic = (t) => 1 - (1 - t) ** 3;
  const fmtKm = (n) => Math.round(n).toLocaleString('en-US');

  // ---------- loading ----------
  async function loadFonts(fontData) {
    if (!fontData) return;
    for (const [weight, b64] of Object.entries(fontData.weights)) {
      const bin = atob(b64);
      const buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      const face = new FontFace(fontData.family, buf.buffer, { weight });
      await face.load();
      document.fonts.add(face);
    }
  }

  async function rasterizeVehicle(v) {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(v.svg);
    await img.decode();
    const k = 2; // supersample for crisp rotation
    const make = () => {
      const c = document.createElement('canvas');
      c.width = Math.round(v.w * k);
      c.height = Math.round(v.h * k);
      return c;
    };
    const sprite = make();
    sprite.getContext('2d').drawImage(img, 0, 0, sprite.width, sprite.height);
    const shadow = make();
    const g = shadow.getContext('2d');
    g.drawImage(sprite, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#14203a';
    g.fillRect(0, 0, shadow.width, shadow.height);
    return { sprite, shadow, w: v.w, h: v.h };
  }

  function toMercArray(flat) {
    const out = new Float64Array(flat.length);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < flat.length; i += 2) {
      const [x, y] = merc(flat[i], flat[i + 1]);
      out[i] = x;
      out[i + 1] = y;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    return { pts: out, bbox: [x0, y0, x1, y1] };
  }

  function prepMap(data, visitedCountryNames) {
    const visitedIds = new Set();
    const countries = data.countries.map((c) => {
      const name = c.id === 'CHN' ? 'China' : c.name;
      if (visitedCountryNames.has(name)) visitedIds.add(c.id);
      return { id: c.id, rings: c.rings.map(toMercArray), label: merc(c.label[0], c.label[1]) };
    });
    return {
      countries,
      visitedIds,
      provinces: data.provinces.map(toMercArray),
      lakes: data.lakes.map(toMercArray),
      rivers: data.rivers.map(toMercArray),
    };
  }

  // ---------- leg geometry (in Mercator km) ----------
  function legGeometry(leg) {
    const a = merc(leg.from.lng, leg.from.lat);
    const b = merc(leg.to.lng, leg.to.lat);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dist = Math.hypot(dx, dy) || 1;
    // Curve to the left of the travel direction: out-and-back legs separate instead of overlapping.
    const bulge = leg.mode === 'plane' ? 0.17 : 0.07;
    const ctrl = [(a[0] + b[0]) / 2 - (dy / dist) * dist * bulge, (a[1] + b[1]) / 2 + (dx / dist) * dist * bulge];
    let span;
    if (leg.mode !== 'plane') span = clamp(dist * 2.7, 320, 1500);
    else if (!leg.international) span = clamp(dist * 1.8, 1000, 2600);
    else span = clamp(dist * 1.3, 2600, 5200);
    return { a, b, ctrl, dist, span };
  }

  function pointAt(g, p) {
    const u = 1 - p;
    return [u * u * g.a[0] + 2 * u * p * g.ctrl[0] + p * p * g.b[0], u * u * g.a[1] + 2 * u * p * g.ctrl[1] + p * p * g.b[1]];
  }

  // ---------- small drawing helpers ----------
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function fitFont(ctx, text, weight, size, maxW, min = 28) {
    let s = size;
    ctx.font = `${weight} ${s}px ${FONT}`;
    while (s > min && ctx.measureText(text).width > maxW) {
      s -= 2;
      ctx.font = `${weight} ${s}px ${FONT}`;
    }
    return s;
  }

  function drawArrow(ctx, x, y, len, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len - 14, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + len, y);
    ctx.lineTo(x + len - 20, y - 14);
    ctx.lineTo(x + len - 20, y + 14);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // ---------- main factory ----------
  async function createRecap(canvas, { route, mapData, fontData, vehicles, fps = 30 }) {
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    await loadFonts(fontData);
    await document.fonts.ready;

    const tl = TL.buildTimeline(route);
    const geo = tl.legs.map(legGeometry);
    const countryNames = new Set(Object.values(route.places).map((p) => p.country));
    const map = prepMap(mapData, countryNames);
    const sprites = {};
    for (const [mode, v] of Object.entries(vehicles)) sprites[mode] = await rasterizeVehicle(v);
    const placeMerc = new Map(Object.entries(route.places).map(([id, p]) => [id, merc(p.lng, p.lat)]));

    // Overview framing that shows every stop.
    const allPts = [...placeMerc.values()];
    const xs = allPts.map((p) => p[0]);
    const ys = allPts.map((p) => p[1]);
    const overview = {
      cx: (Math.min(...xs) + Math.max(...xs)) / 2,
      cy: Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * 0.42,
      span: 4300,
    };

    const totalFrames = Math.ceil(tl.total * fps) + 1;
    const scratch = document.createElement('canvas'); // backdrop copy for the glass card
    scratch.width = W;
    scratch.height = 480;

    // ---------- camera director ----------
    function cameraTarget(st) {
      const { phase, leg, raw, progress, t } = st;
      const g = geo[leg.index];
      if (phase === 'intro') {
        if (t < 0.75) return overview;
        return { cx: g.a[0], cy: g.a[1], span: g.span };
      }
      if (phase === 'outro') return { ...overview, span: overview.span * 1.02 };
      if (phase === 'travel') {
        const [cx, cy] = pointAt(g, progress);
        const bump = leg.mode === 'plane' ? 0.92 + 0.14 * Math.sin(Math.PI * raw) : 1;
        return { cx, cy, span: g.span * bump };
      }
      // dwell: settle on the destination and start easing toward the next leg's zoom
      const next = geo[leg.index + 1] || g;
      const k = smoothstep(leg.t1, leg.t2, t);
      return { cx: g.b[0], cy: g.b[1], span: lerp(g.span, next.span, k) * 0.96 };
    }

    let cam = null;
    let lastFrame = -1;
    function stepCamera(frame) {
      const st = TL.stateAt(tl, frame / fps);
      const target = cameraTarget(st);
      if (!cam) {
        cam = { cx: target.cx, cy: target.cy, logSpan: Math.log(target.span) };
      } else {
        const dt = 1 / fps;
        const fast = st.phase === 'travel' ? 0.2 : 0.35;
        cam.cx = smooth(cam.cx, target.cx, dt, fast);
        cam.cy = smooth(cam.cy, target.cy, dt, fast);
        cam.logSpan = smooth(cam.logSpan, Math.log(target.span), dt, 0.55);
      }
      return st;
    }

    // ---------- map ----------
    function addPoly(path, item, v, close) {
      const p = item.pts;
      let lx = NaN, ly = NaN;
      for (let i = 0; i < p.length; i += 2) {
        const s = PROJ.project(v, p[i], p[i + 1]);
        if (i === 0) path.moveTo(s[0], s[1]);
        else if (Math.abs(s[0] - lx) + Math.abs(s[1] - ly) > 1.2 || i === p.length - 2) path.lineTo(s[0], s[1]);
        else continue;
        lx = s[0];
        ly = s[1];
      }
      if (close) path.closePath();
    }
    const visible = (bb, b) => !(bb[2] < b.x0 || bb[0] > b.x1 || bb[3] < b.y0 || bb[1] > b.y1);

    function drawMap(v) {
      const b = PROJ.bounds(v);
      ctx.fillStyle = C.water;
      ctx.fillRect(0, 0, W, H);

      const visitedLand = new Path2D();
      const otherLand = new Path2D();
      for (const c of map.countries) {
        const target = map.visitedIds.has(c.id) ? visitedLand : otherLand;
        for (const r of c.rings) if (visible(r.bbox, b)) addPoly(target, r, v, true);
      }
      // Extruded edge gives the land a little 3D thickness.
      ctx.save();
      ctx.translate(0, 9);
      ctx.fillStyle = C.landDepth;
      ctx.fill(otherLand);
      ctx.fill(visitedLand);
      ctx.restore();
      ctx.fillStyle = C.land;
      ctx.fill(otherLand);
      ctx.fillStyle = C.landVisited;
      ctx.fill(visitedLand);

      const lakes = new Path2D();
      for (const l of map.lakes) if (visible(l.bbox, b)) addPoly(lakes, l, v, true);
      ctx.fillStyle = C.water;
      ctx.fill(lakes);

      const rivers = new Path2D();
      for (const r of map.rivers) if (visible(r.bbox, b)) addPoly(rivers, r, v, false);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = C.river;
      ctx.lineWidth = 2.5;
      ctx.stroke(rivers);

      const provinces = new Path2D();
      for (const p of map.provinces) if (visible(p.bbox, b)) addPoly(provinces, p, v, false);
      ctx.setLineDash([10, 9]);
      ctx.strokeStyle = C.province;
      ctx.lineWidth = 2;
      ctx.stroke(provinces);
      ctx.setLineDash([]);

      ctx.strokeStyle = C.coast;
      ctx.lineWidth = 2.4;
      ctx.stroke(otherLand);
      ctx.stroke(visitedLand);

      // Country names
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.letterSpacing = '8px';
      const taken = [];
      for (const c of map.countries) {
        const name = COUNTRY_LABELS[c.id];
        if (!name) continue;
        const s = PROJ.project(v, c.label[0], c.label[1]);
        if (s[0] < -200 || s[0] > W + 200 || s[1] < 120 || s[1] > H) continue;
        const depth = s[2] / v.D;
        const size = clamp(36 / depth, 20, 44);
        ctx.font = `600 ${size}px ${FONT}`;
        const w = ctx.measureText(name).width;
        const r = { x: s[0] - w / 2 - 10, y: s[1] - size, w: w + 20, h: size * 2 };
        if (taken.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y)) continue;
        taken.push(r);
        ctx.globalAlpha = clamp(1.5 - depth * 0.6, 0, 0.9);
        ctx.fillStyle = C.countryLabel;
        ctx.fillText(name, s[0], s[1]);
      }
      ctx.globalAlpha = 1;
      ctx.letterSpacing = '0px';

      // Haze toward the horizon (top of frame)
      const fog = ctx.createLinearGradient(0, 0, 0, 640);
      fog.addColorStop(0, 'rgba(234,242,250,1)');
      fog.addColorStop(0.45, 'rgba(234,242,250,0.75)');
      fog.addColorStop(1, 'rgba(234,242,250,0)');
      ctx.fillStyle = fog;
      ctx.fillRect(0, 0, W, 640);
    }

    // ---------- routes ----------
    function legScreenPoints(g, v, p) {
      const n = Math.max(6, Math.ceil(64 * p));
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const m = pointAt(g, (p * i) / n);
        pts.push(PROJ.project(v, m[0], m[1]));
      }
      return pts;
    }

    function strokePts(pts) {
      ctx.beginPath();
      pts.forEach((s, i) => (i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1])));
      ctx.stroke();
    }

    function drawRoutes(st, v) {
      if (st.phase === 'intro') return;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const last = st.phase === 'outro' ? tl.legs.length - 1 : st.legIndex;
      for (let j = 0; j <= last; j++) {
        const leg = tl.legs[j];
        const p = j < st.legIndex || st.phase !== 'travel' ? 1 : st.progress;
        if (p <= 0.001) continue;
        const pts = legScreenPoints(geo[j], v, p);
        const current = j === st.legIndex && st.phase !== 'outro';
        const style = MODE_STYLE[leg.mode];
        ctx.globalAlpha = current ? 1 : 0.62;
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = current ? 15 : 11;
        strokePts(pts);
        const first = pts[0];
        const end = pts[pts.length - 1];
        const grad = ctx.createLinearGradient(first[0], first[1], end[0] + 0.01, end[1] + 0.01);
        grad.addColorStop(0, style.a);
        grad.addColorStop(1, style.b);
        ctx.strokeStyle = grad;
        ctx.lineWidth = current ? 8 : 6;
        ctx.setLineDash([22, 15]);
        ctx.lineDashOffset = current ? -st.t * 80 : 0;
        strokePts(pts);
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    // ---------- markers & labels ----------
    function drawMarkers(st, v) {
      ctx.save();
      for (const visit of st.visited) {
        const m = placeMerc.get(visit.place.id);
        const s = PROJ.project(v, m[0], m[1]);
        const pop = easeOutBack(clamp((st.t - visit.at) / 0.35, 0, 1));
        ctx.shadowColor = 'rgba(20,32,58,0.25)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 4;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(s[0], s[1], 15 * pop, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = C.ink;
        ctx.beginPath();
        ctx.arc(s[0], s[1], 7.5 * pop, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (st.phase === 'travel') {
        const m = placeMerc.get(st.leg.to.id);
        const s = PROJ.project(v, m[0], m[1]);
        const style = MODE_STYLE[st.leg.mode];
        for (const off of [0, 0.5]) {
          const f = (st.t * 1.4 + off) % 1;
          ctx.globalAlpha = (1 - f) * 0.7;
          ctx.strokeStyle = style.b;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.ellipse(s[0], s[1], 14 + 34 * f, (14 + 34 * f) * 0.72, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = style.b;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(s[0], s[1], 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Latest arrival time per place up to time t (origin counts at its first-visit time).
    function latestArrivals(t) {
      const last = new Map();
      for (const v of tl.firstVisit) if (v.at <= t) last.set(v.place.id, v);
      for (const leg of tl.legs) if (leg.t1 <= t) last.set(leg.to.id, { place: leg.to, at: leg.t1 });
      return [...last.values()];
    }

    function drawLabels(st, v) {
      const placed = [];
      const items = latestArrivals(st.t).sort((a, b) => b.at - a.at); // newest first = highest priority
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      items.forEach((visit, rank) => {
        const m = placeMerc.get(visit.place.id);
        const s = PROJ.project(v, m[0], m[1]);
        if (s[0] < -150 || s[0] > W + 150 || s[1] < 300 || s[1] > 1430) return;
        const dt = st.t - visit.at;
        const pop = easeOutBack(clamp(dt / 0.42, 0, 1));
        if (pop <= 0.01) return;
        const fresh = rank === 0 && st.phase !== 'outro';
        const size = fresh ? 46 : 36;
        ctx.font = `600 ${size}px ${FONT}`;
        const tw = ctx.measureText(visit.place.name).width;
        const bw = tw + 44;
        const bh = size + 28;
        let above = true;
        let rect = { x: s[0] - bw / 2, y: s[1] - 30 - bh, w: bw, h: bh };
        const hit = (r) => placed.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y);
        if (hit(rect)) {
          above = false;
          rect = { x: s[0] - bw / 2, y: s[1] + 30, w: bw, h: bh };
          if (hit(rect) && !fresh) return;
        }
        placed.push(rect);

        const ax = s[0];
        const ay = above ? s[1] - 22 : s[1] + 22;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.scale(pop, pop);
        ctx.translate(-ax, -ay);
        ctx.shadowColor = 'rgba(20,32,58,0.22)';
        ctx.shadowBlur = 22;
        ctx.shadowOffsetY = 8;
        ctx.fillStyle = '#ffffff';
        roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 20);
        ctx.fill();
        ctx.beginPath();
        if (above) {
          ctx.moveTo(ax - 13, rect.y + rect.h - 1);
          ctx.lineTo(ax, ay);
          ctx.lineTo(ax + 13, rect.y + rect.h - 1);
        } else {
          ctx.moveTo(ax - 13, rect.y + 1);
          ctx.lineTo(ax, ay);
          ctx.lineTo(ax + 13, rect.y + 1);
        }
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = C.ink;
        ctx.fillText(visit.place.name, rect.x + rect.w / 2, rect.y + rect.h / 2 + 2);
        ctx.restore();
      });
    }

    // ---------- vehicle ----------
    function drawSprite(img, x, y, angle, w, h, squash) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, squash);
      ctx.rotate(angle);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
    }

    function drawVehicle(st, v) {
      const { leg, phase } = st;
      let alpha = 1;
      if (phase === 'intro') alpha = smoothstep(0.7, 1.2, st.t);
      if (phase === 'outro') alpha = 1 - smoothstep(tl.outroStart, tl.outroStart + 0.5, st.t);
      if (alpha <= 0) return;
      const g = geo[leg.index];
      const p = phase === 'intro' ? 0 : st.progress;
      const m = pointAt(g, p);
      const s = PROJ.project(v, m[0], m[1]);
      const back = p > 0.995;
      const m2 = pointAt(g, back ? p - 0.005 : p + 0.005);
      const s2 = PROJ.project(v, m2[0], m2[1]);
      const angle = back ? Math.atan2(s[1] - s2[1], s[0] - s2[0]) : Math.atan2(s2[1] - s[1], s2[0] - s[0]);
      // Undo the vertical squash when computing the sprite rotation so the nose follows the route.
      const squash = leg.mode === 'plane' ? 0.9 : 0.8;
      const spriteAngle = Math.atan2(Math.sin(angle) / squash, Math.cos(angle));
      const sp = sprites[leg.mode];

      ctx.save();
      ctx.globalAlpha = alpha;
      if (leg.mode === 'plane') {
        const lift = phase === 'travel' ? smoothstep(0, 0.17, st.raw) * smoothstep(1, 0.83, st.raw) : 0;
        const size = 1 + 0.22 * lift;
        ctx.save();
        ctx.globalAlpha = alpha * (0.3 - 0.12 * lift);
        ctx.filter = `blur(${3 + 6 * lift}px)`;
        drawSprite(sp.shadow, s[0], s[1], spriteAngle, sp.w * (0.92 - 0.12 * lift), sp.h * (0.92 - 0.12 * lift), squash);
        ctx.restore();
        drawSprite(sp.sprite, s[0], s[1] - 100 * lift, spriteAngle, sp.w * size, sp.h * size, squash);
      } else {
        // Keep ground vehicles shorter than the leg on screen (e.g. Weihai → Yantai is only 60 km).
        const ea = PROJ.project(v, g.a[0], g.a[1]);
        const eb = PROJ.project(v, g.b[0], g.b[1]);
        const k = clamp(Math.hypot(eb[0] - ea[0], eb[1] - ea[1]) / (sp.w * 1.5), 0.5, 1);
        ctx.save();
        ctx.globalAlpha = alpha * 0.32;
        ctx.filter = 'blur(5px)';
        drawSprite(sp.shadow, s[0] + 3, s[1] + 8 * k, spriteAngle, sp.w * 1.02 * k, sp.h * 1.1 * k, squash);
        ctx.restore();
        drawSprite(sp.sprite, s[0], s[1], spriteAngle, sp.w * k, sp.h * k, squash);
      }
      ctx.restore();
    }

    // ---------- HUD ----------
    function drawHud(st) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(255,255,255,0.95)';
      ctx.shadowBlur = 24;
      ctx.fillStyle = C.ink;
      fitFont(ctx, route.title, 700, 70, 960);
      ctx.fillText(route.title, W / 2, 150);
      ctx.shadowColor = 'transparent';

      const n = tl.legs.length;
      const legNo = st.phase === 'intro' ? 1 : st.legIndex + 1;
      const text = `Leg ${legNo} / ${n}`;
      ctx.font = `600 38px ${FONT}`;
      const tw = ctx.measureText(text).width + 64;
      ctx.fillStyle = 'rgba(21,32,58,0.92)';
      roundRect(ctx, W / 2 - tw / 2, 206, tw, 66, 33);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(text, W / 2, 241);

      // segmented progress, one segment per leg, coloured by mode
      const total = 760;
      const gap = 6;
      const segW = (total - gap * (n - 1)) / n;
      const x0 = W / 2 - total / 2;
      for (let i = 0; i < n; i++) {
        const leg = tl.legs[i];
        let f = 0;
        if (st.phase === 'outro' || i < st.legIndex) f = 1;
        else if (i === st.legIndex && st.phase !== 'intro') f = st.phase === 'travel' ? st.raw : 1;
        const x = x0 + i * (segW + gap);
        ctx.fillStyle = 'rgba(21,32,58,0.12)';
        roundRect(ctx, x, 298, segW, 10, 5);
        ctx.fill();
        if (f > 0) {
          ctx.fillStyle = MODE_STYLE[leg.mode].b;
          roundRect(ctx, x, 298, Math.max(10, segW * f), 10, 5);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // ---------- glass card ----------
    const CARD = { x: 44, y: 1428, w: 992, h: 430, r: 54 };

    function drawGlass() {
      const { x, y, w, h, r } = CARD;
      const sg = scratch.getContext('2d');
      sg.clearRect(0, 0, scratch.width, scratch.height);
      sg.drawImage(canvas, 0, y - 25, W, scratch.height, 0, 0, W, scratch.height);
      ctx.save();
      ctx.shadowColor = 'rgba(28,44,80,0.20)';
      ctx.shadowBlur = 50;
      ctx.shadowOffsetY = 18;
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      roundRect(ctx, x, y, w, h, r);
      ctx.fill();
      ctx.restore();
      ctx.save();
      roundRect(ctx, x, y, w, h, r);
      ctx.clip();
      ctx.filter = 'blur(28px)';
      ctx.drawImage(scratch, 0, y - 25);
      ctx.filter = 'none';
      const sheen = ctx.createLinearGradient(0, y, 0, y + h);
      sheen.addColorStop(0, 'rgba(255,255,255,0.78)');
      sheen.addColorStop(1, 'rgba(255,255,255,0.56)');
      ctx.fillStyle = sheen;
      ctx.fillRect(x, y, w, h);
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 3;
      roundRect(ctx, x + 1.5, y + 1.5, w - 3, h - 3, r);
      ctx.stroke();
      ctx.restore();
    }

    function modeChip(mode, x, y, label, size = 40, h = 72) {
      const style = MODE_STYLE[mode];
      const sp = sprites[mode];
      const iconH = h * 0.62;
      const iconW = Math.min(iconH * (sp.w / sp.h), h * 1.6);
      const ih = iconW * (sp.h / sp.w);
      ctx.font = `600 ${size}px ${FONT}`;
      const tw = ctx.measureText(label).width;
      const w = 26 + iconW + 14 + tw + 30;
      ctx.fillStyle = style.tint;
      roundRect(ctx, x, y, w, h, h / 2);
      ctx.fill();
      ctx.drawImage(sp.sprite, x + 24, y + h / 2 - ih / 2, iconW, ih);
      ctx.fillStyle = style.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + 24 + iconW + 14, y + h / 2 + 2);
      return w;
    }

    function statsRow(km, countries, cities) {
      const y = CARD.y + 300;
      const cols = [
        { x: CARD.x + 64, label: 'ระยะทางสะสม', value: `${fmtKm(km)} km` },
        { x: CARD.x + 560, label: 'ประเทศ', value: String(countries) },
        { x: CARD.x + 780, label: 'เมือง', value: String(cities) },
      ];
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      for (const c of cols) {
        ctx.fillStyle = C.sub;
        ctx.font = `500 32px ${FONT}`;
        ctx.fillText(c.label, c.x, y);
        ctx.fillStyle = C.ink;
        ctx.font = `700 64px ${FONT}`;
        ctx.fillText(c.value, c.x, y + 76);
      }
      ctx.strokeStyle = 'rgba(21,32,58,0.10)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(CARD.x + 64, CARD.y + 248);
      ctx.lineTo(CARD.x + CARD.w - 64, CARD.y + 248);
      ctx.stroke();
    }

    function drawCard(st) {
      drawGlass();
      ctx.save();
      const outroK = st.phase === 'outro' ? smoothstep(tl.outroStart, tl.outroStart + 0.45, st.t) : 0;

      if (outroK < 1) {
        const leg = st.leg;
        const since = st.phase === 'intro' ? st.t : st.t - leg.t0;
        const enter = easeOutCubic(clamp(since / 0.3, 0, 1));
        ctx.globalAlpha = (1 - outroK) * enter;
        const dy = (1 - enter) * 24;
        const style = MODE_STYLE[leg.mode];
        // Line 1: "From → To" (city names only)
        const maxW = CARD.w - 128;
        const arrowW = 70;
        let size = 76;
        let wFrom, wTo;
        do {
          ctx.font = `700 ${size}px ${FONT}`;
          wFrom = ctx.measureText(leg.from.name).width;
          wTo = ctx.measureText(leg.to.name).width;
          size -= 2;
        } while (wFrom + wTo + arrowW + 48 > maxW && size > 40);
        const y1 = CARD.y + 108 + dy;
        ctx.fillStyle = C.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        let x = CARD.x + 64;
        ctx.fillText(leg.from.name, x, y1);
        x += wFrom + 24;
        drawArrow(ctx, x, y1 + 2, arrowW, style.b);
        x += arrowW + 24;
        ctx.fillText(leg.to.name, x, y1);
        // Line 2: mode chip + this leg's distance
        modeChip(leg.mode, CARD.x + 64, CARD.y + 158 + dy, TL.MODES[leg.mode].th);
        ctx.font = `600 36px ${FONT}`;
        ctx.fillStyle = C.sub;
        ctx.textAlign = 'right';
        ctx.fillText(`${fmtKm(leg.km)} km`, CARD.x + CARD.w - 64, CARD.y + 196 + dy);
      }

      if (outroK > 0) {
        ctx.globalAlpha = outroK;
        const dy = (1 - outroK) * 24;
        ctx.fillStyle = C.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = `700 68px ${FONT}`;
        ctx.fillText(`สรุปการเดินทาง · ${tl.legs.length} ช่วง`, CARD.x + 64, CARD.y + 104 + dy);
        const counts = {};
        tl.legs.forEach((l) => (counts[l.mode] = (counts[l.mode] || 0) + 1));
        const entries = Object.entries(counts);
        const withNames = entries.map(([m, n]) => [m, `${TL.MODES[m].th} ${n}`]);
        // Measure on an invisible pass first; fall back to numbers only if names do not fit.
        const measure = (list, size) => {
          ctx.save();
          ctx.globalAlpha = 0;
          const w = list.reduce((sum, [m, label]) => sum + modeChip(m, 0, -500, label, size, 64) + 14, -14);
          ctx.restore();
          return w;
        };
        let list = withNames;
        let size = 32;
        while (measure(list, size) > CARD.w - 128 && size > 24) size -= 2;
        if (measure(list, size) > CARD.w - 128) {
          list = entries.map(([m, n]) => [m, String(n)]);
          size = 36;
        }
        let x = CARD.x + 64;
        for (const [mode, label] of list) x += modeChip(mode, x, CARD.y + 160 + dy, label, size, 64) + 14;
      }

      ctx.globalAlpha = 1;
      statsRow(st.cumKm, st.countries, st.cities);
      ctx.restore();

      ctx.fillStyle = 'rgba(106,116,136,0.75)';
      ctx.font = `500 20px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Map data: Natural Earth', W / 2, 1892);
    }

    // ---------- frame ----------
    function draw(st) {
      const v = PROJ.view({ cx: cam.cx, cy: cam.cy, span: Math.exp(cam.logSpan) });
      ctx.save();
      drawMap(v);
      drawRoutes(st, v);
      drawMarkers(st, v);
      drawVehicle(st, v);
      drawLabels(st, v);
      drawHud(st);
      drawCard(st);
      ctx.restore();
    }

    function renderFrame(i) {
      i = clamp(Math.round(i), 0, totalFrames - 1);
      if (i !== lastFrame + 1) {
        // Camera smoothing is stateful: replay from the start to stay deterministic.
        cam = null;
        for (let k = 0; k < i; k++) stepCamera(k);
      }
      const st = stepCamera(i);
      lastFrame = i;
      draw(st);
      return st;
    }

    return { canvas, fps, width: W, height: H, totalFrames, duration: tl.total, timeline: tl, renderFrame };
  }

  root.RecapRenderer = { createRecap, W, H };
})(window);
