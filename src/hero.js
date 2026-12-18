/* Deepal S07 Card for Home Assistant. Copyright (c) 2026 Paul Whittle (github.com/ItsJustPW). Free for non-commercial use under the PolyForm Noncommercial 1.0.0 licence: keep this credit, do not sell it. No personal data lives in this file: entities are set in the dashboard config. */
const VERSION = "0.5.2";
const CDN = "https://cdn.jsdelivr.net/gh/ItsJustPW/ha-deepal-card@main/dist/";
const EXTERIORS = { sunset_orange: "Sunset Orange", comet_white: "Comet White", eclipse_black: "Eclipse Black", lunar_grey: "Lunar Grey", nebula_green: "Nebula Green" };
const INTERIORS = { orange: "Orange", black: "Black", white: "White" };
const colourOptions = (o) => Object.entries(o).map(([value, label]) => ({ value, label }));
window.DeepalCardColours = { EXTERIORS, INTERIORS, colourOptions };
const DEFAULTS = {
  exterior_color: "sunset_orange",
  interior_color: "orange",
  image_path: "/local/community/ha-deepal-card/",
  charger: "sensor.ohme_home_pro_status",
  power: "sensor.ohme_home_pro_power",
  lock: "lock.outside_deepal_doors",
  boot: "binary_sensor.outside_deepal_trunk_open",
  battery: "sensor.outside_deepal_battery",
  range: "sensor.deepal_range",
  inside_temp: "sensor.outside_deepal_inside_temperature",
  outside_temp: "",
  climate: "climate.outside_deepal_cabin_climate",
  wheel_heat: "switch.outside_deepal_steering_wheel_heating",
  seat_driver: "number.outside_deepal_driver_seat_heating",
  seat_driver_state: "binary_sensor.outside_deepal_driver_seat_heater_on",
  seat_passenger: "number.outside_deepal_front_passenger_seat_heating",
  seat_passenger_state: "binary_sensor.outside_deepal_front_passenger_seat_heater_on",
  seat_level: 2,
  confirm_unlock: false,
  defrost: "binary_sensor.outside_deepal_defrost_on",
  lights: "binary_sensor.outside_deepal_position_lamp_on",
  tyre_front: "sensor.deepal_tyre_front_left",
  tyre_rear: "sensor.deepal_tyre_rear_left",
};
const IMAGES = ["side", "side_plugged", "side_unlocked", "side_plugged_unlocked", "side_boot_half", "side_boot",
  "side_plugged_boot_half", "side_plugged_boot", "side_unlocked_boot_half", "side_unlocked_boot",
  "side_plugged_unlocked_boot_half", "side_plugged_unlocked_boot"];
const CABLE = "M1462 428 C1462 520 1470 580 1445 630 C1435 665 1490 680 1470 702 C1400 722 1290 720 1245 695 C1205 650 1200 540 1178 472";

const STYLE = `
:host{display:block}
ha-card{display:block;position:relative;overflow:hidden;border-radius:26px;border:1px solid rgba(255,255,255,.08);
  box-shadow:0 18px 44px rgba(0,0,0,.45);background:#17181c;container-type:inline-size;animation:in .7s ease-out both}
@keyframes in{from{opacity:0;transform:translateY(10px) scale(.985)}to{opacity:1;transform:none}}
.stage{position:relative;width:100%;aspect-ratio:16/9}
.stage img,.stage svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.stage img{opacity:0;transition:opacity .55s ease}
.stage img.on{opacity:1}
svg .fx{opacity:0;transition:opacity .6s ease}
svg .fx.on{opacity:1}
.glow{animation:glow 6s ease-in-out infinite}
@keyframes glow{0%,100%{opacity:.08}50%{opacity:.3}}
.ring{transform-box:fill-box;transform-origin:center;animation:ring 3s ease-out infinite}
@keyframes ring{0%{transform:scale(.6);opacity:.7}100%{transform:scale(1.7);opacity:0}}
.flow{animation:flow .9s linear infinite}
@keyframes flow{to{stroke-dashoffset:-72}}
.pulse{animation:pulse 1.8s ease-in-out infinite}
@keyframes pulse{0%,100%{opacity:.15}50%{opacity:.5}}
.beam{animation:beam 3s ease-in-out infinite}
@keyframes beam{0%,100%{opacity:.8}50%{opacity:1}}
.wave{animation:wave 2.6s ease-out infinite}
.wave:nth-of-type(2){animation-delay:.6s}.wave:nth-of-type(3){animation-delay:1.2s}.wave:nth-of-type(4){animation-delay:1.8s}
@keyframes wave{0%{transform:translateY(14px);opacity:0}40%{opacity:.85}100%{transform:translateY(-26px);opacity:0}}
.warm{animation:warm 3s ease-in-out infinite}
@keyframes warm{0%,100%{opacity:.2}50%{opacity:.5}}
.stage{--big:clamp(20px,6.8cqw,40px);--txt:clamp(10px,2.9cqw,15px);--ico:clamp(26px,7.6cqw,38px)}
.t{position:absolute;transform:translate(-50%,-50%);color:#fff;white-space:nowrap;font-weight:700;
  font-size:var(--txt);text-shadow:0 1px 6px rgba(0,0,0,.95);cursor:pointer}
.t.or{color:#FFB37A}
.t[hidden],.st[hidden]{display:none}
/* the stats column and the icon row start on the same line, and the icons centre on the charge figure */
.stats{position:absolute;left:4.5%;top:5%;display:flex;flex-direction:column;align-items:flex-start;gap:calc(var(--txt)*.5);text-shadow:0 1px 6px rgba(0,0,0,.95)}
.st{display:flex;align-items:baseline;gap:.35em;font-size:var(--txt);font-weight:600;color:rgba(255,255,255,.8);white-space:nowrap;cursor:pointer}
.st .v{color:#fff;font-weight:700}
.st.big{margin-bottom:calc(var(--txt)*.3)}
.st.big .v{font-size:var(--big);font-weight:800;letter-spacing:-.03em;line-height:1}
.st.big .lb{display:none}
.st.rev .lb{order:2;text-transform:lowercase}
.icons{position:absolute;top:5%;right:3.5%;height:var(--big);display:flex;flex-direction:row-reverse;align-items:center;gap:calc(var(--ico)*.2)}
.ic{position:relative;display:none;align-items:center;justify-content:center;width:var(--ico);height:var(--ico);flex:none;
  border-radius:50%;background:rgba(14,15,18,.6);border:1px solid rgba(255,255,255,.18);color:rgba(255,255,255,.9);
  --mdc-icon-size:calc(var(--ico)*.58);cursor:pointer;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
  transition:color .3s,border-color .3s,transform .15s;-webkit-tap-highlight-color:transparent}
.ic.show{display:flex;animation:pop .35s ease-out both}
.ic.ctl{color:rgba(255,255,255,.5)}
.ic.ctl:active{transform:scale(.9)}
.ic.hot{color:#FFB37A;border-color:rgba(244,96,30,.85);animation:pop .35s ease-out both,hot 2.4s ease-in-out .35s infinite}
.ic.busy{pointer-events:none;animation:busy .9s ease-in-out infinite}
.ic.err{animation:shake .45s ease-in-out}
.ic[data-b]::after{content:attr(data-b);position:absolute;right:-8%;bottom:-8%;width:1.45em;height:1.45em;border-radius:50%;display:grid;place-items:center;
  font-size:calc(var(--ico)*.27);font-weight:800;line-height:1;color:#fff;background:#17181c;border:1px solid rgba(255,255,255,.3)}
@keyframes pop{from{transform:scale(.6);opacity:0}to{transform:none;opacity:1}}
@keyframes hot{0%,100%{box-shadow:0 0 0 0 rgba(244,96,30,.5)}50%{box-shadow:0 0 0 7px rgba(244,96,30,0)}}
@keyframes busy{0%,100%{opacity:1}50%{opacity:.3}}
@keyframes shake{0%,100%{transform:none}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
/* wide cards (desktop and tablets): larger type, and each figure gets its label underneath */
@container (min-width:700px){
.stage{--big:clamp(44px,4.6cqw,104px);--txt:clamp(15px,1.5cqw,32px);--ico:clamp(40px,3.2cqw,70px)}
.stats{gap:calc(var(--txt)*1.05)}
.st{flex-direction:column;align-items:flex-start;gap:.2em}
.st .v{font-size:calc(var(--txt)*1.4);line-height:1.05}
.st .lb,.st.big .lb,.st.rev .lb{display:block;order:2;font-size:calc(var(--txt)*.64);font-weight:600;letter-spacing:.09em;text-transform:uppercase;color:rgba(255,255,255,.62)}
.st.big{margin-bottom:0}
}
`;

const SVG = `
<svg viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden="true">
<defs>
<radialGradient id="ug"><stop offset="0" stop-color="#F4601E" stop-opacity=".9"/><stop offset="1" stop-color="#F4601E" stop-opacity="0"/></radialGradient>
<radialGradient id="hl"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="tl"><stop offset="0" stop-color="#ff3b30" stop-opacity=".9"/><stop offset="1" stop-color="#ff3b30" stop-opacity="0"/></radialGradient>
<linearGradient id="bm" x1="1" x2="0"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<radialGradient id="hg"><stop offset="0" stop-color="#FF8A3D" stop-opacity=".9"/><stop offset="1" stop-color="#FF8A3D" stop-opacity="0"/></radialGradient>
</defs>
<ellipse class="glow" cx="800" cy="705" rx="600" ry="34" fill="url(#ug)"/>
<g stroke="#fff" fill="none">
<path d="M453 620 L453 800" stroke-width="3" stroke-linecap="round" opacity=".85"/><circle class="ring" cx="453" cy="620" r="18" stroke-width="2"/>
<path d="M1143 620 L1143 800" stroke-width="3" stroke-linecap="round" opacity=".85"/><circle class="ring" cx="1143" cy="620" r="18" stroke-width="2"/>
</g>
<circle cx="453" cy="620" r="8" fill="#fff"/><circle cx="1143" cy="620" r="8" fill="#fff"/>
<g class="fx" data-fx="lights">
<path class="beam" d="M320 486 L40 430 L40 600 Z" fill="url(#bm)"/><circle class="beam" cx="330" cy="488" r="46" fill="url(#hl)"/><circle class="beam" cx="1312" cy="446" r="40" fill="url(#tl)"/>
</g>
<g class="fx" data-fx="heat">
<ellipse class="warm" cx="960" cy="405" rx="300" ry="80" fill="url(#hg)"/>
<g fill="none" stroke="#FFB37A" stroke-width="5" stroke-linecap="round">
<path class="wave" d="M840 318 c-14 -18 14 -30 0 -48 c-14 -18 14 -30 0 -48"/><path class="wave" d="M940 318 c-14 -18 14 -30 0 -48 c-14 -18 14 -30 0 -48"/>
<path class="wave" d="M1040 318 c-14 -18 14 -30 0 -48 c-14 -18 14 -30 0 -48"/><path class="wave" d="M1140 318 c-14 -18 14 -30 0 -48 c-14 -18 14 -30 0 -48"/>
</g></g>
<g class="fx" data-fx="charge">
<path class="pulse" d="${CABLE}" fill="none" stroke="#F4601E" stroke-width="22" stroke-linecap="round"/>
<path class="flow" d="${CABLE}" fill="none" stroke="#FFB37A" stroke-width="5" stroke-linecap="round" stroke-dasharray="22 50"/>
<circle class="pulse" cx="1165" cy="460" r="24" fill="#F4601E"/><circle class="pulse" cx="1462" cy="390" r="18" fill="#F4601E"/>
</g>
</svg>`;

class DeepalHeroCard extends HTMLElement {
  setConfig(config) {
    this._config = { ...DEFAULTS, ...(config || {}) };
    if (!this._config.image_path.endsWith("/")) this._config.image_path += "/";
    if (!EXTERIORS[this._config.exterior_color]) this._config.exterior_color = "sunset_orange";
    // the original orange files have no prefix; every other paint colour is prefixed with its name
    this._prefix = this._config.exterior_color === "sunset_orange" ? "" : `${this._config.exterior_color}_`;
    this._built = false;
  }
  getCardSize() { return 5; }
  getGridOptions() { return { columns: "full", rows: "auto" }; }
  static getStubConfig() { return { exterior_color: "sunset_orange", interior_color: "orange" }; }
  static getConfigForm() {
    return {
      schema: [
        { name: "exterior_color", selector: { select: { mode: "dropdown", options: colourOptions(EXTERIORS) } } },
        { name: "interior_color", selector: { select: { mode: "dropdown", options: colourOptions(INTERIORS) } } },
        { name: "outside_temp", selector: { entity: { domain: "sensor", device_class: "temperature" } } },
        { name: "seat_level", selector: { number: { min: 1, max: 3, step: 1, mode: "slider" } } },
        { name: "confirm_unlock", selector: { boolean: {} } },
      ],
      computeLabel: (f) => ({ exterior_color: "Exterior colour", interior_color: "Interior colour", outside_temp: "Outside temperature sensor",
        seat_level: "Seat heating level when tapped on", confirm_unlock: "Ask before unlocking" }[f.name] || f.name),
      computeHelper: (f) => (f.name === "interior_color" ? "Shown through the glass roof on the map marker. The side view has tinted windows, so it looks the same there." : undefined),
    };
  }

  _build() {
    const c = this._config;
    const root = this.shadowRoot || this.attachShadow({ mode: "open" });
    const imgs = IMAGES.map((n) => `<img data-img="${n}" src="${c.image_path}${this._prefix}${n}.webp" alt="" decoding="async">`).join("");
    root.innerHTML = `<style>${STYLE}</style><ha-card><div class="stage">${imgs}${SVG}
      <div class="stats">
        <div class="st big" data-e="battery"><span class="lb">Current charge</span><span class="v"></span></div>
        <div class="st rev" data-e="range"><span class="lb">Range</span><span class="v"></span></div>
        <div class="st" data-e="inside_temp"><span class="lb">Inside</span><span class="v"></span></div>
        <div class="st" data-e="outside_temp"><span class="lb">Outside</span><span class="v"></span></div>
      </div>
      <div class="t" data-e="tyre_front" style="left:28.3%;top:94%"></div>
      <div class="t" data-e="tyre_rear" style="left:71.4%;top:94%"></div>
      <div class="t or" data-e="power" style="left:87%;top:87%" hidden></div>
      <div class="icons">
        <div class="ic ctl show" data-e="lock" data-i="lock" data-act="1" title="Lock or unlock"><ha-icon icon="mdi:lock"></ha-icon></div>
        <div class="ic ctl" data-e="climate" data-i="climate" data-act="1" title="Cabin climate"><ha-icon icon="mdi:fan"></ha-icon></div>
        <div class="ic ctl" data-e="wheel_heat" data-i="wheel" data-act="1" title="Steering wheel heating"><ha-icon icon="mdi:steering"></ha-icon></div>
        <div class="ic ctl" data-e="seat_driver" data-i="seat_driver" data-act="1" data-b="D" title="Driver seat heating"><ha-icon icon="mdi:car-seat-heater"></ha-icon></div>
        <div class="ic ctl" data-e="seat_passenger" data-i="seat_passenger" data-act="1" data-b="P" title="Passenger seat heating"><ha-icon icon="mdi:car-seat-heater"></ha-icon></div>
        <div class="ic" data-e="defrost" data-i="defrost"><ha-icon icon="mdi:car-defrost-front"></ha-icon></div>
        <div class="ic" data-e="lights" data-i="lights"><ha-icon icon="mdi:car-light-dimmed"></ha-icon></div>
        <div class="ic" data-e="boot" data-i="boot"><ha-icon icon="mdi:car-back"></ha-icon></div>
      </div></div></ha-card>`;
    root.querySelectorAll("img").forEach((im) => im.addEventListener("error", () => {
      if (!im.dataset.fb) { im.dataset.fb = "1"; im.src = `${CDN}${this._prefix}${im.dataset.img}.webp`; }
    }));
    // control icons act straight away; a long press or right click still opens the details
    root.querySelectorAll("[data-e]").forEach((el) => {
      el.addEventListener("click", () => (el.dataset.act ? this._act(el.dataset.e, el) : this._more(c[el.dataset.e])));
      if (el.dataset.act) el.addEventListener("contextmenu", (ev) => { ev.preventDefault(); this._more(c[el.dataset.e]); });
    });
    this._busy = {};
    this._bootStage = null; // 0 closed, 1 half, 2 open
    this._built = true;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    if (!this._built) this._build();
    this._update();
  }

  _more(id) { if (id) this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: id }, bubbles: true, composed: true })); }
  _toast(message) { this.dispatchEvent(new CustomEvent("hass-notification", { detail: { message }, bubbles: true, composed: true })); }
  _seatOn(key) { const v = parseFloat(this._s(key)); return Number.isFinite(v) ? v > 0 : this._s(key + "_state") === "on"; }
  /* is this control on right now */
  _isOn(key) {
    if (key === "lock") return this._s("lock") === "unlocked";
    if (key === "climate") { const st = this._s("climate"); return !!st && !["off", "unavailable", "unknown"].includes(st); }
    if (key === "wheel_heat") return this._s("wheel_heat") === "on";
    return this._seatOn(key);
  }
  /* send the command for a control icon and show it as working until the car confirms */
  _act(key, el) {
    const c = this._config, h = this._hass, id = c[key], st = id && h.states[id];
    if (!st) return;
    if (st.state === "unavailable") return this._toast("The car is not reachable right now");
    const on = this._isOn(key); let call;
    if (key === "lock") {
      if (!on && c.confirm_unlock && !window.confirm("Unlock the car?")) return;
      call = ["lock", on ? "lock" : "unlock", {}];
    } else if (key === "climate") {
      const mode = (st.attributes.hvac_modes || []).find((m) => m !== "off") || "heat_cool";
      call = ["climate", "set_hvac_mode", { hvac_mode: on ? "off" : mode }];
    } else if (key === "wheel_heat") call = [id.split(".")[0], on ? "turn_off" : "turn_on", {}];
    else {
      const max = Number.isFinite(+st.attributes.max) ? +st.attributes.max : 3;
      call = ["number", "set_value", { value: on ? 0 : Math.max(1, Math.min(+c.seat_level || 2, max)) }];
    }
    const done = (failed) => {
      const b = this._busy[key]; if (!b) return;
      clearTimeout(b.timer); delete this._busy[key]; el.classList.remove("busy");
      if (failed) { el.classList.add("err"); setTimeout(() => el.classList.remove("err"), 500); }
    };
    this._busy[key] = { was: on, done, timer: setTimeout(() => { done(true); this._toast("The car did not confirm the change"); }, 45000) };
    el.classList.add("busy");
    Promise.resolve(h.callService(call[0], call[1], call[2], { entity_id: id })).catch((e) => { done(true); this._toast((e && e.message) || "The car refused the command"); });
  }

  _s(key) { const id = this._config[key]; const st = id && this._hass.states[id]; return st ? st.state : undefined; }
  _num(key, digits) {
    const v = parseFloat(this._s(key));
    return Number.isFinite(v) ? v.toFixed(digits) : null;
  }
  _unit(key, fallback) {
    const id = this._config[key]; const st = id && this._hass.states[id];
    return (st && st.attributes.unit_of_measurement) || fallback;
  }

  _update() {
    const root = this.shadowRoot;
    const charger = this._s("charger");
    const plugged = !!charger && !["unplugged", "unavailable", "unknown"].includes(charger);
    const charging = charger === "charging";
    const unlocked = this._s("lock") === "unlocked";
    const bootOpen = this._s("boot") === "on";
    const climate = this._s("climate");
    const climateOn = !!climate && !["off", "unavailable", "unknown"].includes(climate);
    const wheel = this._s("wheel_heat") === "on";
    const defrost = this._s("defrost") === "on";
    const lights = this._s("lights") === "on";

    // boot plays as closed, half open, open (and back) instead of snapping
    const target = bootOpen ? 2 : 0;
    if (this._bootStage === null) this._bootStage = target;
    else if (this._bootStage !== target && !this._bootTimer) {
      this._bootStage = 1;
      this._bootTimer = setTimeout(() => { this._bootTimer = null; this._bootStage = this._s("boot") === "on" ? 2 : 0; this._update(); }, 650);
    }
    const p = (plugged ? "side_plugged" : "side") + (unlocked ? "_unlocked" : ""); // handles stay out while the boot moves
    let img;
    if (this._bootStage === 2) img = p + "_boot";
    else if (this._bootStage === 1) img = p + "_boot_half";
    else img = p;
    root.querySelectorAll("img").forEach((el) => el.classList.toggle("on", el.dataset.img === img));

    // heat waves mean pre-warming: climate running while the car is locked. Unlocked, the car is simply awake with its climate on.
    const fx = { lights, heat: climateOn && !unlocked, charge: charging };
    root.querySelectorAll(".fx").forEach((el) => el.classList.toggle("on", !!fx[el.dataset.fx]));

    const set = (key, text, hide) => {
      const el = root.querySelector(`.t[data-e="${key}"]`);
      if (!el) return;
      el.hidden = !!hide || text === null;
      if (text !== null && el.textContent !== text) el.textContent = text;
    };
    const stat = (key, text) => {
      const el = root.querySelector(`.st[data-e="${key}"]`); if (!el) return;
      el.hidden = text === null; const v = el.lastElementChild;
      if (text !== null && v.textContent !== text) v.textContent = text;
    };
    const b = this._num("battery", 0); stat("battery", b === null ? null : `${b}%`);
    const r = this._num("range", 0); stat("range", r === null ? null : `${r} ${this._unit("range", "mi")}`);
    const ti = this._num("inside_temp", 0); stat("inside_temp", ti === null ? null : `${ti}${this._unit("inside_temp", "°C")}`);
    const to = this._num("outside_temp", 0); stat("outside_temp", to === null ? null : `${to}${this._unit("outside_temp", "°C")}`);
    const tf = this._num("tyre_front", 1); set("tyre_front", tf === null ? null : `${tf} ${this._unit("tyre_front", "PSI")}`);
    const tr = this._num("tyre_rear", 1); set("tyre_rear", tr === null ? null : `${tr} ${this._unit("tyre_rear", "PSI")}`);
    const kw = this._num("power", 1); set("power", kw === null ? null : `${kw} kW`, !charging);

    const icon = (name, show, hot, mdi) => {
      const el = root.querySelector(`.ic[data-i="${name}"]`);
      if (!el) return;
      el.classList.toggle("show", !!show); el.classList.toggle("hot", !!hot);
      if (mdi) el.firstElementChild.setAttribute("icon", mdi);
    };
    const has = (key) => { const id = this._config[key]; return !!(id && this._hass.states[id]); };
    icon("lock", has("lock"), unlocked, unlocked ? "mdi:lock-open-variant" : "mdi:lock");
    icon("climate", has("climate"), climateOn, "mdi:fan");
    icon("wheel", has("wheel_heat"), wheel);
    icon("seat_driver", has("seat_driver"), this._seatOn("seat_driver"));
    icon("seat_passenger", has("seat_passenger"), this._seatOn("seat_passenger"));
    // a control stops showing as working as soon as the car reports the new state
    for (const [key, bz] of Object.entries(this._busy)) if (this._isOn(key) !== bz.was) bz.done(false);
    icon("defrost", defrost, defrost);
    icon("lights", lights, false);
    icon("boot", bootOpen, bootOpen);
  }
}
if (!customElements.get("deepal-hero-card")) customElements.define("deepal-hero-card", DeepalHeroCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "deepal-hero-card", name: "Deepal S07 hero", description: "Animated car status card" });
console.info(`%c DEEPAL-CARD %c ${VERSION} `, "background:#F4601E;color:#fff", "background:#222;color:#fff");
