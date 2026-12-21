// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: cyan; icon-glyph: sf:cablecar;
// =====================================================================
// LRT JABODEBEK  (Scriptable widget, v4)
// Cikunir 1 <-> Kuningan  dan  Harjamukti <-> Dukuh Atas
// small / medium / large / lock screen
//
// Pilih rute:
//  1) Jalankan skrip ini dari dalam aplikasi Scriptable, lalu pilih rute di menu.
//     Pilihan tersimpan dan dipakai semua widget yang parameternya kosong.
//  2) Atau isi "Parameter" pada widget:
//       ck1    = Cikunir 1 <-> Kuningan
//       har    = Harjamukti <-> Dukuh Atas
//       semua  = keempat arah (paling pas di widget Large)
//       atau rute bebas, pisah koma: ck1-kua, kua-ck1, har-dka, dka-har
//
// Data hari kerja : Commute Data Platform (ODbL-1.0), disimpan di cache
// Data akhir pekan: Kereta.ID, tersemat di skrip (hanya Cikunir 1 <-> Kuningan).
//                   Harjamukti di akhir pekan memakai jadwal hari kerja (ditandai *).
// =====================================================================

const API = "https://api.commute.shiorilabs.id";
const OPERATOR = "LRTJBDB";
const LIVE_MAP = "https://trains.fyi/networks/lrt-jabodebek/";
const FOOTER_TEXT = "🛰️ By RizkyMhrrm🧑🏻‍💻";
const CACHE_FILE = "lrt_jabodebek_v4.json";
const SETTINGS_FILE = "lrt_jabodebek_settings.json";
const CACHE_TTL_MS = 3 * 3600 * 1000;   // jarak antar unduh jadwal dari API
const REFRESH_SECONDS = 60;             // permintaan refresh widget ke iOS (iOS bisa menundanya)
const PREVIEW_SIZE = "medium";          // pratinjau di Scriptable: small | medium | large

// Libur nasional (YYYY-MM-DD). Tambahkan sendiri bila perlu.
const HOLIDAYS = ["2026-12-25", "2027-01-01"];

const STATIONS = {
  CK1: { name: "Cikunir 1", match: "cikunir1", fetch: true },
  KUA: { name: "Kuningan", match: "kuningan", fetch: true },
  HAR: { name: "Harjamukti", match: "harjamukti", fetch: true },
  DKA: { name: "Dukuh Atas", match: "dukuhatas", fetch: true },
  JTM: { name: "Jatimulya", match: "jatimulya", fetch: false } // hanya sebagai tujuan akhir
};

// Jadwal akhir pekan & libur (Kereta.ID, data 21 Des 2026). Harjamukti belum tersedia di sumbernya.
const WEEKEND = {
  "CK1>DKA": "05:38 05:58 06:17 06:37 06:56 07:16 07:35 07:55 08:14 08:34 08:53 09:13 09:32 09:52 10:04 10:17 10:29 10:42 10:54 11:07 11:19 11:32 11:44 11:57 12:09 12:22 12:34 12:47 12:59 13:12 13:24 13:37 13:49 14:02 14:14 14:27 14:39 14:52 15:04 15:17 15:29 15:42 15:54 16:07 16:19 16:32 16:44 16:57 17:09 17:22 17:34 17:47 18:06 18:26 18:45 19:05 19:24 19:44 20:03 20:23 20:42 21:02 21:21 21:41 22:00",
  "KUA>JTM": "06:30 06:50 07:09 07:29 07:48 08:08 08:27 08:47 09:06 09:26 09:45 09:58 10:10 10:23 10:35 10:48 11:00 11:13 11:25 11:38 11:50 12:03 12:15 12:28 12:40 12:53 13:05 13:18 13:30 13:43 13:55 14:08 14:20 14:33 14:45 14:58 15:10 15:23 15:35 15:48 16:00 16:13 16:25 16:38 16:50 17:03 17:15 17:28 17:40 18:00 18:19 18:39 18:58 19:18 19:37 19:57 20:16 20:36 20:55 21:15 21:34 21:54 22:13 22:33"
};

const C = {
  bg1: new Color("#0A1424"),
  bg2: new Color("#14294A"),
  panel: new Color("#FFFFFF", 0.08),
  white: new Color("#F5F7FA"),
  muted: new Color("#8FA3BA"),
  green: new Color("#34D399"),
  blue: new Color("#5AB0FF"),
  violet: new Color("#B49CFF"),
  cyan: new Color("#3FD8E8"),
  amber: new Color("#FFB84D"),
  red: new Color("#FF7A7A")
};

// key = "<stasiun asal>><tujuan akhir kereta>", sesuai pengelompokan jadwal di API.
const ROUTES = {
  "ck1-kua": { key: "CK1>DKA", from: "CK1", to: "KUA", line: "BEKASI", accent: C.green },
  "kua-ck1": { key: "KUA>JTM", from: "KUA", to: "CK1", line: "BEKASI", accent: C.blue },
  "har-dka": { key: "HAR>DKA", from: "HAR", to: "DKA", line: "CIBUBUR", accent: C.violet },
  "dka-har": { key: "DKA>HAR", from: "DKA", to: "HAR", line: "CIBUBUR", accent: C.cyan }
};

// flip: setelah jam 12 siang, urutan tiap pasangan dibalik (pagi berangkat, sore pulang).
const MODES = {
  ck1: { label: "Cikunir 1 ⇄ Kuningan", routes: ["ck1-kua", "kua-ck1"], flip: true },
  har: { label: "Harjamukti ⇄ Dukuh Atas", routes: ["har-dka", "dka-har"], flip: true },
  semua: { label: "Semua rute (widget Large)", routes: ["ck1-kua", "kua-ck1", "har-dka", "dka-har"], flip: true }
};

// ---------------------------------------------------------------------
// Waktu (WIB = UTC+7, tanpa DST)
// ---------------------------------------------------------------------
const NOW = Date.now();

function jkt(addDays = 0) {
  const t = new Date(NOW + 7 * 3600e3 + addDays * 86400e3);
  return {
    y: t.getUTCFullYear(),
    mo: t.getUTCMonth(),
    d: t.getUTCDate(),
    dow: t.getUTCDay(),
    key: t.toISOString().slice(0, 10),
    sec: t.getUTCHours() * 3600 + t.getUTCMinutes() * 60 + t.getUTCSeconds()
  };
}

function toDate(j, minutes) {
  return new Date(Date.UTC(j.y, j.mo, j.d) + minutes * 60000 - 7 * 3600e3);
}

const isOff = j => j.dow === 0 || j.dow === 6 || HOLIDAYS.includes(j.key);
const pad = n => String(n).padStart(2, "0");
const hm = m => pad(Math.floor(m / 60)) + ":" + pad(m % 60);

function clockOf(ms) {
  const t = new Date(ms + 7 * 3600e3);
  return pad(t.getUTCHours()) + ":" + pad(t.getUTCMinutes());
}

function toMin(v) {
  const m = String(v || "").match(/(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

// ---------------------------------------------------------------------
// Penyimpanan
// ---------------------------------------------------------------------
const fm = FileManager.local();
const pathOf = name => fm.joinPath(fm.documentsDirectory(), name);

function readJSON(name) {
  try {
    const p = pathOf(name);
    return fm.fileExists(p) ? JSON.parse(fm.readString(p)) : null;
  } catch (e) {
    return null;
  }
}

function writeJSON(name, obj) {
  try { fm.writeString(pathOf(name), JSON.stringify(obj)); } catch (e) {}
}

// ---------------------------------------------------------------------
// Data: API + cache
// ---------------------------------------------------------------------
async function getJSON(url) {
  const req = new Request(url);
  req.method = "GET";
  req.timeoutInterval = 12;
  req.headers = { "Accept": "application/json" };
  return await req.loadJSON();
}

function findSchedules(obj, out = []) {
  if (!obj || typeof obj !== "object") return out;
  if (Array.isArray(obj)) {
    obj.forEach(x => findSchedules(x, out));
    return out;
  }
  if (obj.estimatedDeparture) {
    out.push({ time: obj.estimatedDeparture, destination: obj.boundFor || "" });
  }
  for (const k in obj) {
    if (obj[k] && typeof obj[k] === "object") findSchedules(obj[k], out);
  }
  return out;
}

// Satu stasiun menghasilkan daftar jam per tujuan akhir kereta,
// mis. KUA -> { "KUA>JTM": [...], "KUA>HAR": [...], "KUA>DKA": [...] }.
async function fetchStation(code) {
  const r = await getJSON(`${API}/stations/${OPERATOR}/${code}/timetable/grouped?compact=0`);
  if (r.status !== 200 || !r.data) throw new Error("API " + code);
  const groups = {};
  for (const s of findSchedules(r.data)) {
    const dest = Object.keys(STATIONS).find(c => c !== code && norm(s.destination).includes(STATIONS[c].match));
    const m = toMin(s.time);
    if (!dest || m === null) continue;
    (groups[`${code}>${dest}`] = groups[`${code}>${dest}`] || []).push(m);
  }
  const out = {};
  for (const k in groups) out[k] = [...new Set(groups[k])].sort((a, b) => a - b);
  if (!Object.keys(out).length) throw new Error("Jadwal kosong " + code);
  return out;
}

async function loadTimetables(force) {
  let cache = readJSON(CACHE_FILE);
  if (!cache || !cache.tt || !cache.fetched) cache = { fetched: {}, tt: {} };
  const need = Object.keys(STATIONS)
    .filter(c => STATIONS[c].fetch)
    .filter(c => force || !cache.fetched[c] || NOW - cache.fetched[c] > CACHE_TTL_MS);
  let failed = false;
  await Promise.all(need.map(async c => {
    try {
      Object.assign(cache.tt, await fetchStation(c));
      cache.fetched[c] = NOW;
    } catch (e) {
      failed = true;
    }
  }));
  if (need.length) writeJSON(CACHE_FILE, cache);
  const state = !Object.keys(cache.tt).length ? "OFFLINE" : failed ? "CACHE" : "OK";
  return { tt: cache.tt, fetched: cache.fetched, state };
}

function dayList(key, j, tt) {
  if (isOff(j) && WEEKEND[key]) return { list: WEEKEND[key].split(" ").map(toMin), approx: false };
  return tt[key] ? { list: tt[key], approx: isOff(j) } : null;
}

// Kereta yang belum berangkat: hari ini, lalu besok bila hari ini sudah habis.
function upcoming(key, count, tt) {
  const out = [];
  for (let add = 0; add <= 1 && out.length < count; add++) {
    const j = jkt(add);
    const day = dayList(key, j, tt);
    if (!day) continue;
    for (const m of day.list) {
      if (add === 0 && m * 60 <= j.sec) continue;
      out.push({ min: m, date: toDate(j, m), tomorrow: add === 1, approx: day.approx });
      if (out.length >= count) break;
    }
  }
  return out;
}

// ---------------------------------------------------------------------
// Pemilihan rute
// ---------------------------------------------------------------------
function resolveRoutes() {
  const settings = readJSON(SETTINGS_FILE) || {};
  const param = String(args.widgetParameter || "").toLowerCase().replace(/\s/g, "");
  const afternoon = jkt(0).sec >= 12 * 3600;

  const fromMode = name => {
    const m = MODES[name];
    if (!m) return null;
    const ids = [...m.routes];
    if (m.flip && afternoon) {
      for (let i = 0; i + 1 < ids.length; i += 2) [ids[i], ids[i + 1]] = [ids[i + 1], ids[i]];
    }
    return ids.map(id => ROUTES[id]);
  };

  if (param) {
    const byMode = fromMode(param);
    if (byMode) return byMode;
    const ids = param.split(",").filter(id => ROUTES[id]);
    if (ids.length) return ids.map(id => ROUTES[id]);
  }
  return fromMode(settings.mode) || fromMode("ck1");
}

async function chooseInApp() {
  const settings = readJSON(SETTINGS_FILE) || {};
  const names = Object.keys(MODES);
  const a = new Alert();
  a.title = "Rute widget LRT Jabodebek";
  a.message = "Saat ini: " + (MODES[settings.mode] ? MODES[settings.mode].label : MODES.ck1.label);
  names.forEach(n => a.addAction((settings.mode === n ? "✓ " : "") + MODES[n].label));
  a.addAction("Segarkan jadwal sekarang");
  a.addCancelAction("Lihat pratinjau saja");
  const i = await a.presentSheet();
  if (i >= 0 && i < names.length) {
    settings.mode = names[i];
    writeJSON(SETTINGS_FILE, settings);
    return { force: false };
  }
  return { force: i === names.length };
}

// ---------------------------------------------------------------------
// Elemen UI
// ---------------------------------------------------------------------
function F(size, weight = "regular", mono = false) {
  if (mono && Font.boldMonospacedSystemFont) return Font.boldMonospacedSystemFont(size);
  const name = {
    regular: "systemFont", medium: "mediumSystemFont", semibold: "semiboldSystemFont",
    bold: "boldSystemFont", heavy: "heavySystemFont"
  }[weight] || "systemFont";
  return Font[name](size);
}

function txt(parent, s, size, color, weight, mono) {
  const t = parent.addText(String(s));
  t.font = F(size, weight, mono);
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.7;
  return t;
}

function timer(parent, date, size, color, weight) {
  const d = parent.addDate(date);
  d.applyTimerStyle();
  d.font = F(size, weight);
  d.textColor = color;
  d.lineLimit = 1;
  return d;
}

function urgency(train, base) {
  const mins = (train.date.getTime() - NOW) / 60000;
  if (mins <= 3) return C.red;
  if (mins <= 7) return C.amber;
  return base;
}

function routeCard(parent, route, trains, size, width) {
  const big = size === "l";
  const box = parent.addStack();
  box.layoutVertically();
  box.backgroundColor = C.panel;
  box.cornerRadius = 16;
  box.setPadding(big ? 14 : 10, 12, big ? 14 : 10, 12);
  box.spacing = big ? 6 : 3;
  if (width) box.size = new Size(width, 0);

  const lab = box.addStack();
  lab.centerAlignContent();
  const dot = lab.addText("●");
  dot.font = F(7);
  dot.textColor = route.accent;
  lab.addSpacer(4);
  txt(lab, `${STATIONS[route.from].name} → ${STATIONS[route.to].name}`.toUpperCase(), 9, C.muted, "semibold");

  const next = trains[0];
  if (!next) {
    txt(box, "--:--", 30, C.white, "bold", true);
    txt(box, "Jadwal tidak tersedia", 10, C.muted);
    return box;
  }

  const row = box.addStack();
  row.bottomAlignContent();
  txt(row, hm(next.min), size === "s" ? 34 : big ? 40 : 30, urgency(next, route.accent), "bold", true);
  if (next.tomorrow) {
    row.addSpacer(5);
    txt(row, "besok", 10, C.muted, "semibold");
  }

  const cd = box.addStack();
  cd.centerAlignContent();
//   txt(cd, "Time ", 11, C.white, "medium");
  timer(cd, next.date, 11, C.white, "bold");

  const rest = trains.slice(1, big ? 5 : 3);
  if (rest.length) {
    const r = box.addStack();
    r.centerAlignContent();
    txt(r, "Next Train ", 10, C.muted, "medium");
    txt(r, rest.map(t => hm(t.min)).join("  "), big ? 14 : 11, C.white, "semibold", true);
  }
  return box;
}

function statusColor(state) {
  return state === "OK" ? C.green : state === "CACHE" ? C.amber : C.red;
}

function header(w, title, dayLabel, state) {
  const h = w.addStack();
  h.centerAlignContent();
  txt(h, title, 12, C.white, "bold");
  h.addSpacer(6);
  txt(h, dayLabel, 9, C.muted, "semibold");
  h.addSpacer();
  const dot = h.addText("●");
  dot.font = F(8);
  dot.textColor = statusColor(state);
  h.addSpacer(3);
  // Jam saat widget terakhir digambar ulang. Bila data bermasalah, tampilkan statusnya.
  const label = state === "OK" ? clockOf(NOW) : state === "CACHE" ? "CACHE " + clockOf(NOW) : "OFFLINE";
  txt(h, label, 9, state === "OK" ? C.muted : statusColor(state), "semibold");
}

function footer(w, approx) {
  const f = w.addStack();
  f.centerAlignContent();
  txt(f, approx ? "*Jadwal hari kerja, akhir pekan belum tersedia" : FOOTER_TEXT, 8, C.muted);
  f.addSpacer();
  const l = f.addText("LIVE TRAIN ↗");
  l.font = F(8, "semibold");
  l.textColor = C.blue;
  l.url = LIVE_MAP;
}

// ---------------------------------------------------------------------
// Widget per ukuran
// ---------------------------------------------------------------------
function buildScreenWidget(family, routes, data) {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [C.bg1, C.bg2];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  w.url = LIVE_MAP;

  const grid = family === "large" && routes.length > 2;
  const shown = routes.slice(0, grid ? 4 : 2);
  const trains = shown.map(r => upcoming(r.key, 5, data.tt));
  const approx = trains.some(t => t[0] && t[0].approx);
  const j = jkt(0);
  const dayLabel = isOff(j) ? (HOLIDAYS.includes(j.key) ? "WEEKEND" : "WEEKEND") + (approx ? "*" : "") : "WEEKDAY";
  const lines = [...new Set(shown.map(r => r.line))];
  const title = lines.length === 1 ? "LRT " + lines[0] : "LRT JABODEBEK";

  const widths = { 428: 364, 414: 360, 393: 338, 390: 338, 375: 321, 360: 329, 320: 292 };
  const W = widths[Device.screenSize().width] || 338;
  const cardW = Math.floor((W - 24 - 8) / 2);

  if (family === "small") {
    w.setPadding(10, 10, 10, 10);
    w.spacing = 6;
    const h = w.addStack();
    h.centerAlignContent();
    txt(h, title, 11, C.white, "bold");
    h.addSpacer();
    const dot = h.addText("●");
    dot.font = F(8);
    dot.textColor = statusColor(data.state);
    routeCard(w, shown[0], trains[0], "s");
    return w;
  }

  if (family === "large") {
    w.setPadding(14, 12, 12, 12);
    w.spacing = 10;
    header(w, title, dayLabel, data.state);
    if (grid) {
      for (let i = 0; i < shown.length; i += 2) {
        const row = w.addStack();
        row.spacing = 8;
        routeCard(row, shown[i], trains[i], "m", cardW);
        if (shown[i + 1]) routeCard(row, shown[i + 1], trains[i + 1], "m", cardW);
      }
    } else {
      shown.forEach((r, i) => routeCard(w, r, trains[i], "l"));
    }
    w.addSpacer();
    footer(w, approx);
    return w;
  }

  // medium
  w.setPadding(12, 12, 10, 12);
  w.spacing = 8;
  header(w, title, dayLabel, data.state);
  const row = w.addStack();
  row.spacing = 8;
  shown.forEach((r, i) => routeCard(row, r, trains[i], "m", cardW));
  w.addSpacer();
  footer(w, approx);
  return w;
}

function buildLockWidget(family, routes, data) {
  const w = new ListWidget();
  const r = routes[0];
  const t = upcoming(r.key, 3, data.tt);
  const n = t[0];
  const name = `${STATIONS[r.from].name} → ${STATIONS[r.to].name}`;

  if (family === "accessoryInline") {
    w.addText(n ? `LRT ${r.from}→${r.to} ${hm(n.min)}` : "LRT: tidak ada jadwal");
    return w;
  }
  if (family === "accessoryCircular") {
    const s = w.addStack();
    s.layoutVertically();
    s.centerAlignContent();
    txt(s, n ? hm(n.min) : "--:--", 13, Color.white(), "bold", true);
    if (n) timer(s, n.date, 10, Color.white(), "medium");
    return w;
  }
  w.addText(name).font = Font.semiboldSystemFont(11);
  if (!n) {
    w.addText("Tidak ada jadwal").font = Font.systemFont(11);
    return w;
  }
  const row = w.addStack();
  row.bottomAlignContent();
  const tt = row.addText(hm(n.min) + (n.approx ? "*" : ""));
  tt.font = Font.boldMonospacedSystemFont ? Font.boldMonospacedSystemFont(22) : Font.boldSystemFont(22);
  row.addSpacer(6);
  const cd = row.addStack();
  cd.layoutVertically();
  const a = cd.addDate(n.date);
  a.applyTimerStyle();
  a.font = Font.boldSystemFont(12);
  if (t[1]) cd.addText("Kereta selanjutnya " + t.slice(1).map(x => hm(x.min)).join(" ")).font = Font.systemFont(9);
  return w;
}

// ---------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------
async function main() {
  let force = false;
  if (!config.runsInWidget) force = (await chooseInApp()).force;

  const data = await loadTimetables(force);
  const routes = resolveRoutes();

  const family = config.widgetFamily || PREVIEW_SIZE;
  const isLock = family.startsWith("accessory");
  const w = isLock ? buildLockWidget(family, routes, data) : buildScreenWidget(family, routes, data);

  w.refreshAfterDate = new Date(NOW + REFRESH_SECONDS * 1000);

  if (config.runsInWidget) {
    Script.setWidget(w);
  } else if (family === "small") {
    await w.presentSmall();
  } else if (family === "large") {
    await w.presentLarge();
  } else if (isLock) {
    await w.presentAccessoryRectangular();
  } else {
    await w.presentMedium();
  }
  Script.complete();
}

await main();
