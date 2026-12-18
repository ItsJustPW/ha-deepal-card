/* Deepal live map and trips card. Reads location history from Home Assistant on demand and stores nothing itself. */
(() => {
const LEAFLET = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/";
const IMG_CDN = "https://cdn.jsdelivr.net/gh/ItsJustPW/ha-deepal-card@main/dist/";
const MAX_DAYS = 31;
/* OpenStreetMap's tile policy needs the exact address below, a Referer and visible attribution.
   Home Assistant stops browsers sending a Referer to other sites, so each tile request asks for the site origin to be sent. */
const REF = "strict-origin-when-cross-origin";
const OSM_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTR = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const tileUrl = (u) => (typeof u === "string" && /^https:\/\//.test(u.trim()) && ["{z}", "{x}", "{y}"].every((k) => u.includes(k)) ? u.trim() : null);
/* Street and Dark come from OpenStreetMap unless the card is given its own map addresses. */
function buildLayers(cfg) {
  const street = tileUrl(cfg.tile_url), dark = tileUrl(cfg.tile_url_dark);
  const attr = street || dark ? esc(cfg.tile_attribution || "") : OSM_ATTR;
  const base = { maxZoom: 19, referrerPolicy: REF };
  return {
    street: { name: "Street", url: street || OSM_URL, opts: { ...base, attribution: street ? attr : OSM_ATTR } },
    dark: dark ? { name: "Dark", url: dark, opts: { ...base, attribution: attr } }
      : { name: "Dark", url: street || OSM_URL, opts: { ...base, attribution: street ? attr : OSM_ATTR, className: "darktiles" } },
    satellite: { name: "Satellite", url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", opts: { maxZoom: 19, attribution: "© Esri" } },
  };
}
let leafletPromise;
const loadLeaflet = () => leafletPromise || (leafletPromise = new Promise((res, rej) => {
  if (window.L && window.L.map) return res(window.L);
  const s = document.createElement("script"); s.src = LEAFLET + "leaflet.js";
  s.onload = () => res(window.L); s.onerror = () => rej(new Error("Map library failed to load")); document.head.appendChild(s);
}));

const R = 6371000, rad = (d) => d * Math.PI / 180;
const dist = (a, b) => { // metres
  const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const bearing = (a, b) => {
  const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
  const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
};
/* The car reports a compass heading while it moves and exactly 0 when it is stopped, so 0 means "not known". */
const realHeading = (h) => (typeof h === "number" && Number.isFinite(h) && h > 0 && h <= 360 ? h : null);
const mixHeading = (a, b, k) => (a == null ? b : b == null ? a : (a + (((b - a + 540) % 360) - 180) * k + 360) % 360); // the short way round
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const miles = (m) => m / 1609.344;
const fmtDur = (ms) => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const fmtTime = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const dayLabel = (t) => {
  const d = new Date(t), now = new Date(), y = new Date(now.getTime() - 864e5);
  if (dayKey(d) === dayKey(now)) return "Today";
  if (dayKey(d) === dayKey(y)) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" });
};

const MAX_SPEED = 70; // metres per second, about 155 mph
const gpsTime = (a, fallback) => { // the car's own fix time, used to judge speed between fixes
  const g = a && a.gps_time ? Date.parse(String(a.gps_time).replace(" ", "T") + "Z") : NaN;
  return Number.isFinite(g) ? g : fallback;
};
/* Drops any fix the car could not have reached from the last trusted one, then waits for the next.
   If rejected fixes keep agreeing with each other for two minutes they are taken as the truth. */
/* The car's cloud service sometimes reports a fix with the longitude exactly two thirds of a degree east of the truth
   (seen on about half of the fixes when it is asked for fresh data every few seconds). Such a fix is otherwise good,
   so it is put back where it belongs instead of being thrown away. */
const LON_SLIP = 2 / 3;
const unslip = (f) => ({ ...f, p: [f.p[0], f.p[1] - LON_SLIP] });
class Gate {
  constructor() { this.good = null; this.pend = []; this.unsure = []; }
  ok(a, b) { return dist(a.p, b.p) / Math.max(Math.abs(b.gt - a.gt) / 1000, 1) <= MAX_SPEED; }
  take(f) { this.good = f; this.pend = []; if (this.unsure && this.unsure.push(f) > 400) this.unsure = null; return [f]; }
  push(f) { // returns the fixes to accept now: usually one, none when the fix is rejected
    const valid = Number.isFinite(f.p[0]) && Number.isFinite(f.p[1]) && Math.abs(f.p[0]) <= 90 && Math.abs(f.p[1]) <= 180 && !(f.p[0] === 0 && f.p[1] === 0);
    if (!valid) return [];
    if (!this.good) return this.take(f);
    if (Math.abs(f.gt - this.good.gt) > 120000) {
      // after a silence a slip cannot be told from a real move, so the fix is taken as it comes and what follows is watched
      if (this.ok(this.good, f)) { this.unsure = []; return this.take(f); }
    } else {
      if (this.ok(this.good, f)) return this.take(f);
      const fixed = unslip(f);
      // a slipped fix (the jump is impossible, the corrected position is not): use the corrected position
      if (this.ok(this.good, fixed)) { this.unsure = null; return this.take(fixed); }
      // this fix only makes sense if everything trusted since the last silence was slipped: move those back and carry on from here
      if (this.unsure && this.ok(unslip(this.good), f)) {
        for (const u of this.unsure) u.p = [u.p[0], u.p[1] - LON_SLIP];
        this.unsure = null; this.rebased = true; return this.take(f);
      }
    }
    if (this.pend.length && !this.ok(this.pend[this.pend.length - 1], f)) this.pend = [];
    this.pend.push(f);
    if (this.pend.length >= 3 && f.gt - this.pend[0].gt >= 120000) { const out = this.pend; this.pend = []; this.good = f; return out; }
    return [];
  }
}

/* Road snapping. Sends the trip's coordinates to a routing service and gets back a line that follows the roads. */
const pathCum = (line) => { const cum = [0]; for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + dist(line[i - 1], line[i])); return cum; };
const MATCH_MAX = 10, ROUTE_MAX = 50;
/* how far a point is from the nearest part of a path of fixes, in metres */
function offPath(q, pts) {
  const cl = Math.cos(rad(q[0])); let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i].p, b = pts[i + 1].p, ax = (a[1] - q[1]) * cl, ay = a[0] - q[0], dx = (b[1] - q[1]) * cl - ax, dy = b[0] - q[0] - ay;
    const l2 = dx * dx + dy * dy, u = l2 ? Math.min(Math.max(-(ax * dx + ay * dy) / l2, 0), 1) : 0, ex = ax + dx * u, ey = ay + dy * u;
    best = Math.min(best, ex * ex + ey * ey);
  }
  return Math.sqrt(best) * rad(1) * R;
}
async function snapToRoads(pts, base) {
  // the public service matches at most 10 points to roads in one request; longer trips are routed through up to 50 of their fixes
  const n = pts.length, max = n <= MATCH_MAX ? MATCH_MAX : ROUTE_MAX; let use = pts;
  if (n > max) { use = []; for (let i = 0; i < max; i++) use.push(pts[Math.round(i * (n - 1) / (max - 1))]); }
  let raw = 0; for (let i = 1; i < use.length; i++) raw += dist(use[i - 1].p, use[i].p);
  const spacing = raw / (use.length - 1);
  const coords = use.map((x) => `${x.p[1].toFixed(6)},${x.p[0].toFixed(6)}`).join(";");
  let ts = 0; const stamps = use.map((x) => (ts = Math.max(ts + 1, Math.round(x.t / 1000)))).join(";");
  // close fixes are matched to the roads they sit on; sparse ones are joined by the driving route between them
  for (const svc of spacing <= 250 && use.length <= MATCH_MAX ? ["match", "route"] : ["route"]) {
    try {
      let url = `${base}/${svc}/v1/driving/${coords}?overview=full&geometries=geojson`;
      if (svc === "match") url += `&tidy=true&gaps=ignore&radiuses=${use.map(() => 35).join(";")}&timestamps=${stamps}`;
      const r = await fetch(url); if (!r.ok) continue;
      const j = await r.json(); if (j.code !== "Ok") continue;
      const line = [];
      for (const m of svc === "match" ? j.matchings : j.routes.slice(0, 1)) for (const c of m.geometry.coordinates) line.push([c[1], c[0]]);
      if (line.length < 2) continue;
      const cum = pathCum(line), len = cum[cum.length - 1];
      // protection: a snapped line that is far longer or shorter than the fixes, or starts or ends elsewhere, is not trusted
      if (len < raw * 0.85 || len > raw * (svc === "match" ? 1.5 : 2) + Math.min(200, raw * 0.3)) continue;
      const near = Math.max(80, spacing * 0.75);
      if (dist(line[0], use[0].p) > near || dist(line[line.length - 1], use[use.length - 1].p) > near) continue;
      // and it must stay beside the fixes all the way: no loops round the block the car never drove
      if (line.some((q) => offPath(q, use) > Math.max(150, spacing * 0.75))) continue;
      return { line, cum, len };
    } catch (e) { /* try the next method, then fall back to straight lines */ }
  }
  return null;
}
/* how far along the snapped line each fix sits, never going backwards */
function alongPath(line, cum, pts) {
  const at = []; let seg = 0, dPrev = 0;
  for (let k = 0; k < pts.length; k++) {
    const q = pts[k].p, cl = Math.cos(rad(q[0])), limit = dPrev + (k ? dist(pts[k - 1].p, q) : 0) * 3 + 400;
    let best = Infinity, bd = dPrev, bs = seg;
    for (let i = seg; i < line.length - 1 && cum[i] <= limit; i++) {
      const ax = (line[i][1] - q[1]) * cl, ay = line[i][0] - q[0], dx = (line[i + 1][1] - q[1]) * cl - ax, dy = line[i + 1][0] - q[0] - ay;
      const l2 = dx * dx + dy * dy, u = l2 ? Math.min(Math.max(-(ax * dx + ay * dy) / l2, 0), 1) : 0;
      const ex = ax + dx * u, ey = ay + dy * u, e = ex * ex + ey * ey;
      if (e < best) { best = e; bd = cum[i] + (cum[i + 1] - cum[i]) * u; bs = i; }
    }
    dPrev = Math.max(dPrev, bd); seg = bs; at.push(dPrev);
  }
  at[0] = 0; at[at.length - 1] = cum[cum.length - 1];
  return at;
}
function pointAt(line, cum, d) {
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= d) lo = mid; else hi = mid; }
  const span = cum[hi] - cum[lo], k = span ? Math.min(Math.max((d - cum[lo]) / span, 0), 1) : 0;
  return { p: lerp(line[lo], line[hi], k), brg: span > 1 ? bearing(line[lo], line[hi]) : null };
}

/* Split a list of {t, p:[lat,lon]} into trips: runs of movement with no pause longer than 5 minutes. */
function findTrips(points) {
  const trips = []; let cur = null, lastMove = 0;
  for (let i = 1; i < points.length; i++) {
    let a = points[i - 1]; const b = points[i], d = dist(a.p, b.p);
    // a long silence means the car was parked at a: close the trip and time the next one from when it left
    if (b.t - a.t > 5 * 60000) {
      if (cur) { trips.push(cur); cur = null; }
      a = { p: a.p, t: Math.max(a.t2 || a.t, b.t - 90000) };
    }
    const dt = b.t - a.t;
    const moving = d >= 25 && dt > 0 && d / (dt / 1000) < MAX_SPEED; // ignore jumps no car could make
    if (moving) {
      if (!cur) cur = { pts: [a], dist: 0 };
      cur.pts.push(b); cur.dist += d; lastMove = b.t;
    } else if (cur && b.t - lastMove > 5 * 60000) { trips.push(cur); cur = null; }
  }
  if (cur) trips.push(cur);
  // a real trip gets somewhere: this drops GPS wander around a parked car
  return trips.filter((t) => t.dist > 300 && t.pts.length > 2 && t.pts.some((x) => dist(t.pts[0].p, x.p) > 200)).map((t) => {
    const start = t.pts[0].t, end = t.pts[t.pts.length - 1].t;
    let acc = 0; const cum = [0];
    for (let i = 1; i < t.pts.length; i++) { acc += dist(t.pts[i - 1].p, t.pts[i].p); cum.push(acc); }
    return { pts: t.pts, cum, dist: acc, start, end, dur: end - start };
  }).reverse();
}

const STYLE = `
:host{display:block}
ha-card{display:block;overflow:hidden;border-radius:22px;border:1px solid rgba(255,255,255,.08);background:#17181c;color:#fff;
  font-family:var(--paper-font-body1_-_font-family,system-ui,sans-serif);container-type:inline-size}
.mapwrap{position:relative}
#map{width:100%;background:#101114;z-index:0}
.leaflet-container{font:inherit;background:#101114}
.darktiles{filter:invert(1) hue-rotate(180deg) brightness(.92) contrast(.88) saturate(.6)}
.leaflet-control-attribution{background:rgba(0,0,0,.45)!important;color:rgba(255,255,255,.6)!important;font-size:10px!important}
.leaflet-control-attribution a{color:inherit!important}
.car{transition:transform .8s ease;transform-origin:50% 50%;width:100%;height:100%;display:block;
  filter:drop-shadow(0 3px 5px rgba(0,0,0,.6))}
.halo{position:absolute;inset:-30%;border-radius:50%;background:radial-gradient(circle,rgba(244,96,30,.45),rgba(244,96,30,0) 65%);animation:halo 2.4s ease-out infinite}
@keyframes halo{0%{transform:scale(.6);opacity:.9}100%{transform:scale(1.5);opacity:0}}
.caricon{position:relative}
.ctl{position:absolute;z-index:500;display:flex;gap:6px}
.ctl.tl{top:10px;left:10px}.ctl.tr{top:10px;right:10px;flex-direction:column}
.pill{display:flex;background:rgba(18,19,23,.82);border:1px solid rgba(255,255,255,.14);border-radius:999px;padding:3px;
  backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
.pill button{all:unset;cursor:pointer;font-size:12px;font-weight:600;padding:5px 10px;border-radius:999px;color:rgba(255,255,255,.75);transition:background .25s,color .25s}
.pill button.on{background:#F4601E;color:#fff}
.round{all:unset;cursor:pointer;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:rgba(18,19,23,.82);
  border:1px solid rgba(255,255,255,.14);color:#fff;--mdc-icon-size:18px;transition:border-color .25s,color .25s}
.round.on{border-color:#F4601E;color:#FFB37A}
.status{position:absolute;z-index:500;left:10px;bottom:10px;background:rgba(18,19,23,.82);border:1px solid rgba(255,255,255,.14);
  border-radius:12px;padding:6px 10px;font-size:12px;font-weight:600;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
.status small{display:block;font-weight:500;color:rgba(255,255,255,.65);font-size:11px}
.panel{padding:12px 14px 14px}
.scrub{display:none;padding:10px 14px 4px;border-bottom:1px solid rgba(255,255,255,.07)}
.scrub.on{display:block;animation:rise .35s ease-out both}
@keyframes rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.scrub .row{display:flex;align-items:center;gap:10px}
.scrub .meta{display:flex;justify-content:space-between;font-size:12px;color:rgba(255,255,255,.7);margin-top:2px}
.scrub .meta b{color:#fff;font-size:14px}
.play{all:unset;cursor:pointer;width:38px;height:38px;border-radius:50%;background:#F4601E;display:grid;place-items:center;flex:none;--mdc-icon-size:22px}
input[type=range]{flex:1;appearance:none;-webkit-appearance:none;height:28px;background:transparent;margin:0}
input[type=range]::-webkit-slider-runnable-track{height:6px;border-radius:3px;background:linear-gradient(90deg,#F4601E var(--p,0%),rgba(255,255,255,.16) var(--p,0%))}
input[type=range]::-moz-range-track{height:6px;border-radius:3px;background:rgba(255,255,255,.16)}
input[type=range]::-moz-range-progress{height:6px;border-radius:3px;background:#F4601E}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:20px;height:20px;border-radius:50%;background:#fff;margin-top:-7px;box-shadow:0 2px 6px rgba(0,0,0,.5)}
input[type=range]::-moz-range-thumb{width:20px;height:20px;border:0;border-radius:50%;background:#fff}
.filters{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}
.sum{font-size:12px;color:rgba(255,255,255,.65)}
.day{font-size:12px;font-weight:700;color:rgba(255,255,255,.6);text-transform:uppercase;letter-spacing:.06em;margin:12px 2px 6px;display:flex;justify-content:space-between}
.trip{all:unset;box-sizing:border-box;cursor:pointer;display:flex;align-items:center;gap:12px;width:100%;padding:10px 12px;margin-bottom:6px;border-radius:14px;
  background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.07);transition:background .25s,border-color .25s,transform .15s}
.trip:active{transform:scale(.985)}
.trip.on{background:rgba(244,96,30,.16);border-color:rgba(244,96,30,.7)}
.trip .dot{width:34px;height:34px;border-radius:50%;background:rgba(244,96,30,.18);color:#FFB37A;display:grid;place-items:center;flex:none;--mdc-icon-size:18px}
.trip .a{flex:1;min-width:0}.trip .a b{display:block;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.trip .a span{font-size:12px;color:rgba(255,255,255,.65)}
.trip .b{text-align:right;font-size:13px;font-weight:700}.trip .b span{display:block;font-size:11px;font-weight:500;color:rgba(255,255,255,.6)}
.empty{padding:18px 4px;text-align:center;color:rgba(255,255,255,.6);font-size:13px}
.list{max-height:46vh;overflow:auto;-webkit-overflow-scrolling:touch}
`;

class DeepalMapCard extends HTMLElement {
  setConfig(config) {
    this._config = { entity: "device_tracker.outside_deepal_location", mode: "live", height: null, image_path: "/local/community/ha-deepal-card/",
      exterior_color: "sunset_orange", interior_color: "orange", snap_to_roads: true, routing_url: "https://router.project-osrm.org", ...(config || {}) };
    this._config.routing_url = String(this._config.routing_url || "").replace(/\/+$/, "");
    const C = window.DeepalCardColours || { EXTERIORS: { sunset_orange: 1 }, INTERIORS: { orange: 1 } };
    if (!C.EXTERIORS[this._config.exterior_color]) this._config.exterior_color = "sunset_orange";
    if (!C.INTERIORS[this._config.interior_color]) this._config.interior_color = "orange";
    this._markerFile = `car_top_${this._config.exterior_color}_${this._config.interior_color}.png`;
    this._layer = "dark"; this._follow = true; this._range = "week";
    try { this._layer = localStorage.getItem("deepal-map-layer") || "dark"; } catch (e) { /* storage can be unavailable */ }
    this._layers = buildLayers(this._config);
    if (!this._layers[this._layer]) this._layer = "dark";
  }
  getCardSize() { return this._config.mode === "trips" ? 10 : 5; }
  getGridOptions() { return { columns: "full", rows: "auto" }; }
  static getStubConfig() { return { mode: "live" }; }
  static getConfigForm() {
    const C = window.DeepalCardColours;
    return {
      schema: [
        { name: "entity", selector: { entity: { domain: "device_tracker" } } },
        { name: "mode", selector: { select: { mode: "dropdown", options: [{ value: "live", label: "Live map" }, { value: "trips", label: "Live map with trips and timeline" }] } } },
        { name: "exterior_color", selector: { select: { mode: "dropdown", options: C.colourOptions(C.EXTERIORS) } } },
        { name: "interior_color", selector: { select: { mode: "dropdown", options: C.colourOptions(C.INTERIORS) } } },
        { name: "snap_to_roads", selector: { boolean: {} } },
        { name: "tile_url", selector: { text: {} } },
        { name: "tile_url_dark", selector: { text: {} } },
        { name: "tile_attribution", selector: { text: {} } },
      ],
      computeLabel: (f) => ({ entity: "Car location", mode: "Layout", exterior_color: "Exterior colour", interior_color: "Interior colour", snap_to_roads: "Snap trips to roads",
        tile_url: "Custom street map address (optional)", tile_url_dark: "Custom dark map address (optional)", tile_attribution: "Custom map credit" }[f.name] || f.name),
      computeHelper: (f) => ({ snap_to_roads: "Sends a trip's coordinates to the routing service when you open it",
        tile_url: "Leave empty to use OpenStreetMap. Must start with https:// and contain {z}, {x} and {y}",
        tile_attribution: "The credit your map provider asks you to show" }[f.name]),
    };
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    if (!this._built) { this._built = true; this._build(); }
    this._onState();
  }
  disconnectedCallback() { cancelAnimationFrame(this._raf); cancelAnimationFrame(this._playRaf); }
  connectedCallback() { if (this._map) setTimeout(() => this._map.invalidateSize(), 60); }

  _pos() {
    const st = this._hass.states[this._config.entity];
    if (!st || st.attributes.latitude == null) return null;
    const t = Date.parse(st.last_updated) || Date.now();
    return { p: [st.attributes.latitude, st.attributes.longitude], t, gt: gpsTime(st.attributes, t), state: st.state, heading: st.attributes.heading };
  }

  async _build() {
    const trips = this._config.mode === "trips";
    const h = this._config.height || (trips ? "46vh" : "240px");
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = `<link rel="stylesheet" href="${LEAFLET}leaflet.css"><style>${STYLE}</style><ha-card>
      <div class="mapwrap"><div id="map" style="height:${h}"></div>
        <div class="ctl tl"><div class="pill" id="layers">${Object.entries(this._layers).map(([k, v]) => `<button data-l="${k}">${v.name}</button>`).join("")}</div></div>
        <div class="ctl tr"><button class="round on" id="follow" title="Follow the car"><ha-icon icon="mdi:crosshairs-gps"></ha-icon></button></div>
        <div class="status" id="status"></div></div>
      ${trips ? `<div class="scrub" id="scrub"><div class="row"><button class="play" id="play"><ha-icon icon="mdi:play"></ha-icon></button>
        <input type="range" id="slider" min="0" max="1000" value="0"></div>
        <div class="meta"><b id="stime"></b><span id="sinfo"></span></div></div>
      <div class="panel"><div class="filters"><div class="pill" id="ranges"><button data-r="day">Day</button><button data-r="week">Week</button><button data-r="month">Month</button></div>
        <div class="sum" id="sum"></div></div><div class="list" id="list"><div class="empty">Loading trips…</div></div></div>` : ""}
      </ha-card>`;
    this._$ = (id) => root.getElementById(id);
    let L;
    try { L = await loadLeaflet(); } catch (e) { this._$("status").textContent = "Map could not load. Check the internet connection."; return; }
    this._L = L;
    this._gate = new Gate();
    let pos = this._pos(); if (pos && !this._gate.push(pos).length) pos = null;
    if (pos) { this._lastKey = `${pos.gt}|${pos.p[0]}|${pos.p[1]}`; this._fix = pos.p; }
    const map = this._map = L.map(this._$("map"), { zoomControl: false, attributionControl: true, zoomSnap: 0.25 })
      .setView(pos ? pos.p : [54, -2], pos ? 16 : 6);
    this._setLayer(this._layer);
    const img = this._config.image_path + this._markerFile;
    const icon = L.divIcon({ className: "", iconSize: [34, 68], iconAnchor: [17, 34],
      html: `<div class="caricon" style="width:34px;height:68px"><div class="halo"></div><img class="car" src="${img}" onerror="if(!this.dataset.f){this.dataset.f=1;this.src='${IMG_CDN}${this._markerFile}'}"></div>` });
    this._marker = L.marker(pos ? pos.p : [54, -2], { icon, interactive: false, zIndexOffset: 1000 }).addTo(map);
    this._cur = pos ? pos.p : null; this._lastT = pos ? pos.t : 0; this._heading = (pos && realHeading(pos.heading)) || 0;
    this._rotate(this._heading, true);
    this._trail = L.polyline([], { color: "#F4601E", weight: 4, opacity: 0.85, lineCap: "round" }).addTo(map);
    map.on("dragstart", () => this._setFollow(false));
    this._$("layers").addEventListener("click", (e) => { const k = e.target.dataset.l; if (k) this._setLayer(k); });
    this._$("follow").addEventListener("click", () => { this._selectTrip(null); this._setFollow(true); });
    new ResizeObserver(() => map.invalidateSize()).observe(this._$("map"));
    if (trips) {
      this._$("ranges").addEventListener("click", (e) => { const r = e.target.dataset.r; if (r) { this._range = r; this._renderList(); } });
      this._$("slider").addEventListener("input", (e) => { this._stopPlay(); this._scrubTo(e.target.value / 1000); });
      this._$("play").addEventListener("click", () => (this._playing ? this._stopPlay() : this._startPlay()));
      this._$("list").addEventListener("click", (e) => { const b = e.target.closest(".trip"); if (b) this._selectTrip(this._trips[+b.dataset.i]); });
    }
    this._ready = true;
    this._onState();
    this._loadHistory();
  }

  _setLayer(k) {
    const L = this._L; this._layer = k;
    if (this._tiles) this._map.removeLayer(this._tiles);
    this._tiles = L.tileLayer(this._layers[k].url, this._layers[k].opts).addTo(this._map);
    this.shadowRoot.querySelectorAll("#layers button").forEach((b) => b.classList.toggle("on", b.dataset.l === k));
    try { localStorage.setItem("deepal-map-layer", k); } catch (e) { /* ignore */ }
  }
  _setFollow(on) {
    this._follow = on; this._$("follow").classList.toggle("on", on);
    if (on && this._cur) this._map.flyTo(this._cur, Math.max(this._map.getZoom(), 15), { duration: 0.8 });
  }
  _rotate(deg, instant) {
    const el = this._marker && this._marker.getElement() && this._marker.getElement().querySelector(".car");
    if (!el) return;
    // take the short way round so the car never spins through 300 degrees
    const prev = this._rot == null ? deg : this._rot; let d = ((deg - prev + 540) % 360) - 180;
    this._rot = prev + d; el.style.transition = instant ? "none" : ""; el.style.transform = `rotate(${this._rot}deg)`;
  }

  /* live position: glide from the last fix to the new one instead of jumping */
  _onState() {
    if (!this._ready) return;
    const pos = this._pos(); if (!pos) { if (!this._cur) this._$("status").textContent = "No location yet"; return; }
    const key = `${pos.gt}|${pos.p[0]}|${pos.p[1]}`; // judge each distinct fix once
    if (key !== this._lastKey) {
      this._lastKey = key; const got = this._gate.push(pos);
      this._trusted = got.length > 0; if (got.length) this._fix = got[got.length - 1].p;
      if (this._gate.rebased) { this._gate.rebased = false; this._cur = null; this._tail = []; } // the starting position was a slipped one: start again from the true one
    }
    if (this._trusted === false) { this._lastT = pos.t; return; } // not a believable position: keep the last good one and wait for the next
    if (this._fix) pos.p = this._fix;
    const st = this._$("status"); const zone = pos.state === "not_home" ? "Away" : pos.state.replace(/_/g, " ");
    const html = `${zone.charAt(0).toUpperCase() + zone.slice(1)}<small>Updated ${fmtTime(pos.t)}</small>`;
    if (!this._selected && st.dataset.h !== html) { st.dataset.h = html; st.innerHTML = html; }
    if (this._selected) return; // viewing a past trip, leave the marker alone
    if (!this._cur) { this._cur = pos.p; this._marker.setLatLng(pos.p); this._lastT = pos.t; return; }
    if (pos.t === this._lastT) return;
    const from = this._marker.getLatLng(), a = [from.lat, from.lng], d = dist(a, pos.p);
    const gap = Math.min(Math.max(pos.t - this._lastT, 1500), 60000); this._lastT = pos.t;
    if (d < 4) return;
    // face the way the car says it is pointing; without that, only trust a move big enough not to be GPS wander
    const h = realHeading(pos.heading) ?? (d >= 25 ? bearing(a, pos.p) : null);
    if (h != null) { this._heading = h; this._rotate(h); }
    this._glide(a, pos.p, d > 3000 ? 1200 : gap);
    this._liveAdd(a, pos.p, pos.t);
    this._cur = pos.p;
  }
  /* Today's trail. The newest stretch is drawn straight between fixes, then swapped for the line along the roads once the routing service answers. */
  _liveAdd(from, p, t) {
    if (!this._tail || !this._tail.length) this._tail = [{ p: from, t: t - 1000 }];
    this._tail.push({ p, t }); this._drawTrail();
    const c = this._config;
    if (!c.snap_to_roads || !c.routing_url || this._snapBusy || this._tail.length < 5 || t - (this._snapAt || 0) < 15000) return;
    this._snapBusy = true; this._snapAt = t;
    const part = this._tail.slice(0, MATCH_MAX);
    snapToRoads(part, c.routing_url).catch(() => null).then((s) => {
      this._done = (this._done || []).concat(s ? s.line : part.map((x) => x.p));
      this._tail = this._tail.slice(part.length - 1); // its last fix starts the next stretch
      this._snapBusy = false; this._drawTrail();
    });
  }
  _drawTrail() { this._trail.setLatLngs((this._base || []).concat(this._done || [], (this._tail || []).map((x) => x.p))); }
  _glide(a, b, ms) {
    cancelAnimationFrame(this._raf); const t0 = performance.now();
    const step = (now) => {
      const t = Math.min((now - t0) / ms, 1), p = lerp(a, b, t);
      this._marker.setLatLng(p);
      if (this._follow && !this._selected) this._map.panTo(p, { animate: false });
      if (t < 1) this._raf = requestAnimationFrame(step);
    };
    this._raf = requestAnimationFrame(step);
  }

  async _loadHistory() {
    const end = new Date(), days = this._config.mode === "trips" ? MAX_DAYS : 1;
    const start = new Date(end.getTime() - days * 864e5);
    let res;
    try {
      res = await this._hass.callWS({ type: "history/history_during_period", start_time: start.toISOString(), end_time: end.toISOString(),
        entity_ids: [this._config.entity], minimal_response: false, no_attributes: false, significant_changes_only: false });
    } catch (e) { if (this._$("list")) this._$("list").innerHTML = `<div class="empty">Trip history could not be loaded.</div>`; return; }
    const rows = (res && res[this._config.entity]) || [];
    const pts = [], gate = new Gate(); let last = null, lastH = null;
    for (const r of rows) {
      const a = r.a || r.attributes || {}; if (a.latitude == null || a.longitude == null) continue;
      const t = (r.lu != null ? r.lu * 1000 : Date.parse(r.last_updated));
      for (const g of gate.push({ t, gt: gpsTime(a, t), p: [a.latitude, a.longitude], h: realHeading(a.heading) })) {
        if (g.h != null) lastH = g.h; // the last heading before it stopped is how the car is parked
        if (last && dist(last.p, g.p) < 25) { last.t2 = g.t; continue; } // still in the same spot
        last = g; pts.push(last);
      }
    }
    this._points = pts;
    const now = this._pos(), live = now && realHeading(now.heading);
    const parked = live ?? lastH ?? (pts.length > 1 ? bearing(pts[pts.length - 2].p, pts[pts.length - 1].p) : null);
    if (parked != null) { this._heading = parked; if (!this._selected) this._rotate(parked, true); }
    // today's trail on the live view
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    this._base = pts.filter((x) => x.t >= midnight.getTime()).map((x) => x.p); this._done = []; this._tail = [];
    if (!this._selected) this._drawTrail();
    if (this._config.mode === "trips") { this._trips = findTrips(pts); this._oldest = pts.length ? pts[0].t : Date.now(); this._renderList(); }
  }

  _place(p) {
    for (const [id, st] of Object.entries(this._hass.states)) {
      if (!id.startsWith("zone.")) continue; const a = st.attributes;
      if (a.latitude != null && dist(p, [a.latitude, a.longitude]) <= (a.radius || 100)) return a.friendly_name || "Zone";
    }
    return null;
  }
  _renderList() {
    const list = this._$("list"); if (!list || !this._trips) return;
    this.shadowRoot.querySelectorAll("#ranges button").forEach((b) => b.classList.toggle("on", b.dataset.r === this._range));
    const now = Date.now(), span = { day: 1, week: 7, month: MAX_DAYS }[this._range] * 864e5;
    const from = this._range === "day" ? new Date().setHours(0, 0, 0, 0) : now - span;
    const shown = this._trips.map((t, i) => ({ t, i })).filter((x) => x.t.start >= from);
    const total = shown.reduce((s, x) => s + x.t.dist, 0);
    this._$("sum").textContent = shown.length ? `${shown.length} trip${shown.length > 1 ? "s" : ""} · ${miles(total).toFixed(1)} mi` : "";
    if (!shown.length) {
      const have = Math.max(1, Math.round((now - (this._oldest || now)) / 864e5));
      list.innerHTML = `<div class="empty">No trips in this period.<br>Home Assistant currently holds about ${have} day${have > 1 ? "s" : ""} of location history.</div>`; return;
    }
    let html = "", key = "";
    for (const { t, i } of shown) {
      const k = dayKey(t.start);
      if (k !== key) { key = k; const dayTrips = shown.filter((x) => dayKey(x.t.start) === k);
        html += `<div class="day"><span>${dayLabel(t.start)}</span><span>${miles(dayTrips.reduce((s, x) => s + x.t.dist, 0)).toFixed(1)} mi</span></div>`; }
      const a = this._place(t.pts[0].p), b = this._place(t.pts[t.pts.length - 1].p);
      const title = a && b ? `${a} to ${b}` : a ? `From ${a}` : b ? `To ${b}` : "Journey";
      html += `<button class="trip${this._selected === t ? " on" : ""}" data-i="${i}"><div class="dot"><ha-icon icon="mdi:map-marker-path"></ha-icon></div>
        <div class="a"><b>${title}</b><span>${fmtTime(t.start)} to ${fmtTime(t.end)} · ${fmtDur(t.dur)}</span></div>
        <div class="b">${miles(t.dist).toFixed(1)} mi<span>${(miles(t.dist) / (t.dur / 36e5 || 1)).toFixed(0)} mph avg</span></div></button>`;
    }
    list.innerHTML = html;
  }

  _selectTrip(trip) {
    const L = this._L; this._stopPlay();
    (this._tripLayers || []).forEach((l) => this._map.removeLayer(l)); this._tripLayers = [];
    this._selected = trip || null;
    if (this._$("scrub")) this._$("scrub").classList.toggle("on", !!trip);
    if (!trip) {
      this._trail.setStyle({ opacity: 0.85 });
      if (this._cur) { this._marker.setLatLng(this._cur); this._rotate(this._heading || 0); }
      this._$("status").dataset.h = ""; this._onState(); this._renderList(); return;
    }
    this._setFollow(false); this._trail.setStyle({ opacity: 0 });
    const line = trip.pts.map((x) => x.p);
    const dot = (p, c) => L.circleMarker(p, { radius: 6, color: "#fff", weight: 2, fillColor: c, fillOpacity: 1 });
    this._tripLayers = [L.polyline(line, { color: "#fff", weight: 8, opacity: 0.9, lineCap: "round" }),
      L.polyline(line, { color: "#F4601E", weight: 5, opacity: 1, lineCap: "round" }),
      this._done = L.polyline([], { color: "#7a2a08", weight: 5, opacity: 0.0 }), dot(line[0], "#3ddc84"), dot(line[line.length - 1], "#ff3b30")];
    this._tripLayers.forEach((l) => l.addTo(this._map));
    this._map.flyToBounds(L.latLngBounds(line), { paddingTopLeft: [40, 60], paddingBottomRight: [40, 64], duration: 0.9 });
    this._$("slider").value = 0; this._scrubTo(0, true);
    this._$("status").innerHTML = `${dayLabel(trip.start)}<small>${miles(trip.dist).toFixed(1)} mi · ${fmtDur(trip.dur)}</small>`;
    this._renderList();
    this._snap(trip);
  }
  /* swap the straight lines for a line that follows the roads; straight lines stay if this fails */
  async _snap(trip) {
    if (!this._config.snap_to_roads || !this._config.routing_url || trip.snap !== undefined) { if (trip.snap) this._showSnap(trip); return; }
    trip.snap = null; // asked once, whatever the answer
    const s = await snapToRoads(trip.pts, this._config.routing_url);
    if (!s) return;
    trip.snap = { line: s.line, cum: s.cum, at: alongPath(s.line, s.cum, trip.pts) };
    trip.dist = s.len;
    if (this._selected === trip) this._showSnap(trip);
    this._renderList();
  }
  _showSnap(trip) {
    const line = trip.snap.line;
    this._tripLayers[0].setLatLngs(line); this._tripLayers[1].setLatLngs(line);
    this._tripLayers[3].setLatLng(line[0]); this._tripLayers[4].setLatLng(line[line.length - 1]);
    this._$("status").innerHTML = `${dayLabel(trip.start)}<small>${miles(trip.dist).toFixed(1)} mi · ${fmtDur(trip.dur)}</small>`;
    this._scrubTo(this._$("slider").value / 1000, true);
  }
  /* move the car to a fraction (0 to 1) of the selected trip's duration */
  _scrubTo(f, instant) {
    const trip = this._selected; if (!trip) return;
    const t = trip.start + f * trip.dur, pts = trip.pts;
    let i = 1; while (i < pts.length - 1 && pts[i].t < t) i++;
    const a = pts[i - 1], b = pts[i], seg = b.t - a.t || 1, k = Math.min(Math.max((t - a.t) / seg, 0), 1);
    let p, mph, done; const s = trip.snap;
    if (s) { // travel along the road line between the two fixes
      const d = s.at[i - 1] + (s.at[i] - s.at[i - 1]) * k, r = pointAt(s.line, s.cum, d);
      p = r.p; if (r.brg != null && s.at[i] - s.at[i - 1] > 3) this._rotate(r.brg, instant);
      mph = miles(s.at[i] - s.at[i - 1]) / (seg / 36e5); done = miles(d);
    } else {
      p = lerp(a.p, b.p, k);
      const h = mixHeading(a.h, b.h, k) ?? (dist(a.p, b.p) > 3 ? bearing(a.p, b.p) : null);
      if (h != null) this._rotate(h, instant);
      mph = miles(dist(a.p, b.p)) / (seg / 36e5);
      done = miles(trip.cum[i - 1] + (trip.cum[i] - trip.cum[i - 1]) * k);
    }
    this._marker.setLatLng(p);
    this._$("stime").textContent = fmtTime(t);
    this._$("sinfo").textContent = `${done.toFixed(1)} of ${miles(trip.dist).toFixed(1)} mi · ${Math.round(mph)} mph`;
    this._$("slider").style.setProperty("--p", `${f * 100}%`);
    if (this._playing && !this._map.getBounds().pad(-0.15).contains(p)) this._map.panTo(p, { animate: true, duration: 0.5 });
  }
  _startPlay() {
    const s = this._$("slider"); if (!this._selected) return;
    if (+s.value >= 1000) s.value = 0;
    this._playing = true; this._$("play").firstElementChild.setAttribute("icon", "mdi:pause");
    const total = Math.min(Math.max(this._selected.dur / 60, 12000), 40000); // whole trip in 12 to 40 seconds
    let last = performance.now();
    const step = (now) => {
      if (!this._playing) return;
      const v = Math.min(+s.value + ((now - last) / total) * 1000, 1000); last = now; s.value = v; this._scrubTo(v / 1000);
      if (v >= 1000) return this._stopPlay();
      this._playRaf = requestAnimationFrame(step);
    };
    this._playRaf = requestAnimationFrame(step);
  }
  _stopPlay() {
    this._playing = false; cancelAnimationFrame(this._playRaf);
    const b = this._$ && this._$("play"); if (b) b.firstElementChild.setAttribute("icon", "mdi:play");
  }
}
if (!customElements.get("deepal-map-card")) customElements.define("deepal-map-card", DeepalMapCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "deepal-map-card", name: "Deepal live map", description: "Live car map with trip history and a timeline" });
})();
