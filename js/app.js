(function () {
  'use strict';

  const S = window.TravelStats;
  const STORAGE_KEY = 'travel-recap-trips-v2';
  const TEXTURE_BASE = 'https://cdn.jsdelivr.net/npm/three-globe/example/img/';
  const GROUP_COLORS = ['#ffb347', '#ff6fae', '#4dd0b1', '#b39dff', '#ffd54f', '#4fc3f7', '#8bea7b'];
  const STEP_MS = 3800;
  const FLY_MS = 2200;

  const $ = (id) => document.getElementById(id);
  const els = {
    globe: $('globe'),
    stats: $('stats'),
    timeline: $('timeline'),
    yearFilter: $('yearFilter'),
    playBtn: $('playBtn'),
    addBtn: $('addBtn'),
    exportBtn: $('exportBtn'),
    importInput: $('importInput'),
    resetBtn: $('resetBtn'),
    card: $('card'),
    dialog: $('tripDialog'),
    form: $('tripForm'),
    formError: $('formError'),
    cancelBtn: $('cancelBtn'),
    pickBtn: $('pickBtn'),
    recordBtn: $('recordBtn'),
    modeSelect: $('modeSelect'),
  };

  if (typeof window.Globe !== 'function') {
    $('loadError').classList.remove('hidden');
    return;
  }

  // ---------- State ----------
  let nextId = 1;
  const withId = (t) => ({ ...S.normalizeTrip(t), id: nextId++ });

  let trips = loadTrips();
  let yearFilter = 'all';
  let recap = null; // { index, timer, list, onDone } while playing
  let pickMode = false;
  let overlay = null; // text drawn into exported video frames
  let recording = null; // active RecapRecorder while exporting video

  function loadTrips() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.every((t) => !S.validateTrip(t))) return parsed.map(withId);
      }
    } catch (_) {
      /* fall through to default data */
    }
    return window.SAMPLE_TRIPS.map(withId);
  }

  function saveTrips() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trips.map(stripId)));
    } catch (_) {
      /* storage may be unavailable (private mode); ignore */
    }
  }

  function stripId({ id, visits, ...rest }) {
    return rest;
  }

  function visibleTrips() {
    const list = yearFilter === 'all' ? trips : trips.filter((t) => t.date && t.date.startsWith(yearFilter));
    return S.sortByDate(list);
  }

  // Marker colour: by year when stops are dated, otherwise by country.
  function colorFor(trip) {
    if (trip.date) {
      const years = S.yearsOf(trips);
      return GROUP_COLORS[years.indexOf(trip.date.slice(0, 4)) % GROUP_COLORS.length];
    }
    const countries = [...new Set(trips.map((t) => t.country))];
    return GROUP_COLORS[countries.indexOf(trip.country) % GROUP_COLORS.length];
  }

  // ---------- Helpers ----------
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  function formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso + 'T00:00:00');
    return Number.isNaN(d.getTime())
      ? iso
      : d.toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  const fmtNum = (n, digits = 0) => n.toLocaleString('th-TH', { maximumFractionDigits: digits });
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  function modeText(mode) {
    const m = S.modeInfo(mode);
    return `${m.icon} ${m.label}`;
  }

  // Previous stop of `trip` within the list currently shown / playing.
  function previousOf(trip) {
    const list = recap ? recap.list : visibleTrips();
    const i = list.findIndex((t) => t.id === trip.id);
    return i > 0 ? list[i - 1] : null;
  }

  // Camera target that frames all visible stops.
  function overviewView() {
    const list = visibleTrips();
    if (!list.length) return { lat: 20, lng: 100, altitude: 2.4 };
    const lat = list.reduce((s, t) => s + t.lat, 0) / list.length;
    const lng = list.reduce((s, t) => s + t.lng, 0) / list.length;
    const spread = Math.max(...list.map((t) => S.haversineKm({ lat, lng }, t)));
    return { lat, lng, altitude: clamp(spread / 1800, 1.2, 2.8) };
  }

  // ---------- Globe ----------
  // preserveDrawingBuffer lets the video recorder copy the WebGL canvas each frame.
  const world = window.Globe({ rendererConfig: { antialias: true, alpha: true, preserveDrawingBuffer: true } })(els.globe)
    .globeImageUrl(TEXTURE_BASE + 'earth-blue-marble.jpg')
    .bumpImageUrl(TEXTURE_BASE + 'earth-topology.png')
    .backgroundImageUrl(TEXTURE_BASE + 'night-sky.png')
    .showAtmosphere(true)
    .atmosphereColor('#7ab8ff')
    .atmosphereAltitude(0.2)
    // Points = unique places (a city visited many times gets one taller marker)
    .pointLat('lat')
    .pointLng('lng')
    .pointColor(colorFor)
    .pointAltitude((p) => 0.02 + 0.01 * Math.min(p.visits, 6))
    .pointRadius(0.35)
    .pointLabel(
      (p) =>
        `<div class="globe-label"><b>${escapeHtml(p.city)}</b>, ${escapeHtml(p.country)}<br/>` +
        `<small>แวะ ${p.visits} ครั้ง${p.note ? ' · ' + escapeHtml(p.note) : ''}</small></div>`
    )
    .onPointClick((p) => {
      stopRecap();
      const first = visibleTrips().find((t) => t.city === p.city && t.country === p.country);
      if (first) focusTrip(first);
    })
    // Arcs = legs, coloured by transport mode. Flights arc high; ground legs hug the surface.
    .arcStartLat((l) => l.from.lat)
    .arcStartLng((l) => l.from.lng)
    .arcEndLat((l) => l.to.lat)
    .arcEndLng((l) => l.to.lng)
    .arcColor((l) => S.modeInfo(l.mode).color)
    .arcAltitude((l) => (S.modeInfo(l.mode).ground ? 0.006 : null))
    .arcAltitudeAutoScale(0.35)
    .arcStroke((l) => (S.modeInfo(l.mode).ground ? 0.6 : 0.45))
    .arcDashLength((l) => (S.modeInfo(l.mode).ground ? 0.15 : 0.5))
    .arcDashGap((l) => (S.modeInfo(l.mode).ground ? 0.05 : 0.15))
    .arcDashAnimateTime(2500)
    .arcLabel(
      (l) =>
        `<div class="globe-label">${escapeHtml(l.from.city)} → ${escapeHtml(l.to.city)}<br/>` +
        `<small>${escapeHtml(modeText(l.mode))} · ${fmtNum(l.km)} กม.</small></div>`
    )
    // Rings = pulse on the focused stop
    .ringLat('lat')
    .ringLng('lng')
    .ringColor(() => (t) => `rgba(255, 179, 71, ${1 - t})`)
    .ringMaxRadius(3)
    .ringPropagationSpeed(2)
    .ringRepeatPeriod(900)
    .onGlobeClick(({ lat, lng }) => {
      if (!pickMode) return;
      pickMode = false;
      els.globe.style.cursor = '';
      els.form.lat.value = lat.toFixed(4);
      els.form.lng.value = lng.toFixed(4);
      els.dialog.showModal();
    });

  world.controls().autoRotate = true;
  world.controls().autoRotateSpeed = 0.4;
  world.pointOfView(overviewView());

  function resize() {
    world.width(window.innerWidth).height(window.innerHeight);
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------- Rendering ----------
  function render() {
    const list = visibleTrips();
    world.pointsData(S.uniquePlaces(list));
    if (!recap) world.arcsData(S.buildLegs(list));
    renderStats(list);
    renderTimeline(list);
    renderYearOptions();
  }

  function modeBreakdown(byMode) {
    return Object.entries(byMode)
      .sort((a, b) => b[1].count - a[1].count)
      .map(([mode, m]) => `${modeText(mode)} ${m.count} ช่วง · ${fmtNum(m.km)} กม.`);
  }

  function renderStats(list) {
    const s = S.computeStats(list);
    const longest = s.longestLeg
      ? `${escapeHtml(s.longestLeg.from.city)} → ${escapeHtml(s.longestLeg.to.city)} (${fmtNum(s.longestLeg.km)} กม.)`
      : '-';
    const modes = modeBreakdown(s.byMode).map((line) => `<div>${escapeHtml(line)}</div>`).join('');
    els.stats.innerHTML = `
      <div class="stat"><b>${s.legs}</b><span>ช่วงการเดินทาง</span></div>
      <div class="stat"><b>${s.countries}</b><span>ประเทศ</span></div>
      <div class="stat"><b>${s.cities}</b><span>เมือง</span></div>
      <div class="stat"><b>${fmtNum(s.totalKm)}</b><span>กม. (ระยะเส้นตรง)</span></div>
      <div class="stat wide modes">${modes || '<span>-</span>'}</div>
      <div class="stat wide"><b>${fmtNum(s.earthLaps, 2)} รอบโลก</b><span>ช่วงที่ไกลที่สุด: ${longest}</span></div>`;
  }

  function renderTimeline(list) {
    els.timeline.innerHTML = '';
    if (!list.length) {
      els.timeline.innerHTML = '<li class="date">ยังไม่มีข้อมูล กด “เพิ่มจุดหมาย” เพื่อเริ่มต้น</li>';
      return;
    }
    list.forEach((t, i) => {
      const how = i === 0 ? '📍 จุดเริ่มต้น' : modeText(t.mode);
      const meta = [how, formatDate(t.date)].filter(Boolean).join(' · ');
      const li = document.createElement('li');
      li.dataset.id = t.id;
      li.innerHTML = `
        <span class="dot" style="background:${colorFor(t)}"></span>
        <span><div class="place">${i + 1}. ${escapeHtml(t.city)}, ${escapeHtml(t.country)}</div>
        <div class="date">${escapeHtml(meta)}</div></span>
        <button class="remove" title="ลบจุดนี้" aria-label="ลบ ${escapeHtml(t.city)}">✕</button>`;
      li.addEventListener('click', (e) => {
        if (e.target.closest('.remove')) {
          if (confirm(`ลบจุด ${t.city} (ลำดับที่ ${i + 1}) ใช่ไหม?`)) removeTrip(t.id);
          return;
        }
        stopRecap();
        focusTrip(t);
      });
      els.timeline.appendChild(li);
    });
  }

  function renderYearOptions() {
    const years = S.yearsOf(trips);
    if (yearFilter !== 'all' && !years.includes(yearFilter)) yearFilter = 'all';
    els.yearFilter.innerHTML =
      '<option value="all">ทุกปี</option>' + years.map((y) => `<option value="${y}">${y}</option>`).join('');
    els.yearFilter.value = yearFilter;
    els.yearFilter.hidden = years.length === 0;
  }

  function highlight(trip) {
    els.timeline.querySelectorAll('li').forEach((li) => li.classList.toggle('active', Number(li.dataset.id) === trip?.id));
    const active = els.timeline.querySelector('li.active');
    if (active) active.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function showCard(trip, stepText, prev) {
    const how = prev ? `${modeText(trip.mode)} จาก ${prev.city} · ${fmtNum(S.haversineKm(prev, trip))} กม.` : '📍 จุดเริ่มต้น';
    const date = formatDate(trip.date);
    els.card.innerHTML = `
      ${stepText ? `<div class="step">${escapeHtml(stepText)}</div>` : ''}
      <h3>${escapeHtml(trip.city)}, ${escapeHtml(trip.country)}</h3>
      <div class="step">${escapeHtml(how)}</div>
      ${date ? `<div class="step">${escapeHtml(date)}</div>` : ''}
      ${trip.note ? `<p>${escapeHtml(trip.note)}</p>` : ''}`;
    els.card.classList.remove('hidden');
    overlay = {
      step: stepText,
      title: `${trip.city}, ${trip.country}`,
      sub: [how, date].filter(Boolean).join(' · '),
      note: trip.note,
    };
  }

  function hideCard() {
    els.card.classList.add('hidden');
    overlay = null;
  }

  function focusTrip(trip, stepText) {
    const prev = previousOf(trip);
    // Zoom out for long legs so both ends stay in view; zoom in for short hops.
    const altitude = prev ? clamp(S.haversineKm(prev, trip) / 2500, 0.55, 2) : 1.1;
    world.controls().autoRotate = false;
    world.pointOfView({ lat: trip.lat, lng: trip.lng, altitude }, FLY_MS);
    world.ringsData([trip]);
    highlight(trip);
    showCard(trip, stepText, prev);
  }

  // ---------- Recap playback ----------
  function startRecap(onDone) {
    const list = visibleTrips();
    if (!list.length) return false;
    recap = { index: 0, timer: null, list, onDone };
    els.playBtn.textContent = '⏸ หยุด';
    world.arcsData([]);
    step();
    return true;
  }

  function step() {
    const { list, index } = recap;
    if (index >= list.length) {
      finishRecap();
      return;
    }
    const trip = list[index];
    // Reveal legs progressively so the route draws itself as the recap plays.
    world.arcsData(S.buildLegs(list.slice(0, index + 1)));
    focusTrip(trip, `${index + 1} / ${list.length}`);
    recap.index++;
    recap.timer = setTimeout(step, STEP_MS);
  }

  function finishRecap() {
    const onDone = recap.onDone;
    recap.onDone = null;
    stopRecap();
    const s = S.computeStats(visibleTrips());
    const scope = yearFilter === 'all' ? '' : ' ปี ' + yearFilter;
    const modes = modeBreakdown(s.byMode);
    overlay = {
      step: 'สรุปการเดินทาง' + scope,
      title: `${s.legs} ช่วง · ${s.countries} ประเทศ · ${s.cities} เมือง`,
      sub: `รวม ${fmtNum(s.totalKm)} กม. (${fmtNum(s.earthLaps, 2)} รอบโลก)`,
      note: modes.join('  |  '),
    };
    els.card.innerHTML = `
      <div class="step">${escapeHtml(overlay.step)}</div>
      <h3>${escapeHtml(overlay.title)}</h3>
      <p>${escapeHtml(overlay.sub)}</p>
      ${modes.map((m) => `<p>${escapeHtml(m)}</p>`).join('')}`;
    els.card.classList.remove('hidden');
    world.pointOfView(overviewView(), FLY_MS);
    world.controls().autoRotate = true;
    if (onDone) onDone();
  }

  function stopRecap() {
    if (!recap) return;
    clearTimeout(recap.timer);
    if (recap.onDone) cancelRecording(); // user stopped a recap that was being recorded
    recap = null;
    els.playBtn.textContent = '▶ เล่น Recap';
    world.ringsData([]);
    world.arcsData(S.buildLegs(visibleTrips()));
  }

  // ---------- Data changes ----------
  function addTrip(t) {
    trips.push(withId(t));
    saveTrips();
    render();
  }

  function removeTrip(id) {
    trips = trips.filter((t) => t.id !== id);
    saveTrips();
    world.ringsData([]);
    hideCard();
    render();
  }

  // ---------- Events ----------
  els.modeSelect.innerHTML =
    '<option value="">ไม่ระบุ</option>' +
    Object.entries(S.MODES).map(([k, m]) => `<option value="${k}">${m.icon} ${m.label}</option>`).join('');

  els.playBtn.addEventListener('click', () => (recap ? stopRecap() : startRecap()));

  els.yearFilter.addEventListener('change', () => {
    stopRecap();
    yearFilter = els.yearFilter.value;
    hideCard();
    world.ringsData([]);
    render();
    world.pointOfView(overviewView(), FLY_MS);
  });

  els.addBtn.addEventListener('click', () => {
    stopRecap();
    els.form.reset();
    els.modeSelect.value = 'plane';
    els.formError.textContent = '';
    els.dialog.showModal();
  });

  els.cancelBtn.addEventListener('click', () => els.dialog.close());

  els.pickBtn.addEventListener('click', () => {
    pickMode = true;
    els.dialog.close();
    els.globe.style.cursor = 'crosshair';
    els.card.innerHTML = '<h3>📍 คลิกบนลูกโลก</h3><p>เลือกตำแหน่งของจุดหมายนี้</p>';
    els.card.classList.remove('hidden');
  });

  els.form.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(els.form));
    const err = S.validateTrip(data);
    if (err) {
      els.formError.textContent = err;
      return;
    }
    els.dialog.close();
    addTrip(data);
    focusTrip(trips[trips.length - 1]);
  });

  els.exportBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(S.sortByDate(trips).map(stripId), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'my-trips.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  els.importInput.addEventListener('change', async () => {
    const file = els.importInput.files[0];
    els.importInput.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) throw new Error('ไฟล์ต้องเป็น array ของจุดหมาย');
      parsed.forEach((t, i) => {
        const err = S.validateTrip(t);
        if (err) throw new Error(`รายการที่ ${i + 1}: ${err}`);
      });
      stopRecap();
      trips = parsed.map(withId);
      saveTrips();
      render();
      world.pointOfView(overviewView(), FLY_MS);
    } catch (err) {
      alert('นำเข้าไม่สำเร็จ: ' + err.message);
    }
  });

  els.resetBtn.addEventListener('click', () => {
    if (!confirm('แทนที่ข้อมูลทั้งหมดด้วยเส้นทางเริ่มต้น?')) return;
    stopRecap();
    trips = window.SAMPLE_TRIPS.map(withId);
    saveTrips();
    render();
  });

  // ---------- Video export ----------
  const RECORD_LABEL = '🎬 บันทึกวิดีโอ';
  const OUTRO_MS = 4000; // keep the summary card on screen at the end of the video

  els.recordBtn.addEventListener('click', () => (recording ? cancelRecording() : startRecording()));

  function startRecording() {
    if (!visibleTrips().length) return;
    stopRecap();
    try {
      recording = window.RecapRecorder.createRecorder({
        sourceCanvas: () => els.globe.querySelector('canvas'),
        getOverlay: () => overlay,
      });
    } catch (err) {
      alert(err.message);
      return;
    }
    document.body.classList.add('is-recording');
    els.recordBtn.textContent = '⏹ ยกเลิกการบันทึก';
    els.playBtn.disabled = true;
    hideCard();
    // Start from the overview, then run the normal recap while recording.
    world.pointOfView(overviewView(), 0);
    recording.start();
    setTimeout(() => {
      if (!recording) return;
      startRecap(() => setTimeout(finishRecording, OUTRO_MS));
    }, 1000);
  }

  async function finishRecording() {
    if (!recording) return;
    const rec = recording;
    recording = null;
    resetRecordUi();
    const { blob, filename } = await rec.stop();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    if (filename.endsWith('.webm')) {
      alert('เบราว์เซอร์นี้บันทึก MP4 ไม่ได้ จึงบันทึกเป็น WebM แทน (ใช้ Chrome/Edge เวอร์ชันใหม่หรือ Safari เพื่อได้ MP4)');
    }
  }

  function cancelRecording() {
    if (!recording) return;
    recording.cancel();
    recording = null;
    resetRecordUi();
    stopRecap();
  }

  function resetRecordUi() {
    document.body.classList.remove('is-recording');
    els.recordBtn.textContent = RECORD_LABEL;
    els.playBtn.disabled = false;
  }

  render();
})();
