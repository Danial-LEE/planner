/* 하루결 플래너 — 동작 (app.js)
   화면·기능을 바꾸려면 Claude에게 요청해 새 파일을 받아 덮어 올리세요. */
(() => {
'use strict';
const VERSION = "v10", VDATE = "2026.12.14";

/* =================================================================
   1. 설정 · 도우미
   ================================================================= */
const FALLBACK = { SKIN: "sage", DAY_START: 6, DAY_END: 24, SLOT: 30, CARRY_DAYS: 30, AUTO_PEN: true,
  COLORS: [["수업", "#f9c98f"], ["업무", "#b9d8f2"], ["개인", "#c4e3b8"], ["약속", "#f6b8bf"]],
  PEN_COLORS: ["#2f3431", "#3f6b55", "#3d6fb6", "#c4553f", "#8a63c9"],
  REVIEW_CATS: [["영화", "#cfc3ec"], ["드라마", "#b9d8f2"], ["책", "#c4e3b8"], ["전시", "#f6c0c6"], ["공연", "#f9c98f"], ["기타", "#e3e1da"]],
  HABITS: [], COVER_TITLE: ["One page", "at a time,", "my days."],
  DATA_FILE: "하루결_플래너_데이터.json", INK_FILE_PREFIX: "하루결_손글씨_", IMG_FILE_PREFIX: "하루결_이미지_" };
const SET = Object.assign({}, FALLBACK, window.PLANNER_DEFAULTS || {}, window.PLANNER_SETTINGS || {});
const CLIENT_ID = String((window.PLANNER_CONFIG || {}).GOOGLE_CLIENT_ID || "").trim();

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const K = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const P = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d || 1); };
const add = (k, n) => { const d = P(k); d.setDate(d.getDate() + n); return K(d); };
const today = () => K(new Date());
const mon = k => { const d = P(k); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return K(d); };
const md = k => { const d = P(k); return `${d.getMonth() + 1}/${d.getDate()}`; };
const nid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const clone = o => JSON.parse(JSON.stringify(o));
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const DOW_EN = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MON_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const isoWeek = k => { const d = P(k); d.setDate(d.getDate() + 3 - (d.getDay() + 6) % 7); const w1 = new Date(d.getFullYear(), 0, 4); return 1 + Math.round(((d - w1) / 864e5 - 3 + (w1.getDay() + 6) % 7) / 7); };
const STEP = [30, 60].includes(+SET.SLOT) ? +SET.SLOT : 30;
const T0 = Math.max(0, Math.min(23, +SET.DAY_START || 0)) * 60;
const T1 = Math.max(T0 / 60 + 1, Math.min(24, +SET.DAY_END || 24)) * 60;
const m2s = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const s2m = s => { const [h, m] = String(s).split(":").map(Number); return h * 60 + (m || 0); };
const COLORS = (Array.isArray(SET.COLORS) && SET.COLORS.length ? SET.COLORS : FALLBACK.COLORS).map(c => [String(c[0]), String(c[1])]);
const CATS = (Array.isArray(SET.REVIEW_CATS) && SET.REVIEW_CATS.length ? SET.REVIEW_CATS : FALLBACK.REVIEW_CATS).map(c => [String(c[0]), String(c[1])]);
const catColor = n => (CATS.find(c => c[0] === n) || CATS[CATS.length - 1])[1];
const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return "Asia/Seoul"; } })();
const LS = "harugyeol-v1";
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
const SKINS = ["sage", "beige", "mist"];

/* =================================================================
   2. 상태 · 문서
   ================================================================= */
const UI = lsGet(LS + "-ui", {});
const S = { docs: {}, view: UI.view || "week", date: today(), skin: SKINS.includes(UI.skin) ? UI.skin : SET.SKIN, wp: 0, rp: 0, note: UI.note || "", gcal: {}, gq: {}, scale: 1 };
const saveUI = () => lsSet(LS + "-ui", { view: S.view, skin: S.skin, note: S.note, pen: { color: PEN.color, size: PEN.size, hl: PEN.hl, hw: PEN.hw, finger: PEN.finger, dock: PEN.dock, fx: PEN.fx, fy: PEN.fy } });
document.documentElement.dataset.skin = S.skin;

const EMPTY_DAY = { dump: "", hl: ["", "", ""], todos: [], plan: [], act: [], memo: "" };
function defOf(id) {
  if (id.startsWith("day-")) return clone(EMPTY_DAY);
  if (id.startsWith("wk-")) return { goal: "", review: "", dump1: "", dump2: "", dump3: "", h: {} };
  if (id.startsWith("mo-")) return { goal: "", review: "", focus: "", acts: ["", "", ""] };
  if (id.startsWith("yr-")) return { keys: [], goals: [] };
  if (id.startsWith("goal-")) return { m: [], g: [] };
  if (id.startsWith("vis-")) return { f: [] };
  if (id.startsWith("rv-")) return { cells: {}, wish: [], cards: [], items: [] };
  if (id.startsWith("ink-")) return { s: [], st: [] };
  if (id.startsWith("n-")) return { t: "", body: "" };
  if (id === "notes") return { list: [] };
  if (id === "cfg") return { habits: (SET.HABITS || []).map(n => ({ id: nid(), name: String(n) })), name: "", cover: { v: "a", img: "" } };
  return {};
}
function doc(id, make) {
  let d = S.docs[id];
  if (!d) { const def = defOf(id); if (!make) return def; d = S.docs[id] = def; }
  if (id.startsWith("day-")) for (const f in EMPTY_DAY) if (d[f] == null) d[f] = clone(EMPTY_DAY[f]);
  return d;
}
const day = (k, make) => doc("day-" + k, make);
const getPath = (o, path) => path.split(".").reduce((a, k) => (a == null ? undefined : a[k]), o);
function setPath(o, path, v) {
  const ks = path.split("."); let cur = o;
  for (let i = 0; i < ks.length - 1; i++) { if (cur[ks[i]] == null || typeof cur[ks[i]] !== "object") cur[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {}; cur = cur[ks[i]]; }
  cur[ks[ks.length - 1]] = v;
}

/* 기기 저장: IndexedDB (손글씨·사진처럼 큰 자료도 저장). 안 되면 localStorage */
const IDB = { db: null,
  open() { return new Promise(res => { try { const r = indexedDB.open("harugyeol", 1); r.onupgradeneeded = () => r.result.createObjectStore("docs"); r.onsuccess = () => { this.db = r.result; res(this.db); }; r.onerror = () => res(null); } catch (e) { res(null); } }); },
  all() { return new Promise(res => { const out = {}; if (!this.db) return res(out); try { const rq = this.db.transaction("docs").objectStore("docs").openCursor(); rq.onsuccess = () => { const c = rq.result; if (c) { out[c.key] = c.value; c.continue(); } else res(out); }; rq.onerror = () => res(out); } catch (e) { res(out); } }); },
  put(map) { if (!this.db) return false; try { const st = this.db.transaction("docs", "readwrite").objectStore("docs"); for (const id in map) st.put(map[id], id); return true; } catch (e) { return false; } } };
const dirtyLocal = new Set(); let lT;
function persist(id) {
  dirtyLocal.add(id); clearTimeout(lT);
  lT = setTimeout(() => {
    const m = {}; dirtyLocal.forEach(i => { if (S.docs[i]) m[i] = S.docs[i]; }); dirtyLocal.clear();
    if (!IDB.put(m) && !lsSet(LS, S.docs)) toast("이 기기의 저장 공간이 부족해요. 구글 드라이브 저장을 켜 주세요.");
  }, 300);
}
function touch(id) {
  if (!S.docs[id]) return; S.docs[id].u = Date.now(); persist(id);
  G.dirtyB.add(bucketOf(id)); chip(); clearTimeout(G.t); G.t = setTimeout(sync, 2000);
}

/* 못 한 일 이어가기 */
function pending(k) {
  const out = [], from = add(k, -(+SET.CARRY_DAYS || 30));
  for (const id in S.docs) {
    if (!id.startsWith("day-")) continue; const dk = id.slice(4); if (dk >= k || dk < from) continue;
    for (const t of S.docs[id].todos || []) if (t.st === "open" && String(t.text).trim()) out.push([dk, t]);
  }
  return out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
}
function move(fromK, t, toK) {
  day(fromK, true); const d = day(toK, true); t.st = "moved"; t.to = toK;
  d.todos.push({ id: nid(), text: t.text, st: "open", from: t.from || fromK, n: (t.n || 0) + 1 });
  touch("day-" + fromK); touch("day-" + toK);
}
const findTodo = (k, id) => day(k, true).todos.find(t => t.id === id);
function delItem(k, list, id) {
  const d = day(k, true), i = d[list].findIndex(x => x.id === id); if (i < 0) return false;
  const [it] = d[list].splice(i, 1); touch("day-" + k); render(true);
  toast(list === "todos" ? "할 일을 지웠어요." : "블록을 지웠어요.", () => { day(k, true)[list].splice(i, 0, it); touch("day-" + k); render(true); });
  return true;
}
function unmove(k, id) {
  const t = findTodo(k, id); if (!t || t.st !== "moved") return;
  const to = t.to, d2 = day(to, true), j = d2.todos.findIndex(x => x.st === "open" && x.text === t.text && (x.from === k || x.from === t.from || !x.from));
  if (j >= 0) { d2.todos.splice(j, 1); touch("day-" + to); }
  t.st = "open"; delete t.to; touch("day-" + k); render(true); toast(`넘기기를 취소했어요${j >= 0 ? ` (${md(to)}에 옮겨진 것도 지웠어요)` : ""}.`);
}

/* =================================================================
   3. 구글 연결 (드라이브 저장 + 캘린더)
   ================================================================= */
const SC_DRIVE = "https://www.googleapis.com/auth/drive.file", SC_CAL = "https://www.googleapis.com/auth/calendar.events";
const DRV = "https://www.googleapis.com/drive/v3/files", UP = "https://www.googleapis.com/upload/drive/v3/files";
const CAL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const G = { token: null, exp: 0, cal: false, drive: false, client: null, files: lsGet(LS + "-files", {}) || {}, busy: false, again: false, dirtyB: new Set(), loaded: new Set(), last: 0, state: "", t: 0 };
(() => { const o = lsGet(LS + "-tok", null); if (o && o.exp > Date.now() + 60000) Object.assign(G, { token: o.t, exp: o.exp, cal: !!o.cal, drive: o.drive !== false }); })();
const was = () => lsGet(LS + "-was", false);
const live = () => !!G.token && G.exp > Date.now() + 30000;
function bucketOf(id) {
  const m = (id.match(/\d{4}-\d{2}/) || [])[0];
  if (id.startsWith("ink-")) return SET.INK_FILE_PREFIX + (m || "기타") + ".json";
  if (id.startsWith("img-")) return SET.IMG_FILE_PREFIX + (m || "기타") + ".json";
  return SET.DATA_FILE;
}
function login() {
  const ga = window.google && google.accounts && google.accounts.oauth2;
  if (!ga) { toast("구글 로그인 도구를 불러오는 중이에요. 잠시 후 다시 눌러 주세요."); return; }
  if (!G.client) G.client = ga.initTokenClient({ client_id: CLIENT_ID, scope: SC_DRIVE + " " + SC_CAL, callback: onToken,
    error_callback: () => { chip(); toast("구글 연결이 취소되었어요. 기록은 이 기기에 계속 저장돼요."); } });
  G.client.requestAccessToken({ prompt: was() ? "" : "consent" });
}
function onToken(r) {
  if (!r || r.error) { toast("구글 연결 실패: " + (r && r.error || "알 수 없음")); return; }
  const ga = google.accounts.oauth2;
  G.token = r.access_token; G.exp = Date.now() + (+r.expires_in || 3600) * 1000;
  G.drive = ga.hasGrantedAllScopes(r, SC_DRIVE); G.cal = ga.hasGrantedAllScopes(r, SC_CAL);
  lsSet(LS + "-tok", { t: G.token, exp: G.exp, cal: G.cal, drive: G.drive }); lsSet(LS + "-was", true);
  if (!G.drive) toast("드라이브 저장 권한이 빠져서 이 기기에만 저장돼요. 다시 연결할 때 드라이브에 체크해 주세요.");
  else if (!G.cal) toast("캘린더 권한이 빠져서 G 버튼은 캘린더 추가 화면을 여는 방식으로 작동해요.");
  S.gcal = {}; S.gq = {}; G.loaded.clear(); sync(); render(true);
}
function logout() {
  if (G.token && window.google && google.accounts) try { google.accounts.oauth2.revoke(G.token, () => {}); } catch (e) {}
  G.token = null; lsSet(LS + "-tok", null); lsSet(LS + "-was", false); S.gcal = {}; render(true); toast("구글 연결을 끊었어요. 기록은 이 기기와 드라이브에 그대로 있어요.");
}
async function gf(url, opt = {}) {
  if (!live()) throw { code: "auth" };
  let r;
  try { r = await fetch(url, Object.assign({}, opt, { headers: Object.assign({ Authorization: "Bearer " + G.token }, opt.headers || {}) })); }
  catch (e) { throw { code: "net" }; }
  if (r.status === 401) { G.token = null; lsSet(LS + "-tok", null); throw { code: "auth" }; }
  if (!r.ok) throw { code: r.status };
  return r;
}
const saveFiles = () => lsSet(LS + "-files", G.files);
async function fid(name, fresh) {
  if (G.files[name] && !fresh) return G.files[name];
  const q = encodeURIComponent(`name='${name.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}' and trashed=false`);
  const j = await (await gf(`${DRV}?q=${q}&spaces=drive&orderBy=modifiedTime%20desc&fields=files(id)`)).json();
  const id = j.files && j.files[0] && j.files[0].id || null;
  if (id) G.files[name] = id; else delete G.files[name];
  saveFiles(); return id;
}
async function readF(name) {
  let id = await fid(name); if (!id) return null;
  try { return await (await gf(`${DRV}/${id}?alt=media`)).json(); }
  catch (e) { if (e.code !== 404) throw e; id = await fid(name, true); return id ? await (await gf(`${DRV}/${id}?alt=media`)).json() : null; }
}
async function writeF(name, obj) {
  const body = JSON.stringify(obj), id = G.files[name] || await fid(name);
  if (id) {
    try { await gf(`${UP}/${id}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "application/json; charset=UTF-8" }, body }); return; }
    catch (e) { if (e.code !== 404) throw e; delete G.files[name]; }
  }
  const b = "harugyeol" + Date.now();
  const mp = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, mimeType: "application/json" })}\r\n--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${body}\r\n--${b}--`;
  const j = await (await gf(`${UP}?uploadType=multipart&fields=id`, { method: "POST", headers: { "Content-Type": "multipart/related; boundary=" + b }, body: mp })).json();
  G.files[name] = j.id; saveFiles();
}
/* 문서마다 더 최근에 고친 쪽을 남깁니다. 다른 기기의 기록을 통째로 덮어쓰지 않습니다. */
function merge(rd) {
  const changed = [];
  for (const id in rd || {}) { const r = rd[id], l = S.docs[id]; if (!r || typeof r !== "object") continue; if (!l || (r.u || 0) > (l.u || 0)) { S.docs[id] = r; changed.push(id); persist(id); } }
  return changed;
}
async function syncBucket(name) {
  const remote = await readF(name), rd = (remote && remote.docs) || {};
  const changed = merge(rd), ids = Object.keys(S.docs).filter(id => bucketOf(id) === name && S.docs[id]);
  if (ids.length && (!remote || ids.some(id => !rd[id] || (S.docs[id].u || 0) > (rd[id].u || 0))))
    await writeF(name, { app: "harugyeol-planner", v: 2, saved: new Date().toISOString(), docs: Object.fromEntries(ids.map(i => [i, S.docs[i]])) });
  G.loaded.add(name); G.dirtyB.delete(name); return changed;
}
async function sync() {
  if (!CLIENT_ID || !live() || !G.drive) { chip(); return; }
  if (G.busy) { G.again = true; return; }
  G.busy = true; G.state = "sync"; chip();
  let changed = [];
  try {
    const names = new Set([SET.DATA_FILE, ...G.dirtyB]); G.dirtyB.clear();
    for (const n of names) changed = changed.concat(await syncBucket(n));
    G.last = Date.now(); G.state = "ok";
  } catch (e) { G.state = e.code === "auth" ? "auth" : e.code === "net" ? "net" : "err"; G.dirtyB.add(SET.DATA_FILE); }
  G.busy = false; chip();
  if (changed.length) afterRemote(changed);
  if (G.again) { G.again = false; sync(); }
}
function afterRemote(ids) {
  if (ids.some(id => !id.startsWith("ink-") && !id.startsWith("img-")) && !document.activeElement?.matches("input,textarea") && !ACT) render(true);
  else { ids.filter(id => id.startsWith("ink-")).forEach(id => { const L = LY.get(id); if (L) { redraw(L); drawStickers(L); } }); refreshImgs(); }
}
async function ensureBucket(name) {
  if (!live() || !G.drive || G.loaded.has(name) || G.busy) return; G.loaded.add(name);
  try { const ch = await syncBucket(name); if (ch.length) afterRemote(ch); } catch (e) { G.loaded.delete(name); }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { if (live()) sync(); else chip(); } else if (G.dirtyB.size && live()) sync(); });
setInterval(() => { if (document.visibilityState === "visible" && live() && Date.now() - G.last > 5 * 60000) sync(); }, 60000);

/* 캘린더 */
const hmOf = iso => { const d = new Date(iso); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
async function gRange(k, n) {
  const key = k + "/" + n; if (!live() || !G.cal || S.gq[key]) return; S.gq[key] = 1;
  try {
    const j = await (await gf(`${CAL}?timeMin=${encodeURIComponent(P(k).toISOString())}&timeMax=${encodeURIComponent(P(add(k, n)).toISOString())}&singleEvents=true&orderBy=startTime&maxResults=250`)).json();
    for (let i = 0; i < n; i++) S.gcal[add(k, i)] = [];
    for (const e of j.items || []) {
      if (e.status === "cancelled") continue; const s = e.start || {}, en = e.end || {};
      const ev = { id: String(e.id || ""), title: String(e.summary || "(제목 없음)"), all: !!s.date, s: s.dateTime ? hmOf(s.dateTime) : "", e: en.dateTime ? hmOf(en.dateTime) : "",
        sDay: s.dateTime ? K(new Date(s.dateTime)) : s.date, eDay: en.dateTime ? K(new Date(en.dateTime)) : add(en.date || s.date, -1) };
      for (let i = 0; i < n; i++) { const d = add(k, i); if (ev.sDay <= d && (ev.all ? ev.eDay >= d : (ev.eDay > d || (ev.eDay === d && ev.e > "00:00")))) S.gcal[d].push(ev); }
    }
  } catch (e) { for (let i = 0; i < n; i++) S.gcal[add(k, i)] = { err: 1 }; S.gq[key] = 0; }
  if (!document.activeElement?.matches("input,textarea") && !ACT && !document.querySelector(".ov")) render(true);
}
const gstamp = (k, hm) => k.replace(/-/g, "") + (hm ? "T" + hm.replace(":", "") + "00" : "");
const endOf = (k, hm) => (hm === "24:00" ? [add(k, 1), "00:00"] : [k, hm]);
function gUrl(o) {
  const u = new URL("https://calendar.google.com/calendar/render");
  u.searchParams.set("action", "TEMPLATE"); u.searchParams.set("text", o.title || "");
  if (o.start) { const [ek, eh] = endOf(o.date, o.end); u.searchParams.set("dates", gstamp(o.date, o.start) + "/" + gstamp(ek, eh)); u.searchParams.set("ctz", TZ); }
  else u.searchParams.set("dates", gstamp(o.date) + "/" + gstamp(add(o.date, 1)));
  return u.href;
}
async function calAdd(o) {
  if (!live() || !G.cal) return false;
  const ev = { summary: o.title || "일정", description: "하루결 플래너에서 추가" };
  if (o.start) { const [ek, eh] = endOf(o.date, o.end); ev.start = { dateTime: `${o.date}T${o.start}:00`, timeZone: TZ }; ev.end = { dateTime: `${ek}T${eh}:00`, timeZone: TZ }; }
  else { ev.start = { date: o.date }; ev.end = { date: add(o.date, 1) }; }
  try { const r = await gf(CAL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ev) }); const j = await r.json().catch(() => ({}));
    toast(`구글 캘린더에 “${ev.summary}”을(를) 넣었어요`); S.gq = {}; delete S.gcal[o.date]; render(true); return j.id ? String(j.id) : true; }
  catch (e) { toast("캘린더에 바로 넣지 못했어요.", gUrl(o), "직접 추가하기"); }
  return true;
}
const calOn = () => live() && G.cal;

/* =================================================================
   4. 알림 · 대화상자
   ================================================================= */
let toastT;
function toast(msg, href, label) {
  document.querySelector(".toast")?.remove();
  const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
  if (typeof href === "function") { const b = document.createElement("button"); b.textContent = label || "되돌리기"; b.style.cssText = "color:#fff;font-weight:700;margin-left:10px;text-decoration:underline"; const fn = href; b.onclick = () => { t.remove(); fn(); }; t.append(b); href = "x"; }
  else if (href) { const a = document.createElement("a"); a.href = href; a.target = "_blank"; a.rel = "noopener"; a.textContent = label || "열기"; t.append(a); }
  document.body.append(t); clearTimeout(toastT); toastT = setTimeout(() => t.remove(), href ? 9000 : 3500);
}
function dialog(html) {
  const ov = document.createElement("div"); ov.className = "ov"; ov.innerHTML = `<div class="dlg" role="dialog" aria-modal="true">${html}</div>`;
  document.body.append(ov); ov.onclick = e => { if (e.target === ov) ov.remove(); };
  const q = s => ov.querySelector(s); const x = q("[data-x]"); if (x) x.onclick = () => ov.remove();
  return { ov, q, close: () => ov.remove() };
}
function chip() {
  const el = $("#chip"); if (!el) return;
  let cls = "", txt;
  if (!CLIENT_ID) txt = "이 기기에 저장";
  else if (!live()) { cls = was() ? "warn" : ""; txt = was() ? "구글 다시 연결" : "구글 연결"; }
  else if (G.state === "sync") { cls = "warn"; txt = "드라이브 저장 중"; }
  else if (G.dirtyB.size) { cls = "warn"; txt = G.state === "err" || G.state === "net" ? "저장 대기 · 다시 시도" : "저장 예정"; }
  else if (G.state === "ok") { cls = "ok"; const d = new Date(G.last); txt = `드라이브 저장됨 ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  else { cls = "ok"; txt = "구글 연결됨"; }
  el.className = "chip " + cls; el.title = txt; el.innerHTML = `<i></i><span>${esc(txt)}</span>`;
}

/* =================================================================
   5. 페이지 조각
   ================================================================= */
const Y = () => P(S.date).getFullYear();
const bi = (id, path, ph, cls, extra) => `<input class="in ${cls || ""}" data-b="${id}|${path}" value="${esc(getPath(doc(id), path) ?? "")}" placeholder="${esc(ph || "")}" ${extra || ""}>`;
const bt = (id, path, ph, style) => `<textarea class="ta" data-b="${id}|${path}" placeholder="${esc(ph || "")}" style="${style || ""}">${esc(getPath(doc(id), path) ?? "")}</textarea>`;
const sheet = (pid, inner, h) => `<div class="sheet"><div class="paper" data-pid="${pid}" data-h="${h || 900}" style="height:${h || 900}px">${inner}</div></div>`;
const ttl = (kind, right, big) => `<div class="ttl"><div class="k"><span>${kind}</span><span>${right}</span></div><h1>${big}</h1></div>`;
function ix(on) {
  const y = Y(), cm = P(S.date).getMonth() + 1;
  const a = [["cover", "Cover"], ["map", "Map"], ["goal", "Goal"], ["year", String(y)], ["info", "Info"], ["color", "Color"]];
  const b = [["week", "Week"], ["rtrack", "Review"], ["note", "Note"]];
  const btn = ([k, n]) => `<button data-go="${k}" class="${on === k ? "on" : ""}">${n}</button>`;
  return `<nav class="ix"><div class="grp">${a.map(btn).join("")}</div><div class="ms grp">${Array.from({ length: 12 }, (_, i) => `<button data-mo="${y}-${pad(i + 1)}" class="${on === "month" && cm === i + 1 ? "on" : ""}">${i + 1}</button>`).join("")}</div><div class="grp" style="border-right:0">${b.map(btn).join("")}</div><button class="brand" data-go="cover">하루결</button></nav>`;
}
const frame = (pid, side, main, on, h) => sheet(pid, `<div class="pg"><aside class="side">${side}</aside><div class="main">${ix(on)}${main}</div></div>`, h);
function mini(k, mode) {
  const d = P(k), first = K(new Date(d.getFullYear(), d.getMonth(), 1)), st = mon(first), tk = today(), wk = mon(k);
  let h = ["M", "T", "W", "T", "F", "S", "S"].map(x => `<b>${x}</b>`).join("");
  for (let i = 0; i < 42; i++) { const c = add(st, i), cd = P(c); if (i >= 35 && cd.getMonth() !== d.getMonth()) break;
    const cls = [cd.getMonth() !== d.getMonth() ? "o" : "", cd.getDay() === 0 ? "su" : "", c === tk ? "t" : "", mode === "week" && mon(c) === wk ? "wk" : ""].join(" ");
    h += `<button class="${cls}" data-day="${c}">${cd.getDate()}</button>`; }
  return `<div class="mini">${h}</div>`;
}
const gLink = (o, cls) => `<a class="${cls}" href="${esc(gUrl(o))}" target="_blank" rel="noopener" data-g="${esc(JSON.stringify(o))}" title="구글 캘린더에 추가">G</a>`;

function todos(k, rows, withG) {
  const d = day(k); let h = "";
  for (const t of d.todos) {
    const st = t.st || "open";
    const tag = st === "moved" ? `<span class="x">→${md(t.to)}</span>` : t.from ? `<span class="x f" title="${esc(md(t.from))}부터 이어온 일">↻${t.n > 1 ? t.n : ""}</span>` : "";
    h += `<div class="td ${st}" data-k="${k}" data-id="${esc(t.id)}"><button class="c" data-a="${st === "moved" ? "um" : "tg"}" title="${st === "moved" ? "넘기기 취소" : "완료"}" aria-label="${st === "moved" ? "넘기기 취소" : "완료 표시"}"></button><input value="${esc(t.text)}" data-todo ${st === "moved" ? "readonly" : ""}>${tag}${st === "open" ? `${withG ? gLink({ title: t.text, date: k }, "gi") : ""}<button class="mv" data-a="tm" title="다음 날로 넘기기">→</button>` : ""}<button class="del" data-a="td" title="지우기" aria-label="지우기">×</button></div>`;
  }
  const hm = d.hm || {};
  for (let i = d.todos.length; i < Math.max(rows, d.todos.length + 1); i++) h += `<div class="td new ${hm[i] ? "hm-" + hm[i] : ""}"><button class="c" data-a="hm" data-k="${k}" data-i="${i}" aria-label="완료 표시"></button><input data-new="${k}" aria-label="할 일 추가"></div>`;
  return h;
}
function timeline(k) {
  const d = day(k), H = (T1 - T0) / 60, span = T1 - T0, tk = today();
  const pos = (s, e) => `top:${(s - T0) / span * 100}%;height:${Math.max(STEP, e - s) / span * 100}%`;
  const blk = (b, kind) => `<div class="blk ${b.e - b.s >= 90 ? "tall" : ""}" data-b="${esc(b.id)}" data-kind="${kind}" style="${pos(b.s, b.e)};background:${esc(b.c)}">${esc(b.t || "")}${b.ok ? `<span class="ok">✓</span>` : ""}</div>`;
  const ev = Array.isArray(S.gcal[k]) ? S.gcal[k].map((e, gi) => { if (e.all) return ""; const s = Math.max(T0, e.sDay < k ? T0 : s2m(e.s)), en = Math.min(T1, e.eDay > k ? T1 : s2m(e.e));
    if (en <= s || d.plan.some(b => b.t === e.title && Math.abs(b.s - s) < 60)) return "";
    return `<div class="blk gev" data-gi="${gi}" data-k="${k}" style="${pos(s, en)}" title="구글 캘린더 일정">${esc(e.title)}<span class="gb">G</span></div>`; }).join("") : "";
  const nm = new Date(), nowM = nm.getHours() * 60 + nm.getMinutes();
  return `<div class="tl" style="--hh:${100 / H}%"><div class="hrs" style="display:grid;grid-template-rows:repeat(${H},1fr)">${Array.from({ length: H }, (_, i) => `<div>${((T0 / 60 + i) % 12) || 12}</div>`).join("")}</div>
    <div class="lane" data-lane="plan" data-k="${k}">${ev}${d.plan.map(b => blk(b, "plan")).join("")}</div><div class="lane fix" data-lane="act" data-k="${k}">${d.act.map(b => blk(b, "act")).join("")}</div>
    ${k === tk && nowM >= T0 && nowM <= T1 ? `<div class="now" style="top:${(nowM - T0) / span * 100}%"></div>` : ""}</div>`;
}
function habits(m) {
  const w = doc("wk-" + m), hab = doc("cfg").habits || [];
  return `<div class="lab c">habit tracker</div><table class="hab"><thead><tr><th></th>${["M", "T", "W", "T", "F", "S", "S"].map(x => `<th>${x}</th>`).join("")}<th></th></tr></thead><tbody>${hab.map(hb => { const arr = (w.h && w.h[hb.id]) || [];
    return `<tr><td title="${esc(hb.name)}">${esc(hb.name)}</td>${[0, 1, 2, 3, 4, 5, 6].map(i => `<td><button class="hc ${arr[i] ? "on" : ""}" data-a="hab" data-h="${esc(hb.id)}" data-i="${i}" aria-label="${esc(hb.name)}"></button></td>`).join("")}<td><button data-a="habdel" data-h="${esc(hb.id)}" style="color:#c3c9c5;font-size:11px">×</button></td></tr>`; }).join("")}</tbody></table>
    <div class="habadd"><input data-habadd placeholder="+ 습관 추가"></div>`;
}

/* ---------- 표지 ---------- */
function coverArt(v) {
  if (v === "b") return `<svg viewBox="0 0 1000 882" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="1000" height="882" fill="var(--frame)"/>
    <polygon points="0,520 1000,430 1000,882 0,882" fill="var(--tint)"/>
    <polygon points="0,520 1000,430 1000,446 0,538" fill="#fff" opacity=".5"/>
    <g transform="translate(160 455) rotate(-6)"><rect x="8" y="14" width="560" height="330" rx="6" fill="#0000000f"/>
      <rect width="560" height="330" rx="6" fill="#fff"/><line x1="280" y1="0" x2="280" y2="330" stroke="var(--line)" stroke-width="3"/>
      ${Array.from({ length: 9 }, (_, i) => `<line x1="24" x2="256" y1="${60 + i * 28}" y2="${60 + i * 28}" stroke="var(--line)" stroke-width="2"/><line x1="304" x2="536" y1="${60 + i * 28}" y2="${60 + i * 28}" stroke="var(--line)" stroke-width="2"/>`).join("")}
      <text x="28" y="40" font-family="Cormorant Garamond,serif" font-size="26" fill="var(--acc)">Week 01</text>
      <rect x="320" y="66" width="120" height="18" rx="9" fill="#f9c98f" opacity=".85"/><rect x="350" y="122" width="150" height="18" rx="9" fill="#b9d8f2" opacity=".85"/><rect x="320" y="178" width="96" height="18" rx="9" fill="#c4e3b8" opacity=".85"/><rect x="380" y="234" width="130" height="18" rx="9" fill="#cfc3ec" opacity=".85"/>
      ${[0, 1, 2, 3].map(i => `<rect x="30" y="${74 + i * 56}" width="11" height="11" rx="2" fill="none" stroke="var(--acc)" stroke-width="2"/>`).join("")}</g>
    <g transform="translate(700 590) rotate(28)"><rect width="250" height="16" rx="3" fill="var(--deep)"/><polygon points="250,0 285,8 250,16" fill="#e9d3b4"/><polygon points="275,5 285,8 275,11" fill="#333"/></g>
    <circle cx="840" cy="350" r="70" fill="#fff"/><circle cx="840" cy="350" r="56" fill="var(--tint2)"/><circle cx="840" cy="350" r="44" fill="#c8a98a" opacity=".55"/><rect x="900" y="338" width="34" height="22" rx="10" fill="none" stroke="#fff" stroke-width="10"/>
    <g opacity=".28" fill="#fff"><polygon points="560,0 640,0 360,882 280,882"/><polygon points="700,0 740,0 460,882 420,882"/></g>
    <g fill="var(--acc)" opacity=".8"><ellipse cx="90" cy="300" rx="22" ry="60" transform="rotate(-30 90 300)"/><ellipse cx="140" cy="250" rx="20" ry="62" transform="rotate(10 140 250)"/><ellipse cx="60" cy="380" rx="18" ry="50" transform="rotate(-60 60 380)"/></g>
    <rect x="70" y="400" width="110" height="120" rx="10" fill="var(--deep)" opacity=".85"/></svg>`;
  return `<svg viewBox="0 0 1000 882" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="var(--tint)"/></linearGradient></defs>
    <rect width="1000" height="882" fill="var(--frame)"/>
    <rect y="720" width="1000" height="162" fill="var(--tint)"/><rect y="712" width="1000" height="10" fill="#fff" opacity=".7"/>
    <path d="M290 640V300a210 210 0 0 1 420 0v340z" fill="url(#sky)"/>
    <path d="M290 640 C380 560 470 590 560 540 C620 510 670 530 710 500 V640Z" fill="var(--acc)" opacity=".28"/>
    <path d="M290 640 C350 600 420 610 480 590 C560 570 640 600 710 580 V640Z" fill="var(--acc)" opacity=".4"/>
    <circle cx="600" cy="250" r="34" fill="#fff" opacity=".9"/>
    <path d="M290 640V300a210 210 0 0 1 420 0v340z" fill="none" stroke="#fff" stroke-width="18"/>
    <line x1="500" y1="92" x2="500" y2="640" stroke="#fff" stroke-width="12"/><line x1="290" y1="420" x2="710" y2="420" stroke="#fff" stroke-width="12"/>
    <rect x="262" y="636" width="476" height="24" rx="3" fill="#fff"/><rect x="270" y="660" width="460" height="10" fill="#0000000d"/>
    <rect x="300" y="596" width="96" height="14" fill="var(--deep)" opacity=".75"/><rect x="306" y="582" width="84" height="14" fill="#e9d3b4"/><rect x="296" y="610" width="104" height="26" fill="var(--acc)" opacity=".8"/>
    <polygon points="600,580 668,580 660,636 608,636" fill="var(--deep)"/>
    <g fill="var(--acc)"><ellipse cx="634" cy="530" rx="15" ry="48" transform="rotate(-22 634 530)"/><ellipse cx="660" cy="540" rx="13" ry="44" transform="rotate(28 660 540)"/><ellipse cx="612" cy="550" rx="12" ry="36" transform="rotate(-55 612 550)"/><ellipse cx="648" cy="506" rx="11" ry="40" transform="rotate(5 648 506)"/></g>
    <polygon points="300,722 700,722 840,882 160,882" fill="#fff" opacity=".35"/>
    <line x1="100" y1="0" x2="100" y2="720" stroke="#ffffff55" stroke-width="2"/><line x1="900" y1="0" x2="900" y2="720" stroke="#ffffff55" stroke-width="2"/></svg>`;
}
function coverView() {
  const c = doc("cfg"), cv = c.cover || {}, v = cv.v === "b" ? "b" : "a", t = Array.isArray(SET.COVER_TITLE) ? SET.COVER_TITLE : FALLBACK.COVER_TITLE;
  const menu = [["map", "INDEX & MAP"], ["goal", "GOAL"], ["year", "YEARLY"], ["month", "MONTHLY PLAN"], ["week", "WEEKLY PLAN"], ["day", "DAILY PLAN"], ["rtrack", "REVIEW"], ["note", "NOTE"], ["info", "INFORMATION"]];
  return sheet("cover", `<div class="cover ${v}"><div class="art">${cv.img ? imgTag(cv.img) : coverArt(v)}</div>
    <div class="pane"><h1>${esc(t[0] || "")}<br><i>${esc(t[1] || "")}</i><br>${esc(t[2] || "")}</h1><div class="yr">${Y()}</div>
      <div class="nm"><span>Name</span>${bi("cfg", "name", "")}</div>
      <div class="menu"><span class="k">Index</span>${menu.map(([k, n]) => `<button data-go="${k}">${n}</button>`).join("")}
      <div style="display:flex;gap:6px;margin-top:14px;letter-spacing:0">${["a", "b"].map(x => `<button class="cat ${v === x ? "on" : ""}" data-a="cv" data-v="${x}">${x === "a" ? "기본표지" : "추가표지"}</button>`).join("")}
      <button class="cat" data-a="pick" data-p="cfg|cover.img" data-max="1600">내 이미지</button>${cv.img ? `<button class="cat" data-a="setv" data-p="cfg|cover.img" data-v="">기본 그림</button>` : ""}</div>
      <div class="ver">하루결 ${VERSION} · ${VDATE} 업데이트</div></div></div></div>`);
}

/* ---------- 주간 (세 페이지) ---------- */
/* 하루 칸(dcol)은 주간과 일간이 같은 크기·같은 필기를 씁니다. 일간은 이 칸을 DZ배 확대해서 보여 줍니다. */
const DCW = 1160 / 3, DCH = 848, DZ = 1.75;
function dayCol(k, zoom) {
  const d = day(k), dd = P(k), tk = today(), pend = k === tk ? pending(k).length : 0;
  return `<div class="dcol" data-dk="${k}" data-z="${zoom || 1}" ${zoom ? `style="width:${DCW}px;height:${DCH}px;transform:scale(${zoom});transform-origin:0 0"` : ""}><div class="dh"><div class="d ${k === tk ? "today" : ""}"><button data-day="${k}"><b>${DOW_EN[dd.getDay()]}</b>&nbsp; ${dd.getMonth() + 1}. ${dd.getDate()}.</button>
      <span class="r">${pend ? `<button class="cy" data-a="carry" data-k="${k}" title="지난 날 못 한 일 ${pend}개 가져오기">↻${pend}</button>` : ""}${gLink({ title: "", date: k }, "gi")}</span></div><div class="pfd">plan · fix · done</div></div>
    <div class="dbody"><div class="left"><div class="hlb"><div class="lab">today's high-light</div>${[0, 1, 2].map(i => `<div class="hlr"><span>${i + 1}</span>${bi("day-" + k, "hl." + i, "", d.hl[i] ? "v" : "")}</div>`).join("")}</div>
      <div class="tdb"><div class="lab">to-do list</div>${todos(k, 17, !!zoom)}</div></div>${timeline(k)}</div>
    <div class="memo gridbg"><div class="lab">memo · day · log</div>${bt("day-" + k, "memo", "")}</div></div>`;
}
function weekPage(m, p) {
  const y = P(m).getFullYear(), idxs = p === 1 ? [0, 1, 2] : p === 2 ? [3, 4, 5] : [6], wid = "wk-" + m;
  const side = ttl("Weekly planner", `${y} ${pad(P(m).getMonth() + 1)}`, `Week ${pad(isoWeek(m))}`) + mini(m, "week") + (p === 1 ? `<div style="border-top:1px solid var(--line)">${habits(m)}</div>` : "")
    + `<div class="box gridbg" style="flex:1;border-top:1px solid var(--line);display:grid;grid-template-rows:auto 1fr"><div class="lab c">brain dump</div>${bt(wid, "dump" + p, "")}</div>`;
  const note = p === 3 ? `<div class="dcol" style="grid-template-rows:34px 1fr"><div class="dh" style="grid-template-columns:1fr"><div class="d" style="border:0"><b>weekly note</b></div></div>
    <div class="gridbg" style="display:grid;grid-template-rows:auto 92px auto 1fr;min-height:0"><div class="lab"><em>goal</em> 이번 주 목표</div>${bt(wid, "goal", "")}<div class="lab"><em>review</em> 잘한 점 · 아쉬운 점 · 다음 주에 바꿀 것</div>${bt(wid, "review", "")}</div></div>` : "";
  return frame(`w-${m}-${p}`, side, `<div class="days" style="grid-template-columns:${p === 3 ? "1fr 2fr" : "repeat(3,1fr)"}">${idxs.map(i => dayCol(add(m, i))).join("")}${note}</div>`, "week");
}
const weekView = () => { const m = mon(S.date); gRange(m, 7); return [1, 2, 3].map(p => weekPage(m, p)).join(""); };

/* ---------- 일간 ---------- */
function dayView() {
  const k = S.date, d = day(k), dt = P(k), pend = k >= today() ? pending(k) : [], g = S.gcal[k];
  gRange(mon(k), 7); migrateDaily(k);
  const H = Math.round(18 + 34 + DCH * DZ);
  const gl = !CLIENT_ID ? `<p class="hint" style="padding:0 14px">config.js에 클라이언트 ID를 넣고 연결하면 그날 구글 일정이 보여요.</p>`
    : !calOn() ? `<p class="hint" style="padding:0 14px">위쪽 상태 표시를 눌러 구글에 연결하면 그날 일정이 보여요.</p>`
    : !Array.isArray(g) ? `<p class="hint" style="padding:0 14px">${g && g.err ? "일정을 불러오지 못했어요." : "불러오는 중…"}</p>`
    : g.length ? g.map((e, i) => `<div class="kd" style="font-size:13px;height:32px"><span style="width:86px;color:var(--mute);font:400 11px var(--latin)">${e.all ? "all day" : esc(e.s + "–" + e.e)}</span><span style="flex:1">${esc(e.title)}</span>${e.all ? "" : `<button data-a="g2plan" data-i="${i}" style="color:var(--acc);font-size:12px;font-weight:700">plan에</button>`}</div>`).join("")
    : `<p class="hint" style="padding:0 14px">이날 구글 일정이 없어요.</p>`;
  const list = d.todos.filter(t => t.st !== "moved"), done = list.filter(t => t.st === "done").length, mins = a => a.reduce((x, b) => x + b.e - b.s, 0), hh = m => (m / 60).toFixed(m % 60 ? 1 : 0) + "h";
  const old = S.docs["ink-" + k] && S.docs["ink-" + k].png ? `<div style="position:relative;height:420px;border-top:1px solid var(--line)"><div class="lab"><em>memo</em> 예전 손글씨 메모</div><img class="oldink" data-old="ink-${k}" src="${esc(S.docs["ink-" + k].png)}" alt="" style="position:absolute;left:0;top:28px;width:100%;pointer-events:none"></div>` : "";
  const side = ttl("Daily planner", `${dt.getFullYear()}.${pad(dt.getMonth() + 1)}`, `${MON_EN[dt.getMonth()].slice(0, 3)} ${dt.getDate()}`) + mini(k, "day")
    + (pend.length ? `<div style="margin:4px 12px;padding:8px 10px;border:1px dashed var(--red);border-radius:8px;font-size:12px;display:flex;align-items:center;gap:8px"><span>지난 날 못 끝낸 일 <b>${pend.length}개</b></span><button class="cy" style="margin-left:auto;padding:4px 10px" data-a="carry" data-k="${k}">이어서 하기</button></div>` : "")
    + `<div style="border-top:1px solid var(--line);padding-bottom:6px"><div class="lab"><em>today</em> 오늘 기록</div><div class="stat"><span>할 일 완료</span><b>${done}/${list.length}</b></div><div class="stat"><span>plan · fix</span><b>${hh(mins(d.plan))} · ${hh(mins(d.act))}</b></div></div>`
    + `<div style="border-top:1px solid var(--line)">${habits(mon(k))}</div>`
    + `<div class="box gridbg" style="flex:1;border-top:1px solid var(--line)"></div>`;
  const main = `<div style="display:grid;grid-template-columns:${DCW * DZ}px 1fr;min-height:0">
    <div style="width:${DCW * DZ}px;height:${DCH * DZ}px;overflow:hidden;border-right:1px solid var(--line)">${dayCol(k, DZ)}</div>
    <div style="display:flex;flex-direction:column;min-height:0">
      <div><div class="lab"><em>calendar</em> 구글 캘린더 ${gLink({ title: "", date: k }, "gi")}</div>${gl}</div>
      <div class="box gridbg" style="flex:1;border-top:1px solid var(--line);display:grid;grid-template-rows:auto 1fr;min-height:0"><div class="lab c">brain dump · note</div>${bt("day-" + k, "dump", "")}</div>${old}</div></div>`;
  return frame("dd-" + k, side, main, "week", H);
}
/* v8까지 일간 페이지에 쓴 손글씨를 새 배치로 옮깁니다 (한 번만). */
function migrateDaily(k) {
  const o = S.docs["ink-d-" + k]; if (!o || o.mig >= 2 || !(o.s || []).length && !(o.st || []).length) return;
  const pg = doc("ink-dd-" + k, true), dy = doc("ink-day-" + k, true), RX = 938.7 + 16, first = !o.mig, memo = [];
  const sig = p => p.slice(0, 6).map(v => Math.round(v)).join(",");
  for (const st of o.s || []) { const p = st.p, x0 = p[0], c = clone(st);
    if (x0 >= 1007) { memo.push(c); continue; }
    if (!first) continue;
    if (x0 < 262) pg.s.push(c);
    else { const left = x0 < 592; for (let i = 0; i < p.length; i += 3) { c.p[i] = left ? (p[i] - 262) * 193.3 / 330 : 193.3 + (p[i] - 592) * 193.3 / 415; c.p[i + 1] = 34 + (p[i + 1] - 68) * 646 / 814; } c.w = st.w * 0.6; dy.s.push(c); } }
  if (!first && memo.length) { /* v9에서 오른쪽 칸으로 옮겼던 것은 걷어 냄 */
    const gone = new Set(memo.map(c => { const q = c.p.slice(); for (let i = 0; i < q.length; i += 3) q[i] = q[i] - 1007 + RX; return sig(q); }));
    pg.s = (pg.s || []).filter(st => !gone.has(sig(st.p))); }
  if (memo.length) { /* memo · day · log 칸(하루 칸 아래쪽)에 맞춰 넣기 */
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const c of memo) for (let i = 0; i < c.p.length; i += 3) { x0 = Math.min(x0, c.p[i]); x1 = Math.max(x1, c.p[i]); y0 = Math.min(y0, c.p[i + 1]); y1 = Math.max(y1, c.p[i + 1]); }
    const sc = Math.min(1, 370 / Math.max(1, x1 - x0), 136 / Math.max(1, y1 - y0));
    for (const c of memo) { for (let i = 0; i < c.p.length; i += 3) { c.p[i] = r1(8 + (c.p[i] - x0) * sc); c.p[i + 1] = r1(DCH - 168 + 28 + (c.p[i + 1] - y0) * sc); } c.w = r1(c.w * Math.max(0.5, sc)); dy.s.push(c); } }
  if (first) for (const st of o.st || []) pg.st.push(clone(st));
  o.mig = 2; touch("ink-d-" + k); touch("ink-dd-" + k); touch("ink-day-" + k);
}

/* ---------- 월간 ---------- */
function monthView() {
  const dt = P(S.date), y = dt.getFullYear(), mo = dt.getMonth(), mid = `mo-${y}-${pad(mo + 1)}`, first = K(new Date(y, mo, 1)), st = mon(first), tk = today();
  let cells = "", tot = 0, dn = 0, mv = 0, pm = 0, am = 0, rows = 0;
  for (let i = 0; i < 42; i++) { const k = add(st, i), dd = P(k); if (i % 7 === 0) { if (i >= 28 && dd.getMonth() !== mo) break; rows++; }
    const x = day(k), list = x.todos.filter(t => t.st !== "moved"), inM = dd.getMonth() === mo;
    if (inM) { tot += list.length; dn += list.filter(t => t.st === "done").length; mv += x.todos.filter(t => t.st === "moved").length; pm += x.plan.reduce((a, b) => a + b.e - b.s, 0); am += x.act.reduce((a, b) => a + b.e - b.s, 0); }
    cells += `<div class="mc ${inM ? "" : "out"} ${dd.getDay() === 0 ? "su" : ""} ${k === tk ? "today" : ""}"><button class="n" data-day="${k}">${dd.getDate()}</button>${x.hl.filter(Boolean).slice(0, 1).map(h => `<span class="t s">${esc(h)}</span>`).join("")}${list.slice(0, 4).map(t => `<span class="t ${t.st === "done" ? "d" : ""}">${esc(t.text)}</span>`).join("")}</div>`; }
  const h = m => (m / 60).toFixed(m % 60 ? 1 : 0) + "h";
  const side = ttl("Monthly planner", String(y), MON_EN[mo])
    + `<div style="border-bottom:1px solid var(--line);height:150px;display:grid;grid-template-rows:auto 1fr"><div class="lab"><em>goal</em> 이번 달 목표</div>${bt(mid, "goal", "")}</div>`
    + `<div style="border-bottom:1px solid var(--line)"><div class="lab"><em>3 actions</em> 이번 달 실천</div>${[0, 1, 2].map(i => `<div class="hlr"><span>${i + 1}</span>${bi(mid, "acts." + i, "")}</div>`).join("")}</div>`
    + `<div style="border-bottom:1px solid var(--line);padding-bottom:6px"><div class="lab"><em>record</em> ${mo + 1}월 기록</div><div class="stat"><span>할 일 완료</span><b>${dn}/${tot}${tot ? ` (${Math.round(dn / tot * 100)}%)` : ""}</b></div><div class="stat"><span>넘긴 일</span><b>${mv}건</b></div><div class="stat"><span>계획 · 실제 시간</span><b>${h(pm)} · ${h(am)}</b></div></div>`
    + `<div class="box gridbg" style="flex:1;display:grid;grid-template-rows:auto 1fr"><div class="lab"><em>review</em> 월간 회고</div>${bt(mid, "review", "")}</div>`;
  const main = `<div style="display:grid;grid-template-rows:44px 1fr;min-height:0"><div class="focus"><span>monthly focus</span>${bi(mid, "focus", "이번 달에 가장 집중할 것")}</div>
    <div class="mg" style="--rows:${rows}">${["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map(x => `<div class="dw">${x}</div>`).join("")}${cells}</div></div>`;
  return frame(`m-${y}-${pad(mo + 1)}`, side, main, "month");
}

/* ---------- 연간 · 맵 · 정보 ---------- */
function yearView() {
  const y = Y(), id = "yr-" + y;
  const side = ttl("Calendar", "key dates", String(y)) + `<div class="lab"><em>key dates</em> 중요한 날</div>`
    + Array.from({ length: 24 }, (_, i) => `<div class="kd">${bi(id, `keys.${i}.d`, i ? "" : "3.2")}${bi(id, `keys.${i}.t`, i ? "" : "개학식")}</div>`).join("");
  const main = `<div class="yg">${MON_EN.map((n, i) => `<div class="ym"><h3><button data-mo="${y}-${pad(i + 1)}">${i + 1}&nbsp; ${n}</button></h3>${mini(`${y}-${pad(i + 1)}-01`, "")}</div>`).join("")}</div>`;
  return frame("year-" + y, side, main, "year");
}
function mapView() {
  const y = Y();
  const links = [["cover", "표지"], ["goal", "만다라트 · 목표"], ["vision", "비전보드"], ["year", "연간 · 중요한 날"], ["rtrack", "리뷰 트래커"], ["rwish", "Wish & rating"], ["review", "리뷰"], ["note", "노트"], ["info", "사용법"]];
  const side = ttl("Index & map", String(y), "Map") + `<div style="padding:6px 0">${links.map(([k, n]) => `<button class="nt" style="display:block;width:100%;text-align:left;padding:9px 18px;border-bottom:1px solid var(--line2);font-size:13.5px" data-go="${k}">${n}</button>`).join("")}</div>`;
  const main = `<div class="map">${MON_EN.map((n, i) => { const first = `${y}-${pad(i + 1)}-01`, last = K(new Date(y, i + 1, 0)); let w = mon(first), ws = "";
    while (w <= last) { ws += `<button class="wkl" data-wk="${w}">Week ${pad(isoWeek(w))} · ${md(w)}–${md(add(w, 6))}</button>`; w = add(w, 7); }
    return `<div class="ym"><h3><button class="ml" data-mo="${y}-${pad(i + 1)}">${i + 1}&nbsp; ${n}</button></h3>${ws}</div>`; }).join("")}</div>`;
  return frame("map-" + y, side, main, "map");
}
function infoView() {
  const tips = [
    ["구글 캘린더 G", "날짜 옆 G를 누르면 그날 일정을 구글 캘린더에 추가해요. 할 일·시간 블록의 G는 그 내용과 시간으로 바로 등록돼요."],
    ["today's high-light", "오늘 가장 집중할 세 가지를 적어요. 적은 칸에는 형광펜이 칠해져요."],
    ["to-do list", "빈 줄에 바로 적으면 할 일이 생겨요. 네모를 누르면 ✓, → 를 누르면 다음 날로 넘어가요. 오늘 칸의 ↻ 숫자를 누르면 지난 날 못 한 일을 한 번에 가져와요."],
    ["plan · fix · done", "왼쪽 plan 칸을 누르면 계획, 오른쪽 fix 칸을 누르면 실제로 한 일이 생겨요. 끝낸 계획은 ✓ 완료로 표시하고, ‘실제로 옮기기’로 fix에 복사할 수 있어요."],
    ["memo · day · log", "그날의 생각, 감정, 감사한 일을 짧게 기록해요. 손글씨로 써도 좋아요."],
    ["brain dump", "떠오르는 생각과 아이디어를 일단 모아 두는 칸이에요."],
    ["펜으로 쓰기", "S펜을 화면에 대면 펜 모드가 켜지고, 펜 도구가 위쪽 막대에 붙어요. ⧉ 버튼으로 떼어 내 원하는 곳으로 옮길 수 있어요. 손가락으로 쓸어 넘기면 스크롤, 톡 누르면 글자 입력이에요."],
    ["Daily = 하루 칸 확대", "Daily는 Weekly의 하루 칸을 크게 펼친 페이지예요. 어느 쪽에 쓰든 손글씨·형광펜·메모가 양쪽에 똑같이 보여요."],
    ["목차 ☰", "왼쪽 위 ☰을 누르면 목표(만다라트·비전보드), 리뷰, 노트, 표지, 테마, 백업으로 바로 갈 수 있어요."]];
  const side = ttl("Information", String(Y()), "Information") + `<div style="padding:16px 18px;font-size:12.5px;line-height:1.75;color:#6d7570">하루결은 하루를 계획하고(plan), 고치고(fix), 끝낸 것을 확인하는(done) 플래너예요.<br><br>기록은 이 기기와 내 구글 드라이브에만 저장돼요.<br><br>상단 숫자 1–12는 월간, WEEK는 이번 주, 날짜를 누르면 하루 페이지로 가요.</div>`;
  const main = `<div style="display:grid;grid-template-columns:1fr 1fr;align-content:start;padding:18px 10px;gap:8px 0">${tips.map((t, i) => `<div class="tip"><b><i>${i + 1}</i>${esc(t[0])}</b><p>${esc(t[1])}</p></div>`).join("")}</div>`;
  return frame("info", side, main, "info");
}

/* ---------- 목표: 만다라트 · 비전보드 ---------- */
function goalView() {
  const y = Y(), id = "goal-" + y, g = doc(id), m = g.m || [];
  const side = ttl("My goals", String(y), "My goals") + `<div class="lab"><em>yearly goals</em> 올해의 목표</div>${[0, 1, 2].map(i => `<div class="hlr"><span>${i + 1}</span>${bi(id, "g." + i, "")}</div>`).join("")}
    <div style="padding:14px 18px;font-size:12px;line-height:1.7;color:#6d7570">만다라트: 가운데에 핵심 목표, 둘레 8칸에 세부 목표를 적으면 바깥 8개 묶음의 가운데로 옮겨져요. 각 묶음에 실천 행동 8개를 채워요.</div>
    <button class="sbtn" data-go="vision">비전보드로 →</button>`;
  let blocks = "";
  for (let b = 0; b < 9; b++) { let cells = "";
    for (let c = 0; c < 9; c++) { const i = b * 9 + c;
      if (b !== 4 && c === 4) cells += `<textarea class="k" readonly tabindex="-1">${esc(m[36 + b] || "")}</textarea>`;
      else cells += `<textarea class="${b === 4 && c === 4 ? "core" : b === 4 ? "k" : ""}" data-b="${id}|m.${i}" placeholder="${b === 4 && c === 4 ? "핵심 목표" : ""}">${esc(m[i] || "")}</textarea>`; }
    blocks += `<div class="mb">${cells}</div>`; }
  return frame("goal-" + y, side, `<div class="man">${blocks}</div>`, "goal");
}
function visionView() {
  const y = Y(), id = "vis-" + y, f = doc(id).f || [];
  const side = ttl("My goals", String(y), "Vision board") + `<div style="padding:14px 18px;font-size:12px;line-height:1.7;color:#6d7570">이루고 싶은 장면을 사진으로 모아 두세요. 칸을 누르면 사진을 넣을 수 있어요. 펜 모드의 ‘사진·스티커’로 자유롭게 붙여도 돼요.</div><button class="sbtn" data-go="goal">← 만다라트</button>`;
  const main = `<div class="vb">${Array.from({ length: 6 }, (_, i) => `<div class="vf"><button class="ph" data-a="pick" data-p="${id}|f.${i}.img" data-max="900">${f[i] && f[i].img ? imgTag(f[i].img) : "+ 사진"}</button>${bi(id, `f.${i}.cap`, "이루고 싶은 것")}</div>`).join("")}</div>`;
  return frame("vision-" + y, side, main, "goal");
}

/* ---------- 리뷰 ---------- */
const rvSub = on => `<div style="display:flex;gap:4px;padding:10px 12px 4px;flex-wrap:wrap">${[["rtrack", "TRACKER"], ["rwish", "WISH & RATING"], ["review", "REVIEW"]].map(([k, n]) => `<button class="cat ${on === k ? "on" : ""}" style="font:500 10px var(--latin);letter-spacing:.06em" data-go="${k}">${n}</button>`).join("")}</div>`;
const stars = (id, path) => { const v = +getPath(doc(id), path) || 0; return `<div class="stars">${[1, 2, 3, 4, 5].map(n => `<button class="${n <= v ? "on" : ""}" data-a="setv" data-p="${id}|${path}" data-v="${n}" data-tog="1">★</button>`).join("")}</div>`; };
function rtrackView() {
  const y = Y(), id = "rv-" + y, cells = doc(id).cells || {};
  const side = ttl("Reviews", `${y} tracker`, "Reviews") + rvSub("rtrack") + `<div class="lab">category</div><div class="cats">${CATS.map(([n, c]) => `<span class="cat"><i style="background:${esc(c)}"></i>${esc(n)}</span>`).join("")}</div>
    <div style="padding:14px 18px;font-size:12px;line-height:1.7;color:#6d7570">${y}년에 보고, 읽고, 즐긴 것을 한눈에 모아 보세요. 날짜 칸을 누르면 색을 칠하고 제목을 적을 수 있어요. 포스터는 펜 모드의 ‘사진·스티커’로 붙여요.</div>`;
  let g = `<div class="h"></div>${Array.from({ length: 31 }, (_, i) => `<div class="h">${i + 1}</div>`).join("")}`;
  for (let m = 0; m < 12; m++) { const dim = new Date(y, m + 1, 0).getDate();
    g += `<div class="m" style="grid-row:${m + 2}">${m + 1} <small>${MON_EN[m].slice(0, 3)}</small></div>`;
    for (let d = 1; d <= 31; d++) g += `<button class="c ${d > dim ? "x" : ""}" style="grid-row:${m + 2};grid-column:${d + 1}" ${d <= dim ? `data-rc="${pad(m + 1)}-${pad(d)}"` : "disabled"}></button>`; }
  for (const key in cells) { const c = cells[key]; if (!c) continue; const [mm, dd] = key.split("-").map(Number);
    g += `<div class="chipx" style="grid-row:${mm + 1};grid-column:${dd + 1} / span ${Math.min(c.n || 1, 32 - dd)};align-self:center;position:relative;background:${esc(catColor(c.c))}">${esc(c.t || "")}</div>`; }
  return frame("rt-" + y, side, `<div class="rtk">${g}</div>`, "rtrack");
}
function rwishView() {
  const y = Y(), id = "rv-" + y, r = doc(id), wish = r.wish || [], p = S.wp;
  const side = ttl("Reviews", "wish & rating", "Reviews") + rvSub("rwish") + `<div class="lab">wish list</div>`
    + Array.from({ length: Math.max(20, wish.length + 1) }, (_, i) => { const w = wish[i] || {};
      return `<div class="wl"><select data-b="${id}|wish.${i}.c">${["", ...CATS.map(c => c[0])].map(n => `<option ${w.c === n ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>${bi(id, `wish.${i}.t`, "")}<button data-a="setv" data-p="${id}|wish.${i}.ok" data-v="1" data-tog="1">${w.ok ? "✓" : "<span style='color:#d5dad7'>○</span>"}</button></div>`; }).join("")
    + `<div class="pager" style="margin-top:auto"><button data-a="wp" data-v="-1">‹</button><span>gallery ${p + 1}</span><button data-a="wp" data-v="1">›</button></div>`;
  const main = `<div class="gal">${Array.from({ length: 18 }, (_, j) => { const i = p * 18 + j, c = (r.cards || [])[i] || {};
    return `<div class="card">${stars(id, `cards.${i}.st`)}<button class="poster" data-a="pick" data-p="${id}|cards.${i}.img" data-max="500">${c.img ? imgTag(c.img) : "+ 포스터"}</button>${bi(id, `cards.${i}.t`, "제목")}${bi(id, `cards.${i}.dt`, "날짜", "dt")}</div>`; }).join("")}</div>`;
  return frame(`rw-${y}-${p}`, side, main, "rtrack");
}
function reviewView() {
  const y = Y(), id = "rv-" + y, items = doc(id).items || [], p = S.rp, pages = Math.max(1, Math.ceil(items.length / 2));
  const side = ttl("Reviews", "review", "Reviews") + rvSub("review") + `<div class="lab">index</div><div class="notes" style="overflow:hidden;flex:1">${items.map((it, i) => it && it.t ? `<button class="nt ${Math.floor(i / 2) === p ? "on" : ""}" data-a="rpgo" data-v="${Math.floor(i / 2)}">${esc(it.t)}</button>` : "").join("")}</div>
    <div class="pager"><button data-a="rp" data-v="-1">‹</button><span>${p + 1} / ${Math.max(pages, p + 1)}</span><button data-a="rp" data-v="1">›</button></div>`;
  const slot = i => { const it = items[i] || {};
    return `<div class="rv"><div class="cb">${CATS.map(([n]) => `<label><input type="checkbox" ${it.c === n ? "checked" : ""} data-a="setv" data-p="${id}|items.${i}.c" data-v="${esc(n)}" data-tog="1">${esc(n)}</label>`).join("")}</div>
      <div class="tr"><span>title</span>${bi(id, `items.${i}.t`, "")}<span>date</span>${bi(id, `items.${i}.dt`, "")}<span>rating</span>${stars(id, `items.${i}.st`)}</div>
      <div class="bd gridbg"><div><button class="poster" style="width:100%;height:280px" data-a="pick" data-p="${id}|items.${i}.img" data-max="600">${it.img ? imgTag(it.img) : "+ 포스터"}</button></div>${bt(id, `items.${i}.text`, "")}</div></div>`; };
  return frame(`rv-${y}-${p}`, side, `<div class="rvs">${slot(p * 2)}${slot(p * 2 + 1)}</div>`, "rtrack");
}

/* ---------- 노트 ---------- */
function noteView() {
  const L = doc("notes").list || [];
  if (!S.note || !L.some(n => n.id === S.note)) S.note = L.length ? L[L.length - 1].id : "";
  const side = ttl("Note", String(Y()), "Note") + `<div class="notes" style="flex:1;overflow:hidden">${L.map(n => `<button class="nt ${n.id === S.note ? "on" : ""}" data-note="${esc(n.id)}">${esc(doc("n-" + n.id).t || "제목 없는 노트")}</button>`).join("")}</div><button class="sbtn" data-a="noteadd">+ 새 노트</button>`;
  const main = S.note ? `<div style="display:grid;grid-template-rows:48px 1fr;min-height:0"><div class="focus"><span>note</span>${bi("n-" + S.note, "t", "노트 제목", "", 'style="font-size:16px;font-weight:600"')}</div><div class="gridbg" style="min-height:0">${bt("n-" + S.note, "body", "")}</div></div>`
    : `<div class="gridbg" style="display:grid;place-items:center;color:var(--mute)">왼쪽 아래 ‘+ 새 노트’를 눌러 시작하세요.</div>`;
  return frame(S.note ? "n-" + S.note : "note", side, main, "note");
}

/* ---------- 이미지 ---------- */
function imgTag(id) {
  const d = S.docs[id]; if (!d) ensureBucket(bucketOf(id));
  return `<img data-img="${esc(id)}" ${d && d.d ? `src="${esc(d.d)}"` : ""} alt="">`;
}
function refreshImgs() { document.querySelectorAll("img[data-img]").forEach(im => { const d = S.docs[im.dataset.img]; if (d && d.d && im.getAttribute("src") !== d.d) im.src = d.d; }); PS.forEach(drawStickers); }
async function readImage(file, max) {
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const r = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.round(im.naturalWidth * r), h = Math.round(im.naturalHeight * r);
    const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d");
    const png = /png|gif|webp/.test(file.type);
    if (!png) { x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); }
    x.drawImage(im, 0, 0, w, h);
    return { d: png ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.84), w, h };
  } finally { URL.revokeObjectURL(url); }
}
function newImg(o) { const id = `img-${today().slice(0, 7)}-${nid()}`; S.docs[id] = { d: o.d, w: o.w, h: o.h }; touch(id); return id; }
let pickCb = null;
$("#filepick").addEventListener("change", async e => { const f = e.target.files[0]; e.target.value = ""; if (!f || !pickCb) return; const cb = pickCb; pickCb = null;
  try { await cb(f); } catch (err) { toast("이미지를 읽지 못했어요. JPG나 PNG로 다시 시도해 주세요."); } });
const pickImage = cb => { pickCb = cb; $("#filepick").click(); };

/* =================================================================
   6. 그리기 · 화면 배치
   ================================================================= */
const VIEWS = { cover: coverView, map: mapView, goal: goalView, vision: visionView, year: yearView, info: infoView, month: monthView, week: weekView, day: dayView, rtrack: rtrackView, rwish: rwishView, review: reviewView, note: noteView };
const VNAME = { cover: "표지", map: "인덱스 · 맵", goal: "만다라트", vision: "비전보드", year: "연간", info: "사용법", month: "월간", week: "주간", day: "일간", rtrack: "리뷰 트래커", rwish: "Wish & rating", review: "리뷰", note: "노트" };
function seg() { const bs = [...document.querySelectorAll("#seg button")], i = bs.findIndex(b => b.dataset.v === S.view);
  bs.forEach(b => b.classList.toggle("on", b.dataset.v === S.view)); const ind = $("#seg .ind");
  if (ind) { if (i < 0) ind.style.opacity = 0; else { ind.style.opacity = 1; ind.style.width = bs[i].offsetWidth + "px"; ind.style.width = (bs[i].offsetWidth - 24) + "px"; ind.style.transform = `translateX(${bs[i].offsetLeft + 12}px)`; } } }
function where() {
  const d = P(S.date);
  if (S.view === "week") { const m = mon(S.date); return `Week ${pad(isoWeek(m))} · ${md(m)}–${md(add(m, 6))}`; }
  if (S.view === "day") return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`;
  if (S.view === "month") return `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
  return `${VNAME[S.view] || ""} · ${d.getFullYear()}`;
}
function render(keep) {
  if (!VIEWS[S.view]) S.view = "week";
  const y = window.scrollY;
  $("#app").innerHTML = VIEWS[S.view]();
  $("#where").textContent = where(); $("#jump").value = S.date; chip(); seg();
  layout();
  if (keep) window.scrollTo(0, y); else window.scrollTo(0, 0);
}
const go = (v, keepDate) => { S.view = v; if (!keepDate) S.wp = S.rp = 0; saveUI(); closeDrawer(); render(); };
/* 목차 서랍: 플래너 밖의 기능(목표·리뷰·노트·설정)을 한곳에 */
const NI = {
  day: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 8h7M8.5 11.5h7M8.5 15h4"/></svg>',
  week: '<svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M9 4.5v15M15 4.5v15"/></svg>',
  month: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M9 9v11M15 9v11M3 14.5h18"/></svg>',
  year: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/></svg>',
  map: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="5" cy="6" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="18" r="1"/></svg>',
  goal: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/></svg>',
  vision: '<svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M3 16l5-5 4 4 3-3 6 6"/><circle cx="16" cy="9" r="1.5"/></svg>',
  rtrack: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M3 14.5h18"/><path d="M7 11.7h6" stroke-width="3"/></svg>',
  rwish: '<svg viewBox="0 0 24 24"><path d="M12 3.8l2.5 5.2 5.6.7-4.1 3.9 1 5.6-5-2.7-5 2.7 1-5.6-4.1-3.9 5.6-.7z"/></svg>',
  review: '<svg viewBox="0 0 24 24"><path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z"/><path d="M12 6.5v13"/></svg>',
  note: '<svg viewBox="0 0 24 24"><path d="M14 3.5H6.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V9z"/><path d="M14 3.5V9h5.5M8 13h8M8 16.5h5"/></svg>',
  add: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  cover: '<svg viewBox="0 0 24 24"><path d="M5 4.5h11.5a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2z"/><path d="M5 17.5a2 2 0 0 1 2-2h11.5"/><path d="M9 8.5h6"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".6"/></svg>',
  theme: '<svg viewBox="0 0 24 24"><path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 1.8-1 1.4-2-.5-1.2.2-2.5 1.6-2.5h1.8a3.7 3.7 0 0 0 3.7-3.7C20.5 7.2 16.7 3.5 12 3.5z"/><circle cx="7.8" cy="11" r="1"/><circle cx="10.5" cy="7.4" r="1"/><circle cx="15" cy="7.6" r="1"/></svg>',
  backup: '<svg viewBox="0 0 24 24"><path d="M7 18.5a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9.8a4 4 0 0 1-.5 8.7"/><path d="M12 12v7M9 15l3-3 3 3"/></svg>',
  acct: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4.5v4h-4"/></svg>'
};
function drawer() {
  const L = doc("notes").list || [];
  const it = (k, en, ko, ic, on, extra) => `<button class="nv ${on ? "on" : ""}" data-nav="${k}">${NI[ic || k] || ""}<span><b>${en}</b><small>${ko}</small></span>${extra || ""}</button>`;
  const sec = (t, h) => `<div class="dsec">${t}</div>${h}`;
  $("#drawer").innerHTML = `<div class="dhd"><b>하루결</b><span>${VERSION} · ${VDATE}</span><button data-nav="@close" aria-label="닫기">×</button></div>`
    + sec("Planner", it("day", "Daily", "일간 · 하루 크게 보기", 0, S.view === "day") + it("week", "Weekly", "주간 · 한 주 세 페이지", 0, S.view === "week") + it("month", "Monthly", "월간 · 이번 달 목표와 회고", 0, S.view === "month") + it("year", "Yearly", "연간 달력 · 중요한 날", 0, S.view === "year") + it("map", "Index", "전체 목차 · 모든 주", 0, S.view === "map"))
    + sec("Goal", it("goal", "Mandal-art", "만다라트 · 올해 목표", 0, S.view === "goal") + it("vision", "Vision board", "비전보드", 0, S.view === "vision"))
    + sec("Review", it("rtrack", "Tracker", "1년 리뷰 트래커", 0, S.view === "rtrack") + it("rwish", "Wish & rating", "보고 싶은 것 · 별점", 0, S.view === "rwish") + it("review", "Review", "리뷰 기록", 0, S.view === "review"))
    + sec("Note", L.slice(-6).reverse().map(n => it("@note:" + n.id, esc(doc("n-" + n.id).t || "제목 없는 노트"), "노트", "note", S.view === "note" && S.note === n.id)).join("") + it("@noteadd", "New note", "새 노트 만들기", "add"))
    + sec("More", it("cover", "Cover", "표지", 0, S.view === "cover") + it("info", "Guide", "사용법", 0, S.view === "info")
      + it("@theme", "Theme", `테마 바꾸기 · ${S.skin}`, "theme", false, `<i class="sw" style="background:var(--acc)"></i>`) + it("@backup", "Backup", "백업 · 복원", "backup") + it("@acct", "Google", $("#chip")?.title || "구글 연결", "acct"));
}
function openDrawer() { drawer(); document.body.classList.add("drawer-open"); }
function closeDrawer() { document.body.classList.remove("drawer-open"); }
$("#scrim").addEventListener("click", closeDrawer);
$("#drawer").addEventListener("click", e => {
  const b = e.target.closest("[data-nav]"); if (!b) return; const k = b.dataset.nav;
  if (k === "@close") { closeDrawer(); return; }
  if (k === "@theme") { skin(); drawer(); return; }
  if (k === "@backup") { closeDrawer(); backupDlg(); return; }
  if (k === "@acct") { closeDrawer(); if (!CLIENT_ID) toast("config.js에 구글 클라이언트 ID를 넣으면 드라이브 저장과 캘린더 바로 등록이 켜져요."); else if (!live()) login(); else sync(); return; }
  if (k === "@noteadd") { const id = `${today().slice(0, 7)}-${nid()}`; doc("notes", true).list.push({ id }); touch("notes"); doc("n-" + id, true); touch("n-" + id); S.note = id; go("note", true); return; }
  if (k.startsWith("@note:")) { S.note = k.slice(6); go("note", true); return; }
  if (k === "month") S.date = S.date.slice(0, 7) + "-01";
  go(k, true);
});

/* 펜 ─ 페이지 필기(page)와 하루 칸 필기(day) 두 층.
   하루 칸 필기는 'ink-day-날짜'에 저장되어 주간과 일간에서 같은 자리에 보입니다. */
const PW = 1422;
const PU = UI.pen || {};
const PEN = { on: false, tool: "pen", color: PU.color || (SET.PEN_COLORS || FALLBACK.PEN_COLORS)[0], size: PU.size || 2.4, hl: PU.hl || COLORS[0][1], hw: PU.hw || 16,
  finger: !!PU.finger, penSeen: false, sel: null, dock: PU.dock !== false, fx: PU.fx ?? null, fy: PU.fy ?? null };
const PS = new Map(); /* pid → 페이지 층 */
const LY = new Map(); /* 'ink-…' → 층 */
const UNDO = [], REDO = [];
let ACT = null;
const IC = {
  pen: '<svg viewBox="0 0 24 24"><path d="M4.5 19.5l1.1-4.2L15.7 5.2a2 2 0 0 1 2.8 0l.3.3a2 2 0 0 1 0 2.8L8.7 18.4z"/><path d="M14.2 6.7l3.1 3.1"/></svg>',
  hl: '<svg viewBox="0 0 24 24"><path d="M8.6 13.9l-2.9 2.9v2.7h4.6l2.1-2.1"/><path d="M8.6 13.9l7.6-7.6a2 2 0 0 1 2.8 0l.2.2a2 2 0 0 1 0 2.8l-7.6 7.6"/><path d="M14.5 20h5.5"/></svg>',
  er: '<svg viewBox="0 0 24 24"><path d="M8.6 19.5L4.4 15.3a2 2 0 0 1 0-2.8l8.1-8.1a2 2 0 0 1 2.8 0l4.6 4.6a2 2 0 0 1 0 2.8l-7.9 7.7z"/><path d="M8.6 19.5H20"/><path d="M9.2 8.3l6.5 6.5"/></svg>',
  sel: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="9.5" rx="8" ry="5.5" stroke-dasharray="2.6 2.4"/><path d="M7.5 14c-1 1.7-.5 3.6 1.1 4.4l.4 2.1"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M9 14L4.5 9.5 9 5"/><path d="M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3"/></svg>',
  redo: '<svg viewBox="0 0 24 24"><path d="M15 14l4.5-4.5L15 5"/><path d="M19.5 9.5H10a5.5 5.5 0 0 0 0 11h3"/></svg>',
  img: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 15.5l-4.8-4.8-8.7 8.7"/></svg>',
  finger: '<svg viewBox="0 0 24 24"><path d="M9 12V5.6a1.6 1.6 0 0 1 3.2 0V11"/><path d="M12.2 10.6V9.2a1.6 1.6 0 0 1 3.2 0v1.6"/><path d="M15.4 10.8a1.6 1.6 0 0 1 3.2 0v3.9a6.3 6.3 0 0 1-6.3 6.3h-.8a6.3 6.3 0 0 1-5.2-2.8L4 15.6a1.6 1.6 0 0 1 2.5-1.9L9 16.2"/></svg>',
  detach: '<svg viewBox="0 0 24 24"><rect x="3.5" y="8.5" width="12" height="12" rx="2.2"/><path d="M11.5 3.5h9v9"/><path d="M20.5 3.5l-8 8"/></svg>',
  dock: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M3.5 9h17"/><path d="M9 14.5l3-3 3 3"/></svg>',
  done: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.3 4.3L19 7"/></svg>',
  grip: '<svg viewBox="0 0 24 24" class="f"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg>'
};
function mkCanvas(parent, cls) { const c = document.createElement("canvas"); c.className = cls; parent.append(c); return c; }
function sizeLayer(L) { for (const c of [L.base, L.live]) { c.width = Math.round(L.w * L.k); c.height = Math.round(L.h * L.k); c.getContext("2d").setTransform(L.k, 0, 0, L.k, 0, 0); } }
function layout() {
  const W = Math.max(320, $("#app").clientWidth - 20), s = Math.min(1.25, Math.max(0.5, W / 1440)), dpr = window.devicePixelRatio || 1; S.scale = s;
  PS.clear(); LY.clear();
  document.querySelectorAll(".sheet").forEach(sh => {
    const p = sh.firstElementChild, H = +p.dataset.h || 900;
    sh.style.width = 1440 * s + "px"; sh.style.height = H * s + "px"; p.style.transform = `scale(${s})`;
    let base = p.querySelector(":scope > canvas.ink"), live = p.querySelector(":scope > canvas.live"), stk = p.querySelector(":scope > .stk");
    if (!base) { stk = document.createElement("div"); stk.className = "stk"; p.append(stk); base = mkCanvas(p, "ink"); live = mkCanvas(p, "live"); }
    base.style.height = live.style.height = (H - 18) + "px";
    const pid = p.dataset.pid, L = { id: "ink-" + pid, kind: "page", pid, p, base, live, stk, w: PW, h: H - 18, k: Math.min(2.5, s * dpr), z: 1 };
    sizeLayer(L); PS.set(pid, L); LY.set(L.id, L); redraw(L); drawStickers(L); ensureBucket(bucketOf(L.id));
    p.querySelectorAll(".dcol[data-dk]").forEach(dc => {
      let b2 = dc.querySelector(":scope > canvas.dink"), l2 = dc.querySelector(":scope > canvas.dlive");
      if (!b2) { b2 = mkCanvas(dc, "dink"); l2 = mkCanvas(dc, "dlive"); }
      const z = +dc.dataset.z || 1, D = { id: "ink-day-" + dc.dataset.dk, kind: "day", pid, p, el: dc, base: b2, live: l2, w: DCW, h: DCH, k: Math.min(3, s * z * dpr), z };
      const dr = dc.getBoundingClientRect(), q = DCW / (dr.width || DCW);
      D.rows = [...dc.querySelectorAll(".hlr")].map(r => { const b = r.getBoundingClientRect(); return { x0: (b.left - dr.left) * q, x1: (b.right - dr.left) * q, y0: (b.top - dr.top) * q, y1: (b.bottom - dr.top) * q }; });
      sizeLayer(D); LY.set(D.id, D); redraw(D); ensureBucket(bucketOf(D.id));
    });
  });
}
let rT; new ResizeObserver(() => { clearTimeout(rT); rT = setTimeout(() => { seg(); if (Math.abs(($("#app").clientWidth - 20) / 1440 - S.scale) > 0.01) layout(); if (!PEN.dock) placeFloat(); }, 150); }).observe($("#app"));
function drawStroke(x, s) {
  const p = s.p; if (!p || p.length < 3) return;
  x.save(); x.lineCap = x.lineJoin = "round"; x.strokeStyle = s.c; x.fillStyle = s.c;
  if (s.h) { x.globalAlpha = 0.42; x.lineWidth = s.w; x.beginPath(); x.moveTo(p[0], p[1]); if (p.length === 3) x.lineTo(p[0] + 0.1, p[1]); for (let i = 3; i < p.length; i += 3) x.lineTo(p[i], p[i + 1]); x.stroke(); }
  else { if (p.length === 3) { x.beginPath(); x.arc(p[0], p[1], s.w * 0.55, 0, 7); x.fill(); }
    for (let i = 3; i < p.length; i += 3) { x.lineWidth = s.w * (0.5 + p[i + 2] * 0.1); x.beginPath(); x.moveTo(p[i - 3], p[i - 2]); x.lineTo(p[i], p[i + 1]); x.stroke(); } }
  x.restore();
}
function redraw(L) {
  const x = L.base.getContext("2d"); x.clearRect(0, 0, L.w, L.h);
  const s = (S.docs[L.id] || {}).s || [];
  if (L.rows) for (const r of L.rows) { /* today's high-light 줄에 손글씨가 있으면 그 글씨 길이만큼 형광펜 */
    let a = 1e9, b = -1e9;
    for (const st of s) { if (st.h) continue; const p = st.p; let mx = 0, my = 0, n = 0; for (let i = 0; i < p.length; i += 3) { mx += p[i]; my += p[i + 1]; n++; } mx /= n; my /= n;
      if (my >= r.y0 - 2 && my <= r.y1 + 2 && mx >= r.x0 && mx <= r.x1) for (let i = 0; i < p.length; i += 3) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); } }
    if (b > a) { x.save(); x.globalAlpha = 0.5; x.fillStyle = "#f3dc7a"; x.beginPath(); x.roundRect ? x.roundRect(a - 4, r.y0 + (r.y1 - r.y0) * 0.42, b - a + 8, (r.y1 - r.y0) * 0.46, 3) : x.rect(a - 4, r.y0 + (r.y1 - r.y0) * 0.42, b - a + 8, (r.y1 - r.y0) * 0.46); x.fill(); x.restore(); } }
  for (const st of s) if (st.h) drawStroke(x, st);
  for (const st of s) if (!st.h) drawStroke(x, st);
}
function drawStickers(L) {
  if (!L || !L.stk) return;
  const st = (S.docs[L.id] || {}).st || [], sel = PEN.sel && PEN.sel.pid === L.pid ? PEN.sel.id : null;
  L.stk.innerHTML = st.map(o => { const d = S.docs[o.img]; if (!d) ensureBucket(bucketOf(o.img));
    return `<img data-sid="${esc(o.id)}" class="${o.id === sel ? "on" : ""}" ${d && d.d ? `src="${esc(d.d)}"` : ""} style="left:${o.x}px;top:${o.y}px;width:${o.w}px;height:${o.h}px;touch-action:none" alt="">`
      + (o.id === sel ? `<div class="h" data-h="del" style="left:${o.x + o.w - 17}px;top:${o.y - 17}px">×</div><div class="h" data-h="rs" style="left:${o.x + o.w - 17}px;top:${o.y + o.h - 17}px;touch-action:none">↘</div>` : ""); }).join("");
}
const toLocal = (e, L) => { const r = L.base.getBoundingClientRect(); return [(e.clientX - r.left) * L.w / r.width, (e.clientY - r.top) * L.h / r.height]; };
const r1 = v => Math.round(v * 10) / 10;
function layerAt(paper, cx, cy) {
  for (const dc of paper.querySelectorAll(".dcol[data-dk]")) { const r = dc.getBoundingClientRect(); if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) return LY.get("ink-day-" + dc.dataset.dk); }
  return PS.get(paper.dataset.pid);
}
/* 되돌리기·다시 하기: 앱 전체에서 한 줄로 */
const snapOf = id => { const d = doc(id); return JSON.stringify({ s: d.s || [], st: d.st || [] }); };
function pushUndo(ids) { UNDO.push(Object.fromEntries(ids.map(id => [id, snapOf(id)]))); if (UNDO.length > 60) UNDO.shift(); REDO.length = 0; }
function applySnap(m, to) {
  const cur = {};
  for (const id in m) { cur[id] = snapOf(id); const o = JSON.parse(m[id]), d = doc(id, true); d.s = o.s; d.st = o.st; touch(id); const L = LY.get(id); if (L) { redraw(L); drawStickers(L); } }
  to.push(cur);
}
const undo = () => { if (!UNDO.length) { toast("되돌릴 필기가 없어요"); return; } applySnap(UNDO.pop(), REDO); };
const redo = () => { if (!REDO.length) { toast("다시 할 필기가 없어요"); return; } applySnap(REDO.pop(), UNDO); };

/* 펜 도구 막대: 위쪽 막대에 붙이거나(dock), 떼어서 옮기기(float) */
function setPen(on) {
  PEN.on = on; document.body.classList.toggle("pen", on); document.body.classList.toggle("sel", on && PEN.tool === "sel");
  $("#penbtn").classList.toggle("on", on); $("#penbtn").title = on ? "펜 끄기 (글자 입력)" : "펜으로 쓰기";
  if (!on && PEN.sel) { const L = PS.get(PEN.sel.pid); PEN.sel = null; drawStickers(L); }
  if (on) document.activeElement?.blur?.();
  tools();
}
function tools() {
  const dock = $("#dock"), fl = $("#float"); dock.innerHTML = ""; fl.innerHTML = ""; fl.classList.remove("on"); closePop();
  document.body.classList.toggle("docked", PEN.on && PEN.dock);
  if (!PEN.on) return;
  const t = PEN.tool, hl = t === "hl", pal = hl ? COLORS.map(c => c[1]) : (SET.PEN_COLORS || FALLBACK.PEN_COLORS), cur = hl ? PEN.hl : PEN.color, sz = hl ? PEN.hw : PEN.size;
  const tb = (k, n) => `<button class="tb ${t === k ? "on" : ""}" data-t="${k}" title="${n}" aria-label="${n}">${IC[k]}</button>`;
  const ab = (k, n, on) => `<button class="tb ${on ? "on" : ""}" data-t2="${k}" title="${n}" aria-label="${n}">${IC[k]}</button>`;
  const dot = hl ? `<i style="background:${esc(cur)};width:18px;height:9px;border-radius:3px"></i>` : `<i style="background:${esc(cur)};width:${Math.round(sz * 3.4)}px;height:${Math.round(sz * 3.4)}px;border-radius:50%"></i>`;
  const html = (PEN.dock ? "" : `<span class="grip" title="끌어서 옮기기">${IC.grip}</span>`)
    + `<div class="tg">${tb("pen", "펜")}${tb("hl", "형광펜")}${tb("er", "지우개")}${tb("sel", "선택 · 스티커 옮기기")}</div>`
    + (t === "pen" || hl ? `<div class="tg"><button class="tb cdot" data-pop="1" title="색 · 굵기" aria-label="색 · 굵기">${dot}</button>${pal.slice(0, 4).map(c => `<button class="qc ${c === cur ? "on" : ""}" data-c="${esc(c)}" aria-label="색"><i style="background:${esc(c)}"></i></button>`).join("")}</div>`
      : t === "er" ? `<div class="tg"><button class="tt" data-t2="clr">페이지 전체 지우기</button></div>` : `<div class="tg"><button class="tt" data-t2="img">사진 · 스티커 넣기</button></div>`)
    + `<div class="tg">${ab("undo", "되돌리기")}${ab("redo", "다시 하기")}${t === "sel" ? "" : ab("img", "사진 · 스티커")}${ab("finger", "손가락으로 쓰기", PEN.finger)}</div>`
    + `<div class="tg">${PEN.dock ? ab("detach", "도구 막대 떼어 내기") : ab("dock", "위쪽 막대에 붙이기")}${ab("done", "펜 끄기")}</div>`;
  if (PEN.dock) dock.innerHTML = html; else { fl.innerHTML = html; fl.classList.add("on"); placeFloat(); }
}
function placeFloat() {
  const fl = $("#float"); if (!fl.classList.contains("on")) return;
  const w = fl.offsetWidth, h = fl.offsetHeight, x = PEN.fx ?? (innerWidth - w) / 2, y = PEN.fy ?? innerHeight - h - 24;
  fl.style.left = Math.max(6, Math.min(innerWidth - w - 6, x)) + "px"; fl.style.top = Math.max(6, Math.min(innerHeight - h - 6, y)) + "px";
}
function closePop() { $("#pop")?.remove(); }
function openPop(anchor) {
  closePop(); const hl = PEN.tool === "hl", pal = hl ? COLORS : (SET.PEN_COLORS || FALLBACK.PEN_COLORS).map(c => ["", c]), cur = hl ? PEN.hl : PEN.color, sizes = hl ? [10, 16, 24] : [1.6, 2.4, 3.6], cz = hl ? PEN.hw : PEN.size;
  const p = document.createElement("div"); p.id = "pop";
  p.innerHTML = `<div class="pr">${pal.map(([n, c]) => `<button class="qc big ${c === cur ? "on" : ""}" data-c="${esc(c)}" title="${esc(n)}"><i style="background:${esc(c)}"></i></button>`).join("")}</div>
    <div class="pr">${sizes.map(z => `<button class="sz ${z === cz ? "on" : ""}" data-z="${z}"><i style="background:${hl ? esc(cur) : "#2f3431"};width:${hl ? 26 : z * 4}px;height:${hl ? z * 0.7 : z * 4}px;border-radius:${hl ? "3px" : "50%"}"></i></button>`).join("")}</div>`;
  document.body.append(p); const r = anchor.getBoundingClientRect();
  p.style.left = Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, r.left + r.width / 2 - p.offsetWidth / 2)) + "px";
  p.style.top = (r.bottom + 8 + p.offsetHeight > innerHeight ? r.top - p.offsetHeight - 8 : r.bottom + 8) + "px";
}
function toolClick(e) {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.pop) { if ($("#pop")) closePop(); else openPop(b); return; }
  if (b.dataset.t) { const was = PEN.tool === b.dataset.t; PEN.tool = b.dataset.t; document.body.classList.toggle("sel", PEN.tool === "sel");
    if (PEN.tool !== "sel" && PEN.sel) { const L = PS.get(PEN.sel.pid); PEN.sel = null; drawStickers(L); }
    if (was && (PEN.tool === "pen" || PEN.tool === "hl")) { saveUI(); tools(); openPop(document.querySelector(".cdot")); return; } }
  else if (b.dataset.c) { if (PEN.tool === "hl") PEN.hl = b.dataset.c; else PEN.color = b.dataset.c; }
  else if (b.dataset.z) { if (PEN.tool === "hl") PEN.hw = +b.dataset.z; else PEN.size = +b.dataset.z; }
  else if (b.dataset.t2 === "done") { setPen(false); return; }
  else if (b.dataset.t2 === "finger") PEN.finger = !PEN.finger;
  else if (b.dataset.t2 === "undo") { undo(); return; }
  else if (b.dataset.t2 === "redo") { redo(); return; }
  else if (b.dataset.t2 === "img") { addSticker(); return; }
  else if (b.dataset.t2 === "detach") { PEN.dock = false; }
  else if (b.dataset.t2 === "dock") { PEN.dock = true; }
  else if (b.dataset.t2 === "clr") { clearPage(); return; }
  saveUI(); tools();
}
$("#dock").addEventListener("click", toolClick); $("#float").addEventListener("click", toolClick);
document.addEventListener("click", e => { const p = $("#pop"); if (!p) return; if (p.contains(e.target)) { toolClick(e); return; } if (!document.contains(e.target) || e.target.closest("#dock,#float,[data-pop]")) return; closePop(); });
$("#float").addEventListener("pointerdown", e => {
  if (!e.target.closest(".grip")) return; e.preventDefault(); const fl = $("#float"), r = fl.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
  const mv = ev => { PEN.fx = ev.clientX - ox; PEN.fy = ev.clientY - oy; placeFloat(); };
  const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); saveUI(); };
  window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
});
function centerPaper() { return document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest?.(".paper") || document.querySelector(".paper"); }
function clearPage() {
  const el = centerPaper(); if (!el) return; const ids = [...LY.values()].filter(L => L.p === el).map(L => L.id).filter(id => { const d = S.docs[id]; return d && ((d.s || []).length || (d.st || []).length); });
  if (!ids.length) { toast("이 페이지에는 손글씨가 없어요."); return; }
  const D = dialog(`<h3>Erase<small>이 페이지 손글씨 모두 지우기</small></h3><p class="hint">화면 가운데 페이지의 손글씨 · 형광펜 · 스티커를 모두 지워요. 주간 페이지라면 그 요일들의 하루 칸 필기도 함께 지워져요. 지운 뒤 되돌리기로 복구할 수 있어요.</p><div class="btns"><button class="btn d" id="eok">모두 지우기</button><button class="btn" data-x>취소</button></div>`);
  D.q("#eok").onclick = () => { pushUndo(ids); for (const id of ids) { const d = doc(id, true); d.s = []; d.st = []; touch(id); const L = LY.get(id); redraw(L); drawStickers(L); } D.close(); };
}
function addSticker() {
  const el = centerPaper(); if (!el) return; const L = PS.get(el.dataset.pid);
  pickImage(async f => {
    const o = await readImage(f, 700), id = newImg(o), r = el.getBoundingClientRect(), sc = L.w / r.width;
    const cx = Math.min(Math.max((innerWidth / 2 - r.left) * sc, 150), L.w - 150), cy = Math.min(Math.max((innerHeight / 2 - r.top) * sc, 150), L.h - 150);
    const w = 240, h = Math.round(240 * o.h / o.w), sid = nid();
    pushUndo([L.id]); const d = doc(L.id, true); d.st = d.st || []; d.st.push({ id: sid, img: id, x: r1(cx - w / 2), y: r1(cy - h / 2), w, h }); touch(L.id);
    PEN.tool = "sel"; PEN.sel = { pid: L.pid, id: sid }; setPen(true); drawStickers(L);
    toast("붙였어요. 끌어서 옮기고 ↘로 크기를 바꿔요.");
  });
}
function segDist(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy; let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - ax - t * dx, py - ay - t * dy); }
function eraseAt(L, x, y, px, py) {
  const d = S.docs[L.id]; if (!d || !(d.s || []).length) return false; const before = d.s.length, r0 = 14 / L.z;
  d.s = d.s.filter(st => { const p = st.p, rr = r0 + (st.h ? st.w / 2 : st.w);
    if (p.length === 3) return segDist(p[0], p[1], px, py, x, y) > rr;
    for (let i = 3; i < p.length; i += 3) { const ax = p[i - 3], ay = p[i - 2], bx = p[i], by = p[i + 1];
      if (segDist(x, y, ax, ay, bx, by) <= rr || segDist(px, py, ax, ay, bx, by) <= rr || segDist((x + px) / 2, (y + py) / 2, ax, ay, bx, by) <= rr) return false; }
    return true; });
  if (d.s.length !== before) { redraw(L); return true; } return false;
}
function eraseStep(ev) {
  const a = ACT; for (const L of a.layers) { const [x, y] = toLocal(ev, L), pv = a.last[L.id] || [x, y]; if (eraseAt(L, x, y, pv[0], pv[1])) a.ch = true; a.last[L.id] = [x, y]; }
}
function liveDraw() { if (!ACT || ACT.type !== "draw") return; const L = ACT.L, x = L.live.getContext("2d"); x.clearRect(0, 0, L.w, L.h); drawStroke(x, ACT.st); ACT.raf = 0; }
/* 첫 버전에서 그림 한 장으로 저장된 손글씨 메모: 지우개가 지나가면 통째로 지우고 되돌리기 제공 */
function eraseOld(e) {
  const a = ACT; if (!a || !a.old || !a.oi) return; const r = a.old;
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
  const id = a.oi.dataset.old, d = S.docs[id]; if (!d || !d.png) return;
  const prev = d.png; d.png = ""; touch(id); a.oi.remove(); a.old = null; a.ch = true;
  toast("예전 손글씨 메모를 지웠어요.", () => { S.docs[id].png = prev; touch(id); render(true); });
}
function underPen(cx, cy) { document.body.classList.remove("pen"); const el = document.elementFromPoint(cx, cy); document.body.classList.add("pen"); return el; }
function eraseTyped(cx, cy) {
  const el = underPen(cx, cy); if (!el) return;
  const row = el.closest(".td:not(.new)"); if (row) { delItem(row.dataset.k, "todos", row.dataset.id); return; }
  const blk = el.closest(".blk[data-b]"); if (blk) { delItem(blk.closest("[data-lane]").dataset.k, blk.dataset.kind, blk.dataset.b); return; }
  const hl = el.closest(".hlr input"); if (hl && hl.dataset.b) { const [id, path] = hl.dataset.b.split("|"), old = getPath(doc(id), path); if (!old) return; setPath(doc(id, true), path, ""); touch(id); render(true); toast("하이라이트를 지웠어요.", () => { setPath(doc(id, true), path, old); touch(id); render(true); }); }
}
function tapThrough(cx, cy) {
  const el = underPen(cx, cy); if (!el) return;
  if (el.matches("input:not([type=checkbox]),textarea,select")) { el.focus(); return; }
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
}
function begin(e, paper) {
  const page = PS.get(paper.dataset.pid); if (!page) return;
  try { page.base.setPointerCapture(e.pointerId); } catch (err) {}
  const L = layerAt(paper, e.clientX, e.clientY) || page, side = e.pointerType === "pen" && ((e.buttons & 32) || (e.buttons & 2));
  if (PEN.tool === "er" || side) {
    const layers = L === page ? [page] : [L, page]; pushUndo(layers.map(x => x.id)); const oi = paper.querySelector("img.oldink");
    ACT = { type: "er", layers, id: e.pointerId, ch: false, last: {}, sx: e.clientX, sy: e.clientY, t: Date.now(), old: oi ? oi.getBoundingClientRect() : null, oi };
    eraseStep(e); eraseOld(e); return;
  }
  const hl = PEN.tool === "hl", [x, y] = toLocal(e, L), pr = e.pointerType === "pen" ? Math.round(Math.min(1, e.pressure || 0.5) * 9) : 5;
  ACT = { type: "draw", L, t0: Date.now(), id: e.pointerId, pen: e.pointerType === "pen", st: { c: hl ? PEN.hl : PEN.color, w: r1((hl ? PEN.hw : PEN.size) / L.z), h: hl ? 1 : 0, p: [r1(x), r1(y), pr] } };
  liveDraw();
}
document.addEventListener("pointerdown", e => {
  const paper = e.target.closest?.(".paper"); if (!paper) return;
  if (!PEN.on) {
    if (e.pointerType === "pen" && SET.AUTO_PEN !== false && !e.target.closest("button,a,input,select,textarea,.blk,[data-a],[data-rc]")) { e.preventDefault(); PEN.penSeen = true; if (PEN.tool === "sel") PEN.tool = "pen"; setPen(true); begin(e, paper); }
    return;
  }
  const page = PS.get(paper.dataset.pid); if (!page) return;
  if (PEN.tool === "sel") {
    const h = e.target.dataset.h, img = e.target.closest("img[data-sid]");
    if (h || img) {
      e.preventDefault(); const d = doc(page.id, true);
      if (h === "del") { pushUndo([page.id]); d.st = d.st.filter(o => o.id !== PEN.sel.id); PEN.sel = null; touch(page.id); drawStickers(page); return; }
      const sid = h === "rs" ? PEN.sel.id : img.dataset.sid, o = d.st.find(z => z.id === sid); if (!o) return;
      pushUndo([page.id]); PEN.sel = { pid: page.pid, id: sid }; drawStickers(page);
      ACT = { type: h === "rs" ? "rs" : "drag", L: page, o, id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: o.x, oy: o.y, ow: o.w, oh: o.h }; return;
    }
    if (PEN.sel) { const old = PS.get(PEN.sel.pid); PEN.sel = null; drawStickers(old); }
    return;
  }
  if (!e.target.matches("canvas.ink")) return;
  e.preventDefault(); closePop();
  if (e.pointerType === "pen") PEN.penSeen = true;
  if (e.pointerType === "touch" && (!PEN.finger || PEN.penSeen)) { ACT = { type: "pan", id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: Date.now() }; return; }
  begin(e, paper);
}, { passive: false });
window.addEventListener("pointermove", e => {
  if (!ACT || e.pointerId !== ACT.id) return; e.preventDefault();
  if (ACT.type === "pan") { window.scrollBy(0, ACT.y - e.clientY); $("#app").scrollLeft += ACT.x - e.clientX; ACT.x = e.clientX; ACT.y = e.clientY; return; }
  if (ACT.type === "drag" || ACT.type === "rs") { const sc = ACT.L.w / ACT.L.base.getBoundingClientRect().width, dx = (e.clientX - ACT.sx) * sc, dy = (e.clientY - ACT.sy) * sc, o = ACT.o;
    if (ACT.type === "drag") { o.x = r1(ACT.ox + dx); o.y = r1(ACT.oy + dy); } else { const w = Math.max(40, ACT.ow + dx); o.w = r1(w); o.h = r1(w * ACT.oh / ACT.ow); }
    drawStickers(ACT.L); return; }
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ce of (evs.length ? evs : [e])) {
    if (ACT.type === "er") { eraseStep(ce); eraseOld(ce); continue; }
    const [x, y] = toLocal(ce, ACT.L), p = ACT.st.p;
    if (Math.hypot(x - p[p.length - 3], y - p[p.length - 2]) < 1.2 / ACT.L.z) continue;
    p.push(r1(x), r1(y), ACT.pen ? Math.round(Math.min(1, ce.pressure || 0.5) * 9) : 5);
  }
  if (ACT.type === "draw" && !ACT.raf) ACT.raf = requestAnimationFrame(liveDraw);
}, { passive: false });
function endAct(e) {
  if (!ACT || e.pointerId !== ACT.id) return; const a = ACT; ACT = null;
  if (a.type === "pan") { if (e.type === "pointerup" && Math.hypot(e.clientX - a.sx, e.clientY - a.sy) < 8 && Date.now() - a.t < 450) tapThrough(e.clientX, e.clientY); return; }
  if (a.type === "drag" || a.type === "rs") { touch(a.L.id); return; }
  if (a.type === "er") {
    if (a.ch) { a.layers.forEach(L => { if (S.docs[L.id]) touch(L.id); }); return; }
    UNDO.pop();
    if (e.type === "pointerup" && Math.hypot(e.clientX - a.sx, e.clientY - a.sy) < 10 && Date.now() - a.t < 500) eraseTyped(e.clientX, e.clientY);
    return;
  }
  if (a.raf) cancelAnimationFrame(a.raf);
  a.L.live.getContext("2d").clearRect(0, 0, a.L.w, a.L.h);
  if (e.type === "pointerup" && a.st.p.length <= 6 && Date.now() - a.t0 < 350) {
    const el = underPen(e.clientX, e.clientY);
    if (el && el.closest(".blk,button,a,select,input[type=checkbox],.hc")) { tapThrough(e.clientX, e.clientY); return; }
  }
  pushUndo([a.L.id]); const d = doc(a.L.id, true); d.s = d.s || []; d.s.push(a.st); touch(a.L.id); redraw(a.L);
}
window.addEventListener("pointerup", endAct); window.addEventListener("pointercancel", endAct);


/* =================================================================
   7. 입력 처리
   ================================================================= */
function blockDlg(k, kind, b, preStart) {
  const d = day(k, true), isNew = !b;
  const o = b ? Object.assign({}, b) : { id: nid(), s: preStart, e: Math.min(T1, preStart + 60), t: "", c: COLORS[0][1] };
  const opts = (sel, from, to) => { let h = ""; for (let m = from; m <= to; m += STEP) h += `<option value="${m}" ${m === sel ? "selected" : ""}>${m2s(m)}</option>`; return h; };
  const D = dialog(`<h3>${kind === "plan" ? "plan" : "fix"}<small>${kind === "plan" ? "계획" : "실제로 한 일"} ${isNew ? "추가" : "고치기"}</small></h3>
    <input class="fld" id="bt" placeholder="${kind === "plan" ? "무엇을 할 계획인가요?" : "실제로 무엇을 했나요?"}" value="${esc(o.t)}">
    <div class="row"><label>시간</label><select id="bs">${opts(o.s, T0, T1 - STEP)}</select><span>–</span><select id="be">${opts(o.e, T0 + STEP, T1)}</select></div>
    <div class="cols" id="bc">${COLORS.map(([n, c]) => `<button data-c="${esc(c)}" class="${c === o.c ? "on" : ""}"><i style="background:${esc(c)}"></i>${esc(n)}</button>`).join("")}</div>
    <div class="btns"><button class="btn p" id="bok">저장</button>${kind === "plan" ? `<button class="btn" id="bdone">${o.ok ? "완료 취소" : "완료 ✓"}</button>` : ""}${kind === "plan" && !isNew ? `<button class="btn" id="bcp">실제로 옮기기</button>` : ""}<button class="btn" id="bg">G 캘린더에 넣기</button>${isNew ? "" : `<button class="btn d" id="bdel">지우기</button>`}<button class="btn" data-x>닫기</button></div>`);
  const q = D.q; setTimeout(() => q("#bt").focus(), 60);
  const read = () => { o.t = q("#bt").value.trim(); o.s = +q("#bs").value; o.e = Math.max(+q("#be").value, o.s + STEP); o.c = q("#bc .on")?.dataset.c || o.c; };
  const put = () => { const arr = d[kind], i = arr.findIndex(x => x.id === o.id); if (i >= 0) arr[i] = o; else arr.push(o); };
  const fin = () => { touch("day-" + k); D.close(); render(true); };
  q("#bc").onclick = e => { const c = e.target.closest("[data-c]"); if (!c) return; q("#bc .on")?.classList.remove("on"); c.classList.add("on"); };
  q("#bok").onclick = () => { read(); put(); fin(); };
  q("#bt").onkeydown = e => { if (e.key === "Enter" && !e.isComposing) { read(); put(); fin(); } };
  if (q("#bdone")) q("#bdone").onclick = () => { read(); o.ok = !o.ok; put(); fin(); };
  if (q("#bdel")) q("#bdel").onclick = () => { D.close();
    if (!o.gid || !calOn()) { delItem(k, kind, o.id); return; }
    const C = dialog(`<h3>Delete<small>블록 지우기</small></h3><p class="hint">이 블록은 구글 캘린더에도 넣었던 일정이에요.</p><div class="btns"><button class="btn d" id="c2">캘린더에서도 지우기</button><button class="btn" id="c1">플래너에서만 지우기</button><button class="btn" data-x>취소</button></div>`);
    C.q("#c1").onclick = () => { C.close(); delItem(k, kind, o.id); };
    C.q("#c2").onclick = async () => { C.close(); try { await gf(`${CAL}/${encodeURIComponent(o.gid)}`, { method: "DELETE" }); } catch (err) { if (err.code !== 404 && err.code !== 410) toast("캘린더 일정은 지우지 못했어요."); } S.gq = {}; delete S.gcal[k]; delItem(k, kind, o.id); }; };
  if (q("#bcp")) q("#bcp").onclick = () => { read(); o.ok = true; put(); d.act.push(Object.assign({}, o, { id: nid(), ok: false })); fin(); toast("fix 칸에 옮겼어요. 실제와 다르면 블록을 눌러 고쳐 주세요."); };
  q("#bg").onclick = async () => { read(); put(); fin(); const g = { title: o.t || "일정", date: k, start: m2s(o.s), end: m2s(o.e) };
    const res = await calAdd(g);
    if (!res) toast("블록을 저장했어요. 캘린더에는 여기서 저장을 눌러 주세요 →", gUrl(g), "추가 화면 열기");
    else if (typeof res === "string") { const b2 = day(k, true)[kind].find(x => x.id === o.id); if (b2) { b2.gid = res; touch("day-" + k); } } };
}
function gevDlg(k, gi) {
  const e = (S.gcal[k] || [])[gi]; if (!e) return;
  const D = dialog(`<h3>Calendar<small>구글 캘린더 일정</small></h3><p style="margin:0;font-size:17px;font-weight:700">${esc(e.title)}</p><p class="hint">${md(k)} ${esc(e.s)}–${esc(e.e)} · 구글 캘린더에 있는 일정이라 플래너 블록과 따로 관리돼요.</p>
    <div class="btns"><button class="btn p" id="gp">plan으로 가져오기</button><button class="btn d" id="gd">구글 캘린더에서 지우기</button><button class="btn" data-x>닫기</button></div>`);
  D.q("#gp").onclick = () => { const r = x => Math.round(x / STEP) * STEP, s = r(Math.max(T0, e.sDay < k ? T0 : s2m(e.s))), en = r(Math.min(T1, e.eDay > k ? T1 : s2m(e.e)));
    day(k, true).plan.push({ id: nid(), s, e: Math.max(en, s + STEP), t: e.title, c: (COLORS[4] || COLORS[0])[1] }); touch("day-" + k); D.close(); render(true); };
  D.q("#gd").onclick = async () => { D.close(); if (!calOn() || !e.id) { toast("구글 캘린더에 연결되어 있지 않아요."); return; }
    try { await gf(`${CAL}/${encodeURIComponent(e.id)}`, { method: "DELETE" }); toast(`구글 캘린더에서 “${e.title}”을(를) 지웠어요`); } catch (err) { if (err.code === 410 || err.code === 404) toast("이미 지워진 일정이에요."); else { toast("지우지 못했어요. 잠시 후 다시 시도해 주세요."); return; } }
    S.gq = {}; S.gcal[k] = (S.gcal[k] || []).filter(x => x !== e); render(true); };
}
function gaddDlg(k) {
  const opts = sel => { let h = ""; for (let m = 0; m <= 1440; m += 30) h += `<option value="${m}" ${m === sel ? "selected" : ""}>${m2s(m)}</option>`; return h; };
  const D = dialog(`<h3>Calendar<small>${md(k)} 구글 캘린더에 추가</small></h3><input class="fld" id="gt" placeholder="일정 이름">
    <div class="row"><label><input type="checkbox" id="ga"> 하루 종일</label><select id="gs">${opts(540)}</select><span>–</span><select id="ge">${opts(600)}</select></div>
    <div class="btns"><button class="btn p" id="gok">추가</button><button class="btn" data-x>닫기</button></div>`);
  setTimeout(() => D.q("#gt").focus(), 60);
  D.q("#gok").onclick = () => { const t = D.q("#gt").value.trim() || "일정", all = D.q("#ga").checked, s = +D.q("#gs").value, e = Math.max(+D.q("#ge").value, s + 30);
    D.close(); calAdd(all ? { title: t, date: k } : { title: t, date: k, start: m2s(s), end: m2s(Math.min(e, 1440)) }); };
}
function rcDlg(key) {
  const y = Y(), id = "rv-" + y, cells = doc(id, true).cells = doc(id, true).cells || {};
  let at = key, c = cells[key];
  if (!c) { const [mm, dd] = key.split("-").map(Number); for (const k2 in cells) { const [m2, d2] = k2.split("-").map(Number); const z = cells[k2]; if (z && m2 === mm && dd >= d2 && dd < d2 + (z.n || 1)) { at = k2; c = z; break; } } }
  c = Object.assign({ c: CATS[0][0], t: "", n: 1 }, c || {});
  const D = dialog(`<h3>Review<small>${+at.split("-")[0]}월 ${+at.split("-")[1]}일</small></h3><input class="fld" id="rt" placeholder="무엇을 보고·읽고·즐겼나요?" value="${esc(c.t)}">
    <div class="cols" id="rc">${CATS.map(([n, col]) => `<button data-c="${esc(n)}" class="${c.c === n ? "on" : ""}"><i style="background:${esc(col)}"></i>${esc(n)}</button>`).join("")}</div>
    <div class="row"><label>며칠 동안</label><select id="rn">${Array.from({ length: 14 }, (_, i) => `<option ${c.n === i + 1 ? "selected" : ""}>${i + 1}</option>`).join("")}</select></div>
    <div class="btns"><button class="btn p" id="rok">저장</button>${cells[at] ? `<button class="btn d" id="rdel">지우기</button>` : ""}<button class="btn" data-x>닫기</button></div>`);
  D.q("#rc").onclick = e => { const b = e.target.closest("[data-c]"); if (!b) return; D.q("#rc .on")?.classList.remove("on"); b.classList.add("on"); };
  D.q("#rok").onclick = () => { cells[at] = { c: D.q("#rc .on")?.dataset.c || CATS[0][0], t: D.q("#rt").value.trim(), n: +D.q("#rn").value }; touch(id); D.close(); render(true); };
  if (D.q("#rdel")) D.q("#rdel").onclick = () => { delete cells[at]; touch(id); D.close(); render(true); };
}
function backupDlg() {
  const D = dialog(`<h3>Backup<small>백업 · 복원 · 하루결 ${VERSION} (${VDATE})</small></h3>
    <p class="hint">${CLIENT_ID && live() ? "구글 드라이브에 자동 저장되고 있어요. 그래도 가끔 백업 파일을 받아 두면 안전해요." : "지금은 이 기기에만 저장돼요. 백업 파일을 받아 두세요."} 백업에는 손글씨와 사진도 들어 있어요.</p>
    <div class="btns"><button class="btn p" id="bdl">백업 파일 받기</button><label class="btn">백업 파일 불러오기<input type="file" id="bul" accept="application/json,.json" hidden></label></div>
    <div class="btns"><button class="btn" id="bsk">테마 바꾸기 (${S.skin})</button>${CLIENT_ID && live() ? `<button class="btn" id="blo">구글 연결 끊기</button>` : ""}<button class="btn" data-x>닫기</button></div>`);
  D.q("#bsk").onclick = () => { D.close(); skin(); };
  if (D.q("#blo")) D.q("#blo").onclick = () => { D.close(); logout(); };
  D.q("#bdl").onclick = () => { const blob = new Blob([JSON.stringify({ app: "harugyeol-planner", v: 2, saved: new Date().toISOString(), docs: S.docs })], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `하루결_백업_${today()}.json`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  D.q("#bul").onchange = async e => { const f = e.target.files[0]; if (!f) return;
    try { const o = JSON.parse(await f.text()), docs = o.docs || o; let n = 0;
      for (const id in docs) { if (!/^[\w.:@+~-]+$/.test(id) || !docs[id] || typeof docs[id] !== "object") continue; S.docs[id] = docs[id]; touch(id); n++; }
      D.close(); render(); toast(`백업에서 ${n}개 묶음을 불러왔어요`);
    } catch (err) { toast("이 파일은 하루결 백업 파일이 아니에요"); } };
}
const skin = () => { S.skin = SKINS[(SKINS.indexOf(S.skin) + 1) % SKINS.length]; document.documentElement.dataset.skin = S.skin; saveUI(); };
function step(n) {
  const d = P(S.date);
  if (S.view === "day") S.date = add(S.date, n);
  else if (S.view === "week") S.date = add(S.date, 7 * n);
  else if (S.view === "month") S.date = K(new Date(d.getFullYear(), d.getMonth() + n, 1));
  else if (S.view === "rwish") { S.wp = Math.max(0, S.wp + n); }
  else if (S.view === "review") { S.rp = Math.max(0, S.rp + n); }
  else if (S.view !== "cover" && S.view !== "note" && S.view !== "info") S.date = K(new Date(d.getFullYear() + n, d.getMonth(), 1));
  render();
}

const app = $("#app");
document.querySelector(".bar").addEventListener("click", e => {
  const b = e.target.closest("[data-a]"); if (!b) return; const a = b.dataset.a;
  if (a === "prev") step(-1); else if (a === "next") step(1);
  else if (a === "today") { S.date = today(); render(); }
  else if (a === "backup") backupDlg();
  else if (a === "menu") { if (document.body.classList.contains("drawer-open")) closeDrawer(); else openDrawer(); }
  else if (a === "view") { const v = b.dataset.v; if (v === "month") S.date = S.date.slice(0, 7) + "-" + (S.date.slice(0, 7) === today().slice(0, 7) ? today().slice(8) : "01"); go(v, true); }
  else if (a === "pen") { if (PEN.tool === "sel" && !PEN.on) PEN.tool = "pen"; setPen(!PEN.on); }
  else if (a === "acct") { if (!CLIENT_ID) toast("config.js에 구글 클라이언트 ID를 넣으면 드라이브 저장과 캘린더 바로 등록이 켜져요."); else if (!live()) login(); else sync(); }
});
$("#jump").addEventListener("change", e => { if (e.target.value) { S.date = e.target.value; render(); } });
app.addEventListener("input", e => {
  const el = e.target;
  if (el.dataset.b) { const [id, path] = el.dataset.b.split("|"); setPath(doc(id, true), path, el.value); touch(id); if (el.closest(".hlr")) el.classList.toggle("v", !!el.value); return; }
  if (el.hasAttribute("data-todo")) { const r = el.closest(".td"), t = findTodo(r.dataset.k, r.dataset.id); if (t) { t.text = el.value; touch("day-" + r.dataset.k); } }
});
let refocus = null;
app.addEventListener("change", e => {
  const el = e.target;
  if (el.dataset.new) { const v = el.value.trim(); if (!v) return; const k = el.dataset.new; day(k, true).todos.push({ id: nid(), text: v, st: "open" }); touch("day-" + k); refocus = k; render(true);
    if (refocus) { app.querySelector(`[data-new="${refocus}"]`)?.focus(); refocus = null; } return; }
  if (el.hasAttribute("data-todo") && !el.value.trim()) { const r = el.closest(".td"), d = day(r.dataset.k, true); d.todos = d.todos.filter(t => t.id !== r.dataset.id); touch("day-" + r.dataset.k); render(true); return; }
  if (el.dataset.habadd !== undefined && el.value.trim()) { doc("cfg", true).habits.push({ id: nid(), name: el.value.trim() }); touch("cfg"); render(true); }
  if (el.tagName === "SELECT" && el.dataset.b) { const [id, path] = el.dataset.b.split("|"); setPath(doc(id, true), path, el.value); touch(id); }
});
app.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing && e.target.matches("input[data-new],input[data-todo],input[data-habadd]")) { e.preventDefault(); e.target.blur(); } });
app.addEventListener("click", async e => {
  const t = e.target;
  const g = t.closest("[data-g]");
  if (g) { const o = JSON.parse(g.dataset.g); if (!calOn()) return; e.preventDefault(); if (o.title) await calAdd(o); else gaddDlg(o.date); return; }
  const blk = t.closest(".blk");
  if (blk && blk.dataset.gi) { gevDlg(blk.dataset.k, +blk.dataset.gi); return; }
  if (blk) { if (blk.dataset.b) blockDlg(blk.closest("[data-lane]").dataset.k, blk.dataset.kind, day(blk.closest("[data-lane]").dataset.k)[blk.dataset.kind].find(x => x.id === blk.dataset.b)); return; }
  const lane = t.closest("[data-lane]");
  if (lane) { const r = lane.getBoundingClientRect(), slot = Math.floor((e.clientY - r.top) / r.height * (T1 - T0) / STEP); blockDlg(lane.dataset.k, lane.dataset.lane, null, Math.min(T1 - STEP, Math.max(T0, T0 + slot * STEP))); return; }
  const n = t.closest("[data-go],[data-mo],[data-day],[data-wk],[data-note],[data-rc],[data-a]"); if (!n) return;
  if (n.dataset.go) { const v = n.dataset.go; if (v === "color") { skin(); return; } if (v === "month") { S.date = S.date.slice(0, 7) + "-01"; } go(v, true); return; }
  if (n.dataset.mo) { S.date = n.dataset.mo + "-01"; go("month", true); return; }
  if (n.dataset.day) { S.date = n.dataset.day; go("day", true); return; }
  if (n.dataset.wk) { S.date = n.dataset.wk; go("week", true); return; }
  if (n.dataset.note) { S.note = n.dataset.note; saveUI(); render(); return; }
  if (n.dataset.rc) { rcDlg(n.dataset.rc); return; }
  const a = n.dataset.a, row = n.closest(".td");
  if (a === "td") { delItem(row.dataset.k, "todos", row.dataset.id); return; }
  if (a === "um") { unmove(row.dataset.k, row.dataset.id); return; }
  if (a === "hm") { const d = day(n.dataset.k, true), i = n.dataset.i; d.hm = d.hm || {}; d.hm[i] = { undefined: "done", done: "moved", moved: undefined }[d.hm[i]]; if (!d.hm[i]) delete d.hm[i]; touch("day-" + n.dataset.k); render(true); return; }
  if (a === "tg") { const tt = findTodo(row.dataset.k, row.dataset.id); tt.st = tt.st === "done" ? "open" : "done"; touch("day-" + row.dataset.k); render(true); }
  else if (a === "tm") { const k = row.dataset.k; move(k, findTodo(k, row.dataset.id), add(k, 1)); render(true); toast(`${md(add(k, 1))}로 넘겼어요`); }
  else if (a === "carry") { const k = n.dataset.k, l = pending(k); l.forEach(([k2, tt]) => move(k2, tt, k)); render(true); toast(`${l.length}개를 ${md(k)}로 이어왔어요`); }
  else if (a === "hab") { const w = doc("wk-" + mon(S.date), true); w.h = w.h || {}; const arr = w.h[n.dataset.h] = w.h[n.dataset.h] || [0, 0, 0, 0, 0, 0, 0]; arr[+n.dataset.i] = arr[+n.dataset.i] ? 0 : 1; touch("wk-" + mon(S.date)); n.classList.toggle("on"); }
  else if (a === "habdel") { const c = doc("cfg", true); c.habits = c.habits.filter(h => h.id !== n.dataset.h); touch("cfg"); render(true); }
  else if (a === "setv") { const [id, path] = n.dataset.p.split("|"), d = doc(id, true); let v = n.dataset.v; if (/^\d+$/.test(v) && path.endsWith(".st")) v = +v;
    if (path.endsWith(".ok")) v = !getPath(d, path); else if (n.dataset.tog && String(getPath(d, path)) === String(v)) v = typeof v === "number" ? 0 : "";
    setPath(d, path, v); touch(id); render(true); }
  else if (a === "pick") { const [id, path] = n.dataset.p.split("|"); pickImage(async f => { const o = await readImage(f, +n.dataset.max || 600); setPath(doc(id, true), path, newImg(o)); touch(id); render(true); }); }
  else if (a === "cv") { const c = doc("cfg", true); c.cover = Object.assign({}, c.cover, { v: n.dataset.v }); touch("cfg"); render(true); }
  else if (a === "wp") { S.wp = Math.max(0, S.wp + +n.dataset.v); render(); }
  else if (a === "rp") { S.rp = Math.max(0, S.rp + +n.dataset.v); render(); }
  else if (a === "rpgo") { S.rp = +n.dataset.v; render(); }
  else if (a === "noteadd") { const id = `${today().slice(0, 7)}-${nid()}`; doc("notes", true).list.push({ id }); touch("notes"); doc("n-" + id, true); touch("n-" + id); S.note = id; saveUI(); render(); }
  else if (a === "g2plan") { const k = S.date, ev = S.gcal[k][+n.dataset.i], r = x => Math.round(x / STEP) * STEP;
    const s = r(Math.max(T0, ev.sDay < k ? T0 : s2m(ev.s))), en = r(Math.min(T1, ev.eDay > k ? T1 : s2m(ev.e)));
    day(k, true).plan.push({ id: nid(), s, e: Math.max(en, s + STEP), t: ev.title, c: (COLORS[3] || COLORS[0])[1] }); touch("day-" + k); render(true); }
});

/* =================================================================
   8. 시작
   ================================================================= */
(async () => {
  await IDB.open();
  const fromIdb = await IDB.all(), legacy = lsGet(LS, null);
  S.docs = Object.assign({}, legacy || {}, fromIdb);
  if (legacy && IDB.db) { IDB.put(legacy && Object.fromEntries(Object.entries(legacy).filter(([k]) => !fromIdb[k]))); try { localStorage.removeItem(LS); } catch (e) {} }
  render();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(seg);
  const sp = $("#splash"); if (sp) setTimeout(() => { sp.classList.add("out"); setTimeout(() => sp.remove(), 600); }, Math.max(0, 650 - performance.now()));
  if ((window.__cfgErr || []).length) toast([...new Set(window.__cfgErr)].join(", ") + "에 오타가 있어 그 파일의 설정을 쓰지 못했어요. 따옴표·쉼표를 확인하세요.");
  else if (!window.PLANNER_DEFAULTS) toast("defaults.js를 읽지 못해 최소 기본값으로 실행 중이에요. 깃허브에 defaults.js가 올라갔는지 확인하세요.");
  if (live()) sync();
  setInterval(() => { if (!document.activeElement?.matches("input,textarea") && !ACT && (S.view === "week" || S.view === "day")) { document.querySelectorAll(".now").forEach(n => { const d = new Date(), m = d.getHours() * 60 + d.getMinutes(); n.style.top = (m - T0) / (T1 - T0) * 100 + "%"; }); } }, 60000);
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    const had = !!navigator.serviceWorker.controller; let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (had && !reloaded && !document.activeElement?.matches("input,textarea") && !ACT) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => { r.update().catch(() => {}); document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") r.update().catch(() => {}); }); }).catch(() => {});
  }
  window.__planner = { S, G, PEN, sync, render };
})();
})();
