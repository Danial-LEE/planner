/* 하루결 플래너 — 동작 (app.js)
   화면·기능을 바꾸려면 Claude에게 요청해 새 파일을 받아 덮어 올리세요. */
(() => {
'use strict';

/* ---------- 설정 합치기 ---------- */
const FALLBACK = { SKIN: "sage", TITLE: "하루결 planner", DAY_START: 6, DAY_END: 24, SLOT: 30, CARRY_DAYS: 30,
  COLORS: [["수업", "#f9c98f"], ["업무", "#b9d8f2"], ["개인", "#c4e3b8"], ["약속", "#f6b8bf"]],
  HABITS: [], DATA_FILE: "하루결_플래너_데이터.json", INK_FILE_PREFIX: "하루결_손글씨_" };
const SET = Object.assign({}, FALLBACK, window.PLANNER_DEFAULTS || {}, window.PLANNER_SETTINGS || {});
const CFG = window.PLANNER_CONFIG || {};
const CLIENT_ID = String(CFG.GOOGLE_CLIENT_ID || "").trim();

/* ---------- 도우미 ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const K = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const P = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const add = (k, n) => { const d = P(k); d.setDate(d.getDate() + n); return K(d); };
const today = () => K(new Date());
const mon = k => { const d = P(k); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return K(d); };
const md = k => { const d = P(k); return `${d.getMonth() + 1}/${d.getDate()}`; };
const nid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const DOW_EN = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MON_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const STEP = [30, 60].includes(+SET.SLOT) ? +SET.SLOT : 30;
const T0 = Math.max(0, Math.min(23, +SET.DAY_START || 0)) * 60;
const T1 = Math.max(T0 / 60 + 1, Math.min(24, +SET.DAY_END || 24)) * 60;
const RH = STEP === 60 ? 44 : 28;
const m2s = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const s2m = s => { const [h, m] = String(s).split(":").map(Number); return h * 60 + (m || 0); };
const COLORS = (Array.isArray(SET.COLORS) && SET.COLORS.length ? SET.COLORS : FALLBACK.COLORS).map(c => [String(c[0]), String(c[1])]);
const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return "Asia/Seoul"; } })();
const isoWeek = k => { const d = P(k); d.setDate(d.getDate() + 3 - (d.getDay() + 6) % 7); const w1 = new Date(d.getFullYear(), 0, 4); return 1 + Math.round(((d - w1) / 864e5 - 3 + (w1.getDay() + 6) % 7) / 7); };
const LS = "harugyeol-v1";
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

/* ---------- 상태 ---------- */
const UI = lsGet(LS + "-ui", {});
const S = { docs: lsGet(LS, {}) || {}, view: UI.view || "day", date: today(), memo: UI.memo || "text", skin: UI.skin || SET.SKIN, gcal: {} };
const saveUI = () => lsSet(LS + "-ui", { view: S.view, memo: S.memo, skin: S.skin });
document.documentElement.dataset.skin = S.skin === "beige" ? "beige" : "sage";

const EMPTY = { dump: "", hl: ["", "", ""], todos: [], plan: [], act: [], memo: "" };
const clone = o => JSON.parse(JSON.stringify(o));
function day(k, make) {
  const id = "day-" + k; let d = S.docs[id];
  if (!d) { if (!make) return EMPTY; d = S.docs[id] = clone(EMPTY); }
  for (const f in EMPTY) if (d[f] == null) d[f] = clone(EMPTY[f]);
  return d;
}
function docOf(id, make, def) { let d = S.docs[id]; if (!d && make) d = S.docs[id] = def(); return d || def(); }
const cfg = make => docOf("cfg", make, () => ({ habits: (SET.HABITS || []).map(n => ({ id: nid(), name: String(n) })) }));
const week = (k, make) => docOf("wk-" + mon(k), make, () => ({ goal: "", review: "", dump: "", h: {} }));
const month = (k, make) => docOf("mo-" + k.slice(0, 7), make, () => ({ goal: "", review: "" }));

let lsT;
function cacheLocal() { clearTimeout(lsT); lsT = setTimeout(() => { if (!lsSet(LS, S.docs)) toast("이 기기의 저장 공간이 부족해요. 손글씨를 정리하거나 구글 드라이브 저장을 켜 주세요."); }, 250); }
function touch(id) {
  if (!S.docs[id]) return; S.docs[id].u = Date.now(); cacheLocal();
  if (id.startsWith("ink-")) G.inkDirty[id.slice(4, 11)] = 1;
  G.dirty = true; chip(); clearTimeout(G.t); G.t = setTimeout(sync, 2000);
}

/* ---------- 못 한 일 이어가기 ---------- */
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
const addTodo = (k, text) => { if (!text.trim()) return; day(k, true).todos.push({ id: nid(), text: text.trim(), st: "open" }); touch("day-" + k); };

/* =================================================================
   구글 연결 (드라이브 저장 + 캘린더)
   ================================================================= */
const SC_DRIVE = "https://www.googleapis.com/auth/drive.file";
const SC_CAL = "https://www.googleapis.com/auth/calendar.events";
const DRV = "https://www.googleapis.com/drive/v3/files", UP = "https://www.googleapis.com/upload/drive/v3/files";
const CAL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const G = { token: null, exp: 0, cal: false, drive: false, client: null, files: lsGet(LS + "-files", {}) || {}, busy: false, again: false, dirty: false, inkDirty: {}, inkLoaded: {}, last: 0, state: "", t: 0 };
(() => { const o = lsGet(LS + "-tok", null); if (o && o.exp > Date.now() + 60000) Object.assign(G, { token: o.t, exp: o.exp, cal: !!o.cal, drive: o.drive !== false }); })();
const was = () => lsGet(LS + "-was", false);
const live = () => !!G.token && G.exp > Date.now() + 30000;

function login() {
  const ga = window.google && google.accounts && google.accounts.oauth2;
  if (!ga) { toast("구글 로그인 도구를 불러오는 중이에요. 잠시 후 다시 눌러 주세요."); return; }
  if (!G.client) G.client = ga.initTokenClient({
    client_id: CLIENT_ID, scope: SC_DRIVE + " " + SC_CAL, callback: onToken,
    error_callback: () => { chip(); toast("구글 연결이 취소되었어요. 기록은 이 기기에 계속 저장돼요."); }
  });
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
  S.gcal = {}; G.inkLoaded = {}; sync(); render();
}
function logout() {
  if (G.token && window.google && google.accounts) try { google.accounts.oauth2.revoke(G.token, () => {}); } catch (e) {}
  G.token = null; lsSet(LS + "-tok", null); lsSet(LS + "-was", false); S.gcal = {}; render(); toast("구글 연결을 끊었어요. 기록은 이 기기와 드라이브에 그대로 있어요.");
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
  const body = JSON.stringify(obj);
  const id = G.files[name] || await fid(name);
  if (id) {
    try { await gf(`${UP}/${id}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "application/json; charset=UTF-8" }, body }); return; }
    catch (e) { if (e.code !== 404) throw e; delete G.files[name]; }
  }
  const b = "harugyeol" + Date.now();
  const mp = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, mimeType: "application/json" })}\r\n--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${body}\r\n--${b}--`;
  const j = await (await gf(`${UP}?uploadType=multipart&fields=id`, { method: "POST", headers: { "Content-Type": "multipart/related; boundary=" + b }, body: mp })).json();
  G.files[name] = j.id; saveFiles();
}
/* 문서(하루·주·달 단위)마다 더 최근에 고친 쪽을 남깁니다. 다른 기기의 기록을 통째로 덮어쓰지 않습니다. */
function merge(rd) {
  let changed = false;
  for (const id in rd || {}) { const r = rd[id], l = S.docs[id]; if (!r || typeof r !== "object") continue; if (!l || (r.u || 0) > (l.u || 0)) { S.docs[id] = r; changed = true; } }
  return changed;
}
const needPush = (rd, ids) => ids.some(id => !rd[id] || (S.docs[id].u || 0) > (rd[id].u || 0));
async function syncInk(m) {
  const name = SET.INK_FILE_PREFIX + m + ".json", remote = await readF(name), rd = (remote && remote.docs) || {};
  const changed = merge(rd), ids = Object.keys(S.docs).filter(id => id.startsWith("ink-" + m));
  if (ids.length && (!remote || needPush(rd, ids))) await writeF(name, { app: "harugyeol-planner-ink", month: m, docs: Object.fromEntries(ids.map(i => [i, S.docs[i]])) });
  delete G.inkDirty[m]; G.inkLoaded[m] = 1; return changed;
}
async function sync() {
  if (!CLIENT_ID || !live() || !G.drive) { chip(); return; }
  if (G.busy) { G.again = true; return; }
  G.busy = true; G.state = "sync"; chip();
  let changed = false;
  try {
    const remote = await readF(SET.DATA_FILE), rd = (remote && remote.docs) || {};
    G.dirty = false;
    changed = merge(rd);
    const ids = Object.keys(S.docs).filter(id => !id.startsWith("ink-"));
    if (ids.length && (!remote || needPush(rd, ids)))
      await writeF(SET.DATA_FILE, { app: "harugyeol-planner", v: 1, saved: new Date().toISOString(), docs: Object.fromEntries(ids.map(i => [i, S.docs[i]])) });
    for (const m of Object.keys(G.inkDirty)) changed = (await syncInk(m)) || changed;
    G.last = Date.now(); G.state = "ok"; cacheLocal();
  } catch (e) { G.state = e.code === "auth" ? "auth" : e.code === "net" ? "net" : "err"; G.dirty = true; }
  G.busy = false; chip();
  if (changed && !document.activeElement?.matches("input,textarea")) render();
  if (G.again) { G.again = false; sync(); }
}
async function loadInk(m) {
  if (!live() || !G.drive || G.inkLoaded[m]) return; G.inkLoaded[m] = 1;
  try { if (await syncInk(m)) { if (S.view === "day" && S.memo === "ink") setupInk(); cacheLocal(); } } catch (e) { G.inkLoaded[m] = 0; }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { if (live()) sync(); else chip(); } else if (G.dirty && live()) sync(); });
setInterval(() => { if (document.visibilityState === "visible" && live() && Date.now() - G.last > 5 * 60000) sync(); }, 60000);

/* 캘린더 */
const hmOf = iso => { const d = new Date(iso); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
async function gLoad(k) {
  if (!live() || !G.cal || S.gcal[k]) return; S.gcal[k] = { loading: 1 };
  try {
    const j = await (await gf(`${CAL}?timeMin=${encodeURIComponent(P(k).toISOString())}&timeMax=${encodeURIComponent(P(add(k, 1)).toISOString())}&singleEvents=true&orderBy=startTime&maxResults=50`)).json();
    S.gcal[k] = { items: (j.items || []).filter(e => e.status !== "cancelled").map(e => { const s = e.start || {}, en = e.end || {};
      return { title: String(e.summary || "(제목 없음)"), all: !!s.date, s: s.dateTime ? hmOf(s.dateTime) : "", e: en.dateTime ? hmOf(en.dateTime) : "",
        sDay: s.dateTime ? K(new Date(s.dateTime)) : (s.date || k), eDay: en.dateTime ? K(new Date(en.dateTime)) : add(en.date || add(k, 1), -1) }; })
      .filter(e => e.sDay <= k && (e.all ? e.eDay >= k : e.eDay > k || (e.eDay === k && e.e > "00:00"))) };
  } catch (e) { S.gcal[k] = { err: e.code || 1 }; }
  if (S.view === "day" && S.date === k) render();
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
  try {
    await gf(CAL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ev) });
    toast(`구글 캘린더에 “${ev.summary}”을(를) 넣었어요`); delete S.gcal[o.date]; gLoad(o.date);
  } catch (e) { toast("캘린더에 바로 넣지 못했어요.", gUrl(o), "직접 추가하기"); }
  return true;
}
const gLink = (o, cls) => `<a class="${cls || "ib gl"}" href="${esc(gUrl(o))}" target="_blank" rel="noopener" data-g="${esc(JSON.stringify(o))}" title="구글 캘린더에 추가">G</a>`;

/* ---------- 알림 ---------- */
let toastT;
function toast(msg, href, label) {
  document.querySelector(".toast")?.remove();
  const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
  if (href) { const a = document.createElement("a"); a.href = href; a.target = "_blank"; a.rel = "noopener"; a.textContent = label || "열기"; t.append(a); }
  document.body.append(t); clearTimeout(toastT); toastT = setTimeout(() => t.remove(), href ? 9000 : 3500);
}

/* =================================================================
   화면
   ================================================================= */
const mins = l => l.reduce((a, b) => a + Math.max(0, b.e - b.s), 0);
const hrs = m => (m / 60).toFixed(m % 60 ? 1 : 0) + "h";

function chip() {
  const el = $("#chip"); if (!el) return;
  let cls = "", txt = "", title = "";
  if (!CLIENT_ID) { txt = "이 기기에 저장"; title = "config.js에 구글 클라이언트 ID를 넣으면 드라이브에 저장돼요"; }
  else if (!live()) { cls = was() ? "warn" : ""; txt = was() ? "구글 다시 연결" : "구글 연결"; title = "눌러서 구글 드라이브·캘린더 연결"; }
  else if (G.state === "sync") { cls = "warn"; txt = "드라이브 저장 중"; }
  else if (G.dirty) { cls = "warn"; txt = G.state === "err" || G.state === "net" ? "저장 대기 · 다시 시도" : "저장 예정"; }
  else if (G.state === "ok") { cls = "ok"; const d = new Date(G.last); txt = `드라이브 저장됨 ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  else { cls = "ok"; txt = "구글 연결됨"; }
  el.className = "chip " + cls; el.title = title; el.innerHTML = `<i></i>${esc(txt)}`;
}
function idx() {
  const y = P(S.date).getFullYear(), cm = P(S.date).getMonth();
  $("#idx").innerHTML = `<span class="lab">${esc(SET.TITLE)}</span>
    <button data-v="day" class="${S.view === "day" ? "on" : ""}">DAILY</button><button data-v="week" class="${S.view === "week" ? "on" : ""}">WEEKLY</button><button data-v="month" class="${S.view === "month" ? "on" : ""}">MONTHLY</button>
    ${MON_EN.map((_, i) => `<button class="m ${S.view === "month" && i === cm ? "on" : ""}" data-mo="${y}-${pad(i + 1)}">${i + 1}</button>`).join("")}
    <span class="sp"></span><button data-a="skin" title="테마 바꾸기">COLOR</button><button data-a="backup">BACKUP</button>
    <button id="chip" class="chip" data-a="acct"></button>`;
  chip();
}
function head(kind, title, sub, extra) {
  return `<header class="ph"><div><span class="kind">${kind}</span><h1>${title}<small>${sub}</small>${extra || ""}</h1></div>
    <div class="nav"><button data-a="prev" aria-label="이전">‹</button><button class="today" data-a="today">TODAY</button><button data-a="next" aria-label="다음">›</button>
    <label title="날짜로 이동">▾<input type="date" id="jump" value="${S.date}" aria-label="날짜로 이동"></label></div></header>`;
}
function mini(k, mode) {
  const d = P(k), first = K(new Date(d.getFullYear(), d.getMonth(), 1)), st = mon(first), tk = today(), wk = mon(k);
  let h = ["월", "화", "수", "목", "금", "토", "일"].map(x => `<span>${x}</span>`).join("");
  for (let i = 0; i < 42; i++) { const c = add(st, i), cd = P(c); if (i >= 35 && cd.getMonth() !== d.getMonth()) break;
    const cls = [cd.getMonth() !== d.getMonth() ? "o" : "", c === tk ? "t" : "", mode === "day" && c === k ? "s" : "", mode === "week" && mon(c) === wk ? "w" : ""].join(" ");
    h += `<button class="${cls}" data-a="goday" data-k="${c}">${cd.getDate()}</button>`; }
  return `<div class="mini">${h}</div>`;
}
function todoRow(k, t, compact) {
  const st = t.st || "open";
  const tag = st === "moved" ? `<span class="tag">→ ${md(t.to)}</span>` : t.from ? `<span class="tag" title="${esc(md(t.from))}부터 이어온 일">↻${t.n > 1 ? t.n : ""}</span>` : "";
  return `<div class="todo ${st}" data-k="${k}" data-id="${esc(t.id)}">
    <button class="chk" data-a="tg" aria-label="완료 표시" ${st === "moved" ? "disabled" : ""}>${st === "done" ? "✓" : st === "moved" ? "›" : ""}</button>
    <input value="${esc(t.text)}" data-f="todo" ${st === "moved" ? "readonly" : ""} aria-label="할 일">${tag}
    ${compact || st !== "open" ? "" : `<button class="ib" data-a="tm" title="내일로 미루기">→</button>${gLink({ title: t.text, date: k })}`}
    ${st === "moved" || compact ? "" : `<button class="ib" data-a="td" title="지우기">×</button>`}</div>`;
}

/* 일간 */
function dayView() {
  const k = S.date, d = day(k), dt = P(k), pend = k >= today() ? pending(k) : [];
  const list = d.todos.filter(t => t.st !== "moved"), done = list.filter(t => t.st === "done").length, pm = mins(d.plan), am = mins(d.act);
  const rows = (T1 - T0) / STEP;
  const lane = (arr, kind) => `<div class="lane ${kind}" data-lane="${kind}" style="height:${rows * RH}px">${kind === "plan" ? gBlocks(k) : ""}${
    arr.map(b => `<div class="blk" data-b="${esc(b.id)}" data-kind="${kind}" style="top:${(b.s - T0) / STEP * RH + 1}px;height:${Math.max(RH - 2, (b.e - b.s) / STEP * RH - 2)}px;background:${esc(b.c)}">${esc(b.t || "(제목 없음)")}<small>${m2s(b.s)}–${m2s(b.e)}</small></div>`).join("")}</div>`;
  const g = S.gcal[k];
  const gHtml = !CLIENT_ID ? `<p class="hint">G 버튼을 누르면 그 날짜·시간이 채워진 구글 캘린더 추가 화면이 열려요. config.js에 클라이언트 ID를 넣고 연결하면 바로 등록되고, 이곳에 그날 일정이 보여요.</p>`
    : !live() ? `<p class="hint">상단 오른쪽 <b>구글 연결</b>을 누르면 그날 일정이 보이고, G 버튼으로 바로 등록돼요.</p>`
    : !G.cal ? `<p class="hint">캘린더 권한이 없어 G 버튼은 추가 화면을 여는 방식으로 작동해요.</p>`
    : g && g.loading ? `<p class="hint">일정을 불러오는 중…</p>`
    : g && g.err ? `<p class="hint">일정을 불러오지 못했어요. <button class="ev" style="display:inline;border:0;color:var(--acc);font-weight:700" data-a="greload">다시 시도</button></p>`
    : g && g.items && g.items.length ? g.items.map((e, i) => `<div class="ev"><time>${e.all ? "종일" : esc(e.s) + "–" + esc(e.e)}</time><span>${esc(e.title)}</span>${e.all ? "" : `<button data-a="g2plan" data-i="${i}">계획에 넣기</button>`}</div>`).join("")
    : `<p class="hint">이날 구글 캘린더 일정이 없어요.</p>`;
  return head(`DAILY PLANNER · ${dt.getFullYear()}`, `${MON_EN[dt.getMonth()]} ${dt.getDate()}`, `${DAY_EN[dt.getDay()]} · ${DOW[dt.getDay()]}요일`, gLink({ title: "", date: k }, "g big"))
  + `<div class="day">
    <aside>
      <section class="sec">${mini(k, "day")}</section>
      <section class="sec"><h2 class="h"><em>Highlight</em>오늘 꼭 할 3가지</h2>
        ${[0, 1, 2].map(i => `<div class="hl"><b>${i + 1}</b><input data-f="hl" data-i="${i}" value="${esc(d.hl[i])}" placeholder="${["가장 중요한 일", "두 번째", "세 번째"][i]}"></div>`).join("")}</section>
      <section class="sec"><h2 class="h"><em>To do</em>할 일<span class="r">${done}/${list.length}</span></h2>
        ${pend.length ? `<div class="carry"><span>지난 날 못 끝낸 일 <b>${pend.length}개</b><br><span class="hint">${esc(pend.slice(0, 2).map(p => p[1].text).join(", "))}${pend.length > 2 ? " 외" : ""}</span></span><button data-a="carry">이어서 하기</button></div>` : ""}
        ${d.todos.map(t => todoRow(k, t)).join("") || `<p class="hint">할 일을 적고 ＋를 눌러요. → 는 내일로 미루기, G는 구글 캘린더에 넣기예요.</p>`}
        <form class="addf" data-form="todo" data-k="${k}"><input class="fld" name="t" placeholder="할 일 추가" autocomplete="off"><button aria-label="추가">＋</button></form></section>
      <section class="sec" style="border-bottom:0"><h2 class="h"><em>Brain dump</em>생각 비우기</h2><textarea class="lined" data-f="dump" placeholder="머릿속을 비워 두는 칸">${esc(d.dump)}</textarea></section>
    </aside>
    <div class="mid" style="--rh:${RH}px"><div class="tlh"><div></div><div>Plan<small>계획</small></div><div>Done<small>실제</small></div></div>
      <div class="tlb"><div class="times">${Array.from({ length: rows }, (_, i) => `<div>${(T0 + i * STEP) % 60 ? "" : pad((T0 + i * STEP) / 60)}</div>`).join("")}</div>${lane(d.plan, "plan")}${lane(d.act, "act")}${k === today() ? `<div class="now" id="now"></div>` : ""}</div></div>
    <div class="rt">
      <section class="sec"><h2 class="h"><em>Today</em>계획과 실제</h2>
        <div class="sum"><div><b>${hrs(pm)}</b><span>계획</span></div><div><b>${hrs(am)}</b><span>실제</span></div><div><b>${list.length ? Math.round(done / list.length * 100) : 0}%</b><span>할 일 완료</span></div></div>
        <div class="bar" title="계획 대비 실제"><i style="width:${pm ? Math.min(100, am / pm * 100) : 0}%"></i></div>
        <p class="hint">Plan 칸을 누르면 계획, Done 칸을 누르면 실제 기록이 생겨요. 계획 블록을 눌러 ‘실제로 옮기기’를 하면 그대로 Done에 복사돼요.</p></section>
      <section class="sec"><h2 class="h"><em>Calendar</em>구글 캘린더</h2>${gHtml}</section>
      <section class="sec grid" style="border-bottom:0"><h2 class="h"><em>Memo</em>생각 · 감정 · 감사<span class="tabs"><button data-a="mm" data-m="text" class="${S.memo === "text" ? "on" : ""}">글</button><button data-a="mm" data-m="ink" class="${S.memo === "ink" ? "on" : ""}">손글씨</button></span></h2>
        ${S.memo === "text" ? `<textarea class="lined" data-f="memo" style="min-height:300px;background-color:#fff" placeholder="오늘의 생각, 감정, 감사한 일">${esc(d.memo)}</textarea>`
        : `<div class="inkw"><canvas id="ink" width="900" height="800"></canvas></div><div class="inkt">${["#2d322f", "#43614f", "#c4553f"].map(c => `<button data-a="pen" data-c="${c}" class="${INK.c === c && !INK.er ? "on" : ""}" aria-label="펜 색"><span class="dot" style="background:${c}"></span></button>`).join("")}<button data-a="er" class="${INK.er ? "on" : ""}">지우개</button><button data-a="inkclr">전체 지우기</button><span class="hint">S펜을 쓰면 손바닥 터치는 무시돼요</span></div>`}</section>
    </div></div>`;
}
function gBlocks(k) {
  const g = S.gcal[k]; if (!g || !g.items) return "";
  return g.items.filter(e => !e.all).map(e => {
    const s = Math.max(T0, e.sDay < k ? T0 : s2m(e.s)), en = Math.min(T1, e.eDay > k ? T1 : s2m(e.e)); if (en <= s) return "";
    return `<div class="blk gev" style="top:${(s - T0) / STEP * RH + 1}px;height:${Math.max(RH - 2, (en - s) / STEP * RH - 2)}px" title="구글 캘린더 일정">${esc(e.title)}<small>G ${esc(e.s)}</small></div>`;
  }).join("");
}

/* 주간 */
function weekView() {
  const m = mon(S.date), w = week(m), hab = cfg().habits, tk = today(), days = Array.from({ length: 7 }, (_, i) => add(m, i));
  const cells = days.map(k => { const d = day(k), dd = P(k);
    return `<div class="wc ${k === tk ? "is-t" : ""}"><button class="wch" data-a="goday" data-k="${k}"><b>${DOW_EN[dd.getDay()]}</b><span>${dd.getMonth() + 1}. ${dd.getDate()}.</span></button>
      ${d.hl.filter(Boolean)[0] ? `<p class="whl">${esc(d.hl.filter(Boolean)[0])}</p>` : ""}${d.todos.map(t => todoRow(k, t, true)).join("")}
      <form class="addf" data-form="todo" data-k="${k}"><input class="fld" name="t" placeholder="추가" autocomplete="off"><button aria-label="추가">＋</button></form>
      <div class="wmeta"><span>plan <i>${hrs(mins(d.plan))}</i></span><span>done <i>${hrs(mins(d.act))}</i></span></div></div>`; }).join("");
  const habRows = hab.map(h => { const arr = (w.h && w.h[h.id]) || [];
    return `<tr><td title="${esc(h.name)}">${esc(h.name)}</td>${days.map((_, i) => `<td><button class="hc ${arr[i] ? "on" : ""}" data-a="hab" data-h="${esc(h.id)}" data-i="${i}" aria-label="${esc(h.name)} ${["월", "화", "수", "목", "금", "토", "일"][i]}"></button></td>`).join("")}<td><button class="ib" style="min-width:24px" data-a="habdel" data-h="${esc(h.id)}" title="습관 지우기">×</button></td></tr>`; }).join("");
  return head(`WEEKLY PLANNER · ${P(m).getFullYear()}.${pad(P(m).getMonth() + 1)}`, `Week ${pad(isoWeek(m))}`, `${md(m)} – ${md(add(m, 6))}`)
  + `<div class="wk"><aside>
      <section class="sec">${mini(m, "week")}</section>
      <section class="sec"><h2 class="h"><em>Goal</em>이번 주 목표</h2><textarea class="lined" data-f="wgoal" style="min-height:96px" placeholder="이번 주에 이루고 싶은 것">${esc(w.goal)}</textarea></section>
      <section class="sec"><h2 class="h"><em>Habit tracker</em></h2>${hab.length ? `<table class="hab"><thead><tr><th></th>${["월", "화", "수", "목", "금", "토", "일"].map(x => `<th>${x}</th>`).join("")}<th></th></tr></thead><tbody>${habRows}</tbody></table>` : `<p class="hint">매일 챙길 습관을 추가해 보세요.</p>`}
        <form class="addf" data-form="hab"><input class="fld" name="t" placeholder="습관 추가" autocomplete="off"><button aria-label="추가">＋</button></form></section>
      <section class="sec" style="border-bottom:0"><h2 class="h"><em>Brain dump</em></h2><textarea class="lined" data-f="wdump" style="min-height:128px" placeholder="이번 주 떠오른 생각">${esc(w.dump)}</textarea></section>
    </aside><div class="wcells">${cells}<div class="wc log grid"><div class="wch"><b>week log</b><span>주간 회고</span></div><textarea class="lined" data-f="wrev" style="background-color:#fff" placeholder="잘한 점 · 아쉬운 점 · 다음 주에 바꿀 것">${esc(w.review)}</textarea></div></div></div>`;
}

/* 월간 */
function monthView() {
  const dt = P(S.date), y = dt.getFullYear(), mo = dt.getMonth(), first = K(new Date(y, mo, 1)), st = mon(first), tk = today(), mdoc = month(S.date);
  let cells = "", tot = 0, dn = 0, mv = 0, pm = 0, am = 0;
  for (let i = 0; i < 42; i++) { const k = add(st, i), dd = P(k); if (i >= 35 && dd.getMonth() !== mo) break;
    const x = day(k), list = x.todos.filter(t => t.st !== "moved"), c = list.filter(t => t.st === "done").length, inM = dd.getMonth() === mo;
    if (inM) { tot += list.length; dn += c; mv += x.todos.filter(t => t.st === "moved").length; pm += mins(x.plan); am += mins(x.act); }
    cells += `<button class="mc ${inM ? "" : "out"} ${k === tk ? "is-t" : ""}" data-a="goday" data-k="${k}"><span><span class="mn">${dd.getDate()}</span></span>${
      x.hl.filter(Boolean).slice(0, 1).map(h => `<span class="mt st">★ ${esc(h)}</span>`).join("")}${
      list.slice(0, 3).map(t => `<span class="mt ${t.st === "done" ? "d" : ""}">${esc(t.text)}</span>`).join("")}${list.length > 3 ? `<span class="mt" style="color:var(--mute)">+${list.length - 3}</span>` : ""}${
      list.length ? `<span class="mbar"><i style="width:${c / list.length * 100}%"></i></span>` : ""}</button>`; }
  return head(`MONTHLY PLANNER · ${y}`, MON_EN[mo], `${mo + 1}월`)
  + `<div class="mo"><div class="cal"><div class="mg">${["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map(x => `<div class="mdow">${x}</div>`).join("")}${cells}</div></div>
    <aside><section class="sec"><h2 class="h"><em>Goal</em>이번 달 목표</h2><textarea class="lined" data-f="mgoal" style="min-height:128px" placeholder="이번 달의 큰 그림">${esc(mdoc.goal)}</textarea></section>
    <section class="sec"><h2 class="h"><em>Record</em>${mo + 1}월 기록</h2>
      <div class="stat"><span>할 일 완료</span><b>${dn} / ${tot}${tot ? ` (${Math.round(dn / tot * 100)}%)` : ""}</b></div>
      <div class="stat"><span>다음으로 넘긴 일</span><b>${mv}건</b></div>
      <div class="stat"><span>계획한 시간</span><b>${hrs(pm)}</b></div>
      <div class="stat"><span>실제 기록 시간</span><b>${hrs(am)}</b></div>
      <div class="bar"><i style="width:${pm ? Math.min(100, am / pm * 100) : 0}%"></i></div></section>
    <section class="sec" style="border-bottom:0"><h2 class="h"><em>Review</em>월간 회고</h2><textarea class="lined" data-f="mrev" placeholder="이번 달을 돌아보며">${esc(mdoc.review)}</textarea></section></aside></div>`;
}

function render() {
  idx(); const app = $("#app");
  app.innerHTML = S.view === "day" ? dayView() : S.view === "week" ? weekView() : monthView();
  if (S.view === "day") { placeNow(); if (S.memo === "ink") { setupInk(); loadInk(S.date.slice(0, 7)); } gLoad(S.date); }
}
function placeNow() {
  const n = $("#now"); if (!n) return; const d = new Date(), m = d.getHours() * 60 + d.getMinutes();
  if (m < T0 || m > T1) { n.style.display = "none"; return; } n.style.top = ((m - T0) / STEP * RH) + "px";
}
setInterval(placeNow, 60000);

/* ---------- 시간 블록 창 ---------- */
function blockDlg(kind, b, preStart) {
  const k = S.date, d = day(k, true), isNew = !b;
  const o = b ? Object.assign({}, b) : { id: nid(), s: preStart, e: Math.min(T1, preStart + 60), t: "", c: COLORS[0][1] };
  const opts = (sel, from, to) => { let h = ""; for (let m = from; m <= to; m += STEP) h += `<option value="${m}" ${m === sel ? "selected" : ""}>${m2s(m)}</option>`; return h; };
  const ov = document.createElement("div"); ov.className = "ov";
  ov.innerHTML = `<div class="dlg" role="dialog" aria-modal="true"><h3>${kind === "plan" ? "Plan" : "Done"} <small style="font:600 14px Pretendard,sans-serif;color:var(--mute)">${kind === "plan" ? "계획" : "실제"} ${isNew ? "추가" : "고치기"}</small></h3>
    <input class="fld" id="bt" placeholder="${kind === "plan" ? "무엇을 할 계획인가요?" : "실제로 무엇을 했나요?"}" value="${esc(o.t)}">
    <div class="row"><label>시간</label><select id="bs">${opts(o.s, T0, T1 - STEP)}</select><span>–</span><select id="be">${opts(o.e, T0 + STEP, T1)}</select></div>
    <div class="cols" id="bc">${COLORS.map(([n, c]) => `<button data-c="${esc(c)}" class="${c === o.c ? "on" : ""}"><span class="dot" style="background:${esc(c)}"></span>${esc(n)}</button>`).join("")}</div>
    <div class="btns"><button class="btn p" id="bok">저장</button>${kind === "plan" && !isNew ? `<button class="btn" id="bcp">실제로 옮기기</button>` : ""}<button class="btn" id="bg">G 캘린더에 넣기</button>${isNew ? "" : `<button class="btn d" id="bdel">지우기</button>`}<button class="btn" id="bx">닫기</button></div></div>`;
  document.body.append(ov); const q = s => ov.querySelector(s); setTimeout(() => q("#bt").focus(), 60);
  const read = () => { o.t = q("#bt").value.trim(); o.s = +q("#bs").value; o.e = Math.max(+q("#be").value, o.s + STEP); o.c = q("#bc .on")?.dataset.c || o.c; };
  const close = () => ov.remove();
  const put = () => { const arr = d[kind], i = arr.findIndex(x => x.id === o.id); if (i >= 0) arr[i] = o; else arr.push(o); };
  const save = () => { read(); put(); touch("day-" + k); close(); render(); };
  q("#bc").onclick = e => { const c = e.target.closest("[data-c]"); if (!c) return; q("#bc .on")?.classList.remove("on"); c.classList.add("on"); };
  q("#bok").onclick = save; q("#bx").onclick = close; ov.onclick = e => { if (e.target === ov) close(); };
  q("#bt").onkeydown = e => { if (e.key === "Enter" && !e.isComposing) save(); };
  if (q("#bdel")) q("#bdel").onclick = () => { d[kind] = d[kind].filter(x => x.id !== o.id); touch("day-" + k); close(); render(); };
  if (q("#bcp")) q("#bcp").onclick = () => { read(); put(); d.act.push(Object.assign({}, o, { id: nid() })); touch("day-" + k); close(); render(); toast("Done 칸에 옮겼어요. 실제와 다르면 블록을 눌러 고쳐 주세요."); };
  q("#bg").onclick = async () => { read(); put(); touch("day-" + k); close(); render();
    const g = { title: o.t || "일정", date: k, start: m2s(o.s), end: m2s(o.e) };
    if (!(await calAdd(g))) toast("블록을 저장했어요. 캘린더에는 여기서 저장을 눌러 주세요 →", gUrl(g), "추가 화면 열기"); };
}

/* ---------- 손글씨 ---------- */
const INK = { c: "#2d322f", er: false };
function setupInk() {
  const c = $("#ink"); if (!c) return; const ctx = c.getContext("2d"), id = "ink-" + S.date, d = S.docs[id];
  ctx.clearRect(0, 0, c.width, c.height);
  if (d && d.png) { const im = new Image(); im.onload = () => ctx.drawImage(im, 0, 0); im.src = d.png; }
  let draw = false, pen = false, last = null, sv;
  const pt = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  c.onpointerdown = e => { if (e.pointerType === "pen") pen = true; if (pen && e.pointerType === "touch") return; draw = true; c.setPointerCapture(e.pointerId); last = pt(e); };
  c.onpointermove = e => { if (!draw) return; const p = pt(e); ctx.lineCap = ctx.lineJoin = "round";
    ctx.globalCompositeOperation = INK.er ? "destination-out" : "source-over"; ctx.strokeStyle = INK.c;
    ctx.lineWidth = INK.er ? 26 : 1.4 + (e.pressure || 0.5) * 3.2; ctx.beginPath(); ctx.moveTo(last[0], last[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); last = p; };
  const end = () => { if (!draw) return; draw = false; clearTimeout(sv); sv = setTimeout(() => { S.docs[id] = { png: c.toDataURL("image/png") }; touch(id); }, 700); };
  c.onpointerup = end; c.onpointercancel = end;
}

/* ---------- 백업 ---------- */
function backupDlg() {
  const ov = document.createElement("div"); ov.className = "ov";
  ov.innerHTML = `<div class="dlg"><h3>Backup <small style="font:600 14px Pretendard,sans-serif;color:var(--mute)">백업 · 복원</small></h3>
    <p class="hint" style="margin:0">${CLIENT_ID && live() ? "구글 드라이브에 자동 저장되고 있어요. 그래도 가끔 백업 파일을 받아 두면 안전해요." : "지금은 이 기기에만 저장돼요. 백업 파일을 받아 두세요."}</p>
    <div class="btns"><button class="btn p" id="bdl">백업 파일 받기</button><label class="btn">백업 파일 불러오기<input type="file" id="bul" accept="application/json,.json" hidden></label></div>
    ${CLIENT_ID && live() ? `<button class="btn" id="blo">구글 연결 끊기</button>` : ""}<button class="btn" id="bx">닫기</button></div>`;
  document.body.append(ov); const q = s => ov.querySelector(s);
  q("#bx").onclick = () => ov.remove(); ov.onclick = e => { if (e.target === ov) ov.remove(); };
  if (q("#blo")) q("#blo").onclick = () => { ov.remove(); logout(); };
  q("#bdl").onclick = () => { const blob = new Blob([JSON.stringify({ app: "harugyeol-planner", v: 1, saved: new Date().toISOString(), docs: S.docs })], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `하루결_백업_${today()}.json`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  q("#bul").onchange = async e => { const f = e.target.files[0]; if (!f) return;
    try { const o = JSON.parse(await f.text()), docs = o.docs || o; let n = 0;
      for (const id in docs) { if (!/^(day|wk|ink)-\d{4}-\d{2}-\d{2}$|^mo-\d{4}-\d{2}$|^cfg$/.test(id) || !docs[id] || typeof docs[id] !== "object") continue; S.docs[id] = docs[id]; touch(id); n++; }
      ov.remove(); render(); toast(`백업에서 ${n}개 묶음을 불러왔어요`);
    } catch (err) { toast("이 파일은 하루결 백업 파일이 아니에요"); } };
}

/* ---------- 입력 ---------- */
const step = n => { if (S.view === "day") S.date = add(S.date, n); else if (S.view === "week") S.date = add(S.date, 7 * n); else { const d = P(S.date); S.date = K(new Date(d.getFullYear(), d.getMonth() + n, 1)); } render(); window.scrollTo(0, 0); };
$("#idx").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.v) { S.view = b.dataset.v; saveUI(); render(); }
  else if (b.dataset.mo) { S.date = b.dataset.mo + "-01"; S.view = "month"; saveUI(); render(); }
  else if (b.dataset.a === "skin") { S.skin = S.skin === "beige" ? "sage" : "beige"; document.documentElement.dataset.skin = S.skin; saveUI(); }
  else if (b.dataset.a === "backup") backupDlg();
  else if (b.dataset.a === "acct") { if (!CLIENT_ID) toast("config.js에 구글 클라이언트 ID를 넣으면 드라이브 저장과 캘린더 바로 등록이 켜져요."); else if (!live()) login(); else sync(); }
});
const app = $("#app");
app.addEventListener("change", e => { if (e.target.id === "jump" && e.target.value) { S.date = e.target.value; render(); } });
app.addEventListener("input", e => {
  const el = e.target, f = el.dataset.f; if (!f) return; const k = S.date;
  if (f === "todo") { const r = el.closest(".todo"), t = findTodo(r.dataset.k, r.dataset.id); if (t) { t.text = el.value; touch("day-" + r.dataset.k); } return; }
  if (f === "hl") { day(k, true).hl[+el.dataset.i] = el.value; touch("day-" + k); }
  else if (f === "dump" || f === "memo") { day(k, true)[f] = el.value; touch("day-" + k); }
  else if (f === "wgoal" || f === "wrev" || f === "wdump") { week(k, true)[{ wgoal: "goal", wrev: "review", wdump: "dump" }[f]] = el.value; touch("wk-" + mon(k)); }
  else if (f === "mgoal" || f === "mrev") { month(k, true)[f === "mgoal" ? "goal" : "review"] = el.value; touch("mo-" + k.slice(0, 7)); }
});
app.addEventListener("submit", e => {
  e.preventDefault(); const f = e.target, v = f.elements.t.value; if (!v.trim()) return;
  if (f.dataset.form === "todo") addTodo(f.dataset.k, v);
  else if (f.dataset.form === "hab") { cfg(true).habits.push({ id: nid(), name: v.trim() }); touch("cfg"); }
  render(); app.querySelector(`form[data-form="${f.dataset.form}"]${f.dataset.k ? `[data-k="${f.dataset.k}"]` : ""} input`)?.focus();
});
app.addEventListener("click", async e => {
  const g = e.target.closest("[data-g]");
  if (g) { const o = JSON.parse(g.dataset.g); if (!o.title || !live() || !G.cal) return; e.preventDefault(); await calAdd(o); return; }
  const blk = e.target.closest(".blk"), lane = e.target.closest("[data-lane]");
  if (blk) { if (blk.dataset.b) blockDlg(blk.dataset.kind, day(S.date)[blk.dataset.kind].find(x => x.id === blk.dataset.b)); return; }
  if (lane) { const r = lane.getBoundingClientRect(), slot = Math.floor((e.clientY - r.top) / RH); blockDlg(lane.dataset.lane, null, Math.min(T1 - STEP, T0 + slot * STEP)); return; }
  const a = e.target.closest("[data-a]"); if (!a) return; const act = a.dataset.a, row = a.closest(".todo");
  if (act === "prev") step(-1); else if (act === "next") step(1);
  else if (act === "today") { S.date = today(); render(); }
  else if (act === "tg") { const t = findTodo(row.dataset.k, row.dataset.id); t.st = t.st === "done" ? "open" : "done"; touch("day-" + row.dataset.k); render(); }
  else if (act === "td") { const d = day(row.dataset.k, true); d.todos = d.todos.filter(t => t.id !== row.dataset.id); touch("day-" + row.dataset.k); render(); }
  else if (act === "tm") { const k = row.dataset.k; move(k, findTodo(k, row.dataset.id), add(k, 1)); render(); toast(`${md(add(k, 1))}로 넘겼어요`); }
  else if (act === "carry") { const l = pending(S.date); l.forEach(([k, t]) => move(k, t, S.date)); render(); toast(`${l.length}개를 오늘로 이어왔어요`); }
  else if (act === "goday") { S.date = a.dataset.k; S.view = "day"; saveUI(); render(); window.scrollTo(0, 0); }
  else if (act === "hab") { const w = week(S.date, true); w.h = w.h || {}; const arr = w.h[a.dataset.h] = w.h[a.dataset.h] || [0, 0, 0, 0, 0, 0, 0]; arr[+a.dataset.i] = arr[+a.dataset.i] ? 0 : 1; touch("wk-" + mon(S.date)); a.classList.toggle("on"); }
  else if (act === "habdel") { const c = cfg(true); c.habits = c.habits.filter(h => h.id !== a.dataset.h); touch("cfg"); render(); }
  else if (act === "mm") { S.memo = a.dataset.m; saveUI(); render(); }
  else if (act === "pen") { INK.c = a.dataset.c; INK.er = false; a.parentNode.querySelectorAll(".on").forEach(x => x.classList.remove("on")); a.classList.add("on"); }
  else if (act === "er") { INK.er = !INK.er; a.classList.toggle("on", INK.er); }
  else if (act === "inkclr") { const c = $("#ink"); c.getContext("2d").clearRect(0, 0, c.width, c.height); const id = "ink-" + S.date; S.docs[id] = { png: "" }; touch(id); }
  else if (act === "greload") { delete S.gcal[S.date]; gLoad(S.date); render(); }
  else if (act === "g2plan") { const ev = S.gcal[S.date].items[+a.dataset.i], r = n => Math.round(n / STEP) * STEP;
    const s = r(Math.max(T0, ev.sDay < S.date ? T0 : s2m(ev.s))), en = r(Math.min(T1, ev.eDay > S.date ? T1 : s2m(ev.e)));
    day(S.date, true).plan.push({ id: nid(), s, e: Math.max(en, s + STEP), t: ev.title, c: (COLORS[4] || COLORS[0])[1] }); touch("day-" + S.date); render(); }
});

/* ---------- 시작 ---------- */
render();
if ((window.__cfgErr || []).length) toast([...new Set(window.__cfgErr)].join(", ") + "에 오타가 있어 그 파일의 설정을 쓰지 못했어요. 따옴표·쉼표를 확인하세요.");
else if (!window.PLANNER_DEFAULTS) toast("defaults.js를 읽지 못해 최소 기본값으로 실행 중이에요. 깃허브에 defaults.js가 올라갔는지 확인하세요.");
if (live()) sync();
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
window.__planner = { S, G, sync, merge };
})();
