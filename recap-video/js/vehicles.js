// Hand-made 2.5D vehicle illustrations (SVG). Top-down "toy" view with gradient shading.
// Every vehicle points its nose toward +x so the renderer can rotate it to the travel heading.
(function (root) {
  const STROKE = '#93a3b9';

  const plane = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="600" height="600">
  <defs>
    <linearGradient id="pb" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset=".42" stop-color="#f5f8fc"/><stop offset="1" stop-color="#b4c2d6"/>
    </linearGradient>
    <linearGradient id="pwt" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stop-color="#fbfcfe"/><stop offset="1" stop-color="#d3dce8"/>
    </linearGradient>
    <linearGradient id="pwb" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#eef2f8"/><stop offset="1" stop-color="#a9b8cd"/>
    </linearGradient>
    <radialGradient id="pe" cx=".38" cy=".32" r=".85">
      <stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#d6deea"/><stop offset="1" stop-color="#8797ae"/>
    </radialGradient>
    <linearGradient id="pg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#4b6a96"/><stop offset="1" stop-color="#15223a"/>
    </linearGradient>
  </defs>
  <!-- main wings -->
  <path d="M126,92 L86,19 Q82,13 75,14 L66,15 L89,92 Z" fill="url(#pwt)" stroke="${STROKE}" stroke-width="1.3" stroke-linejoin="round"/>
  <path d="M126,108 L86,181 Q82,187 75,186 L66,185 L89,108 Z" fill="url(#pwb)" stroke="${STROKE}" stroke-width="1.3" stroke-linejoin="round"/>
  <path d="M86,19 Q82,13 75,14 L72,21 L84,22 Z" fill="#e63946"/>
  <path d="M86,181 Q82,187 75,186 L72,179 L84,178 Z" fill="#c92f3b"/>
  <!-- engines -->
  <ellipse cx="104" cy="58" rx="14" ry="7" fill="url(#pe)" stroke="#7f90a8" stroke-width="1.2"/>
  <ellipse cx="117" cy="58" rx="2.6" ry="5.6" fill="#26344f"/>
  <ellipse cx="104" cy="142" rx="14" ry="7" fill="url(#pe)" stroke="#7f90a8" stroke-width="1.2"/>
  <ellipse cx="117" cy="142" rx="2.6" ry="5.6" fill="#26344f"/>
  <!-- tail stabilisers -->
  <path d="M47,94 L27,61 Q25,57 21,57 L16,58 L29,94 Z" fill="url(#pwt)" stroke="${STROKE}" stroke-width="1.2" stroke-linejoin="round"/>
  <path d="M47,106 L27,139 Q25,143 21,143 L16,142 L29,106 Z" fill="url(#pwb)" stroke="${STROKE}" stroke-width="1.2" stroke-linejoin="round"/>
  <!-- fuselage -->
  <path d="M193,100 C193,91 181,88 167,88 L42,89 C28,89 16,93 9,100 C16,107 28,111 42,111 L167,112 C181,112 193,109 193,100 Z"
        fill="url(#pb)" stroke="${STROKE}" stroke-width="1.4"/>
  <!-- livery -->
  <rect x="34" y="96.2" width="138" height="3.4" rx="1.7" fill="#2457d6"/>
  <rect x="34" y="100.4" width="138" height="2.4" rx="1.2" fill="#e63946"/>
  <path d="M9,100 L46,97.2 L46,102.8 Z" fill="#2457d6"/>
  <!-- cockpit glass -->
  <path d="M181,94.3 C186,95.8 188.6,98 189,100 C188.6,102 186,104.2 181,105.7 C182.8,102 182.8,98 181,94.3 Z" fill="url(#pg)"/>
  <!-- specular -->
  <path d="M166,91.6 L48,92.6" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" opacity=".95"/>
</svg>`;

  const train = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 90" width="1020" height="270">
  <defs>
    <linearGradient id="tb" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#eef3f9"/><stop offset="1" stop-color="#b2c0d3"/>
    </linearGradient>
    <linearGradient id="tg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#4f7fb3"/><stop offset="1" stop-color="#0f2238"/>
    </linearGradient>
    <linearGradient id="tr" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f3f6fa"/><stop offset="1" stop-color="#cfd9e5"/>
    </linearGradient>
  </defs>
  <path d="M22,24 H236 C284,24 318,34 334,45 C318,56 284,66 236,66 H22 C13,66 8,58 8,45 C8,32 13,24 22,24 Z"
        fill="url(#tb)" stroke="${STROKE}" stroke-width="1.5"/>
  <path d="M20,28.5 H240 C276,28.5 300,33.5 318,41" stroke="#1e9bff" stroke-width="4.2" fill="none" stroke-linecap="round"/>
  <path d="M20,61.5 H240 C276,61.5 300,56.5 318,49" stroke="#1683e0" stroke-width="4.2" fill="none" stroke-linecap="round"/>
  <line x1="100" y1="25" x2="100" y2="65" stroke="#c3cedc" stroke-width="2"/>
  <line x1="176" y1="25" x2="176" y2="65" stroke="#c3cedc" stroke-width="2"/>
  <rect x="34" y="37" width="44" height="16" rx="8" fill="url(#tr)" stroke="#b3c0d1" stroke-width="1.2"/>
  <rect x="114" y="37" width="44" height="16" rx="8" fill="url(#tr)" stroke="#b3c0d1" stroke-width="1.2"/>
  <rect x="190" y="37" width="40" height="16" rx="8" fill="url(#tr)" stroke="#b3c0d1" stroke-width="1.2"/>
  <path d="M136,34 L150,45 L136,56" stroke="#56657b" stroke-width="2.6" fill="none" stroke-linejoin="round"/>
  <path d="M268,32.5 C291,35.5 308,41 315,45 C308,49 291,54.5 268,57.5 C275,50 275,40 268,32.5 Z" fill="url(#tg)"/>
  <path d="M274,36 C286,38 296,41 302,43.5" stroke="#9cc4ee" stroke-width="2" fill="none" stroke-linecap="round" opacity=".8"/>
  <path d="M318,41.5 C326,43 330,44 333.5,45 C330,46 326,47 318,48.5 Z" fill="#1e9bff"/>
  <path d="M26,30 H232" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" opacity=".95"/>
</svg>`;

  const van = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 170 100" width="680" height="400">
  <defs>
    <linearGradient id="vb" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#f1f5f9"/><stop offset="1" stop-color="#bccada"/>
    </linearGradient>
    <linearGradient id="vg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#4be39a"/><stop offset="1" stop-color="#11914f"/>
    </linearGradient>
    <linearGradient id="vw" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#557fae"/><stop offset="1" stop-color="#14263f"/>
    </linearGradient>
  </defs>
  <ellipse cx="116" cy="12" rx="6" ry="4" fill="#1fa463"/>
  <ellipse cx="116" cy="88" rx="6" ry="4" fill="#17864f"/>
  <rect x="10" y="16" width="150" height="68" rx="20" fill="url(#vb)" stroke="${STROKE}" stroke-width="1.5"/>
  <path d="M28,16 H136 V23 H28 Z" fill="url(#vg)"/>
  <path d="M28,77 H136 V84 H28 Z" fill="#159a55"/>
  <path d="M134,17 H142 C153,17 160,25 160,36 V64 C160,75 153,83 142,83 H134 Z" fill="url(#vg)" stroke="#0f7f45" stroke-width="1.2"/>
  <path d="M113,23 L132,26 C134.5,41 134.5,59 132,74 L113,77 C116.5,60 116.5,40 113,23 Z" fill="url(#vw)"/>
  <path d="M118,28 L128,30" stroke="#a8c8ec" stroke-width="2" stroke-linecap="round" opacity=".8"/>
  <rect x="14" y="31" width="8" height="38" rx="3" fill="#2a3b55"/>
  <rect x="28" y="29" width="80" height="42" rx="11" fill="#f9fbfd" stroke="#d0d9e4" stroke-width="1.2"/>
  <line x1="34" y1="35" x2="102" y2="35" stroke="#c5cfdb" stroke-width="2.2" stroke-linecap="round"/>
  <line x1="34" y1="65" x2="102" y2="65" stroke="#c5cfdb" stroke-width="2.2" stroke-linecap="round"/>
  <rect x="155" y="23" width="4" height="11" rx="2" fill="#ffd36b"/>
  <rect x="155" y="66" width="4" height="11" rx="2" fill="#ffd36b"/>
  <path d="M30,20 H132" stroke="#ffffff" stroke-width="2" stroke-linecap="round" opacity=".7"/>
</svg>`;

  // Display size on the 1080×1920 canvas (length along heading × width).
  const VEHICLES = {
    plane: { svg: plane, w: 200, h: 200 },
    hsr: { svg: train, w: 250, h: 66 },
    van: { svg: van, w: 132, h: 78 },
  };

  root.RecapVehicles = VEHICLES;
})(typeof window !== 'undefined' ? window : globalThis);
