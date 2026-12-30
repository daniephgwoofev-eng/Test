// Web-Mercator ground plane + tilted perspective camera. Pure math (browser: window.RecapCamera, Node: require).
(function (root) {
  const R = 6371; // km, so Mercator units are "km at the equator"

  function merc(lng, lat) {
    const φ = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
    return [(R * lng * Math.PI) / 180, R * Math.log(Math.tan(Math.PI / 4 + φ / 2))];
  }

  /**
   * Camera looks at ground point (cx, cy) from the south, tilted `pitch` from straight down.
   * `span` = width of ground (Mercator km) visible across the screen at the look-at point.
   * The look-at point is drawn at (width / 2, anchorY).
   */
  function createProjector({ width, height, focal, pitchDeg, anchorY }) {
    const p = (pitchDeg * Math.PI) / 180;
    const sinp = Math.sin(p);
    const cosp = Math.cos(p);

    function view(cam) {
      const scale = width / cam.span; // px per km at the look-at point
      const D = focal / scale; // camera distance
      return { ...cam, scale, D, zNear: D * 0.05 };
    }

    // Ground point (x, y in Mercator km) with height h (km) -> screen [sx, sy, depth].
    function project(v, x, y, h = 0) {
      const X = x - v.cx;
      const Y = y - v.cy;
      const z = Math.max(v.zNear, v.D + Y * sinp - h * cosp);
      return [width / 2 + (focal * X) / z, anchorY - (focal * (Y * cosp + h * sinp)) / z, z];
    }

    // Rough ground-space bounds of what is on screen, for culling.
    function bounds(v) {
      return { x0: v.cx - 3.2 * v.span, x1: v.cx + 3.2 * v.span, y0: v.cy - 1.4 * v.span, y1: v.cy + 3.6 * v.span };
    }

    return { width, height, focal, anchorY, pitch: p, view, project, bounds };
  }

  // Frame-rate independent exponential smoothing.
  function smooth(current, target, dt, tau) {
    return current + (target - current) * (1 - Math.exp(-dt / tau));
  }

  const api = { R, merc, createProjector, smooth };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RecapCamera = api;
})(typeof window !== 'undefined' ? window : globalThis);
