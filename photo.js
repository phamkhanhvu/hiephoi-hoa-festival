// Sense AI Photo (sensegroup.vn/photo) trên Vibe Host: bản Node của api/index.php, events.php, sitemap.php.
// Dữ liệu (trước ở thư mục photo/data) nay nằm trong PostgreSQL, bảng photo_fs (đường dẫn → nội dung).
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const VERSION = '1.14.0-vibe';
const CAP_DEFAULT_GB = 3;
const FACE_T = 0.46, ARC_T = 0.30, ARC_GAP = 0.18;
const MAX_UPLOAD = 16 * 1048576;
const GUARD = '<?php http_response_code(404); exit; ?>\n';

// ---------- kho dữ liệu ----------
let pg = null; const mem = new Map(); let memHits = [];
async function init(pool) {
  if (!pool) return;
  pg = pool;
  await pg.query('CREATE TABLE IF NOT EXISTS photo_fs (path text PRIMARY KEY, data bytea NOT NULL, mtime bigint NOT NULL)');
  await pg.query('CREATE TABLE IF NOT EXISTS photo_hits (id bigserial PRIMARY KEY, code text NOT NULL, line text NOT NULL)');
  await pg.query('CREATE INDEX IF NOT EXISTS photo_hits_code ON photo_hits (code)');
}
async function getBuf(p) {
  if (pg) { const r = await pg.query('SELECT data, mtime FROM photo_fs WHERE path = $1', [p]); return r.rows.length ? r.rows[0] : null; }
  return mem.get(p) || null;
}
async function putBuf(p, buf) {
  const t = Math.floor(Date.now() / 1000);
  if (pg) return pg.query('INSERT INTO photo_fs (path, data, mtime) VALUES ($1, $2, $3) ON CONFLICT (path) DO UPDATE SET data = EXCLUDED.data, mtime = EXCLUDED.mtime', [p, buf, t]);
  mem.set(p, { data: buf, mtime: t });
}
async function delPath(p) { if (pg) return pg.query('DELETE FROM photo_fs WHERE path = $1', [p]); mem.delete(p); }
async function delPrefix(pre) {
  if (pg) return pg.query("DELETE FROM photo_fs WHERE path LIKE $1 || '%'", [pre]);
  for (const k of [...mem.keys()]) if (k.startsWith(pre)) mem.delete(k);
}
async function exists(p) { if (pg) return (await pg.query('SELECT 1 FROM photo_fs WHERE path = $1', [p])).rows.length > 0; return mem.has(p); }
async function rd(p, def) {
  const r = await getBuf(p); if (!r) return def;
  let s = r.data.toString('utf8'); if (s.startsWith(GUARD)) s = s.slice(GUARD.length);
  try { const j = JSON.parse(s); return j === null ? def : j; } catch (e) { return def; }
}
async function wr(p, d) { await putBuf(p, Buffer.from(JSON.stringify(d), 'utf8')); }

let chain = Promise.resolve();
function locked(fn) { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; }

// ---------- tiện ích ----------
class Out extends Error { constructor(body, code) { super('out'); this.body = body; this.code = code; } }
const out = (d, code = 200) => { throw new Out(d, code); };
const fail = (msg, code = 400) => out({ ok: false, error: msg }, code);
const now = () => Math.floor(Date.now() / 1000);
const nowMs = () => Date.now();
const hex = n => crypto.randomBytes(n).toString('hex');
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const entries = o => isObj(o) ? Object.entries(o) : Array.isArray(o) ? o.map((v, i) => [String(i), v]) : [];
const vnTime = s => Math.floor(Date.parse(s + '+07:00') / 1000);
function vnDateHour(t) { const d = new Date((t + 7 * 3600) * 1000); const p = n => String(n).padStart(2, '0'); return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}`; }
const cmpArr = (a, b) => { for (let i = 0; i < a.length; i++) { if (a[i] < b[i]) return -1; if (a[i] > b[i]) return 1; } return 0; };
const msub = (s, n) => Array.from(String(s)).slice(0, n).join('');

function jpegInfo(b) {
  if (!b || b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    const len = b.readUInt16BE(i + 2);
    if ((m >= 0xc0 && m <= 0xcf) && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
}
const isPng = b => b && b.length > 8 && b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

function readRaw(req, max) {
  return new Promise((resolve, reject) => {
    let n = 0; const ch = [];
    req.on('data', c => { n += c.length; if (n > max) { reject(new Out({ ok: false, error: 'Ảnh lớn hơn giới hạn tải lên của máy chủ.' }, 413)); req.destroy(); } else ch.push(c); });
    req.on('end', () => resolve(Buffer.concat(ch)));
    req.on('error', reject);
  });
}
function parseMultipart(buf, ct) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(ct || ''); if (!m) return { fields: {}, files: {} };
  const bnd = Buffer.from('--' + (m[1] || m[2]).trim());
  const fields = {}, files = {};
  let pos = buf.indexOf(bnd);
  while (pos !== -1) {
    const start = pos + bnd.length;
    if (buf.slice(start, start + 2).toString() === '--') break;
    const hdrEnd = buf.indexOf('\r\n\r\n', start); if (hdrEnd === -1) break;
    const head = buf.slice(start + 2, hdrEnd).toString('utf8');
    const next = buf.indexOf(bnd, hdrEnd + 4); if (next === -1) break;
    const body = buf.slice(hdrEnd + 4, next - 2);
    const name = (/name="([^"]*)"/i.exec(head) || [])[1];
    const fn = /filename="([^"]*)"/i.exec(head);
    if (name !== undefined) { if (fn) files[name] = { data: body, size: body.length, name: fn[1] }; else fields[name] = body.toString('utf8'); }
    pos = next;
  }
  return { fields, files };
}

// ---------- trạng thái từng lượt gọi ----------
function ctxOf(req, u, body, files) {
  return {
    req, u, body, files,
    p(k, def = '') { if (Object.prototype.hasOwnProperty.call(body, k)) return body[k]; return u.searchParams.has(k) ? u.searchParams.get(k) : def; },
    hdr(k) { return String(req.headers[k] || ''); }
  };
}

// ---------- cấu hình / quyền ----------
let cfgCache;
// Đặt lại mật khẩu quản trị: đặt biến môi trường PHOTO_RESET (chuỗi bất kỳ, mỗi lần một chuỗi mới) trong Vibe rồi triển khai lại.
// Trong 30 phút sau khi máy chủ khởi động, trạm hiện màn hình đặt mật khẩu mới; dùng được một lần cho mỗi chuỗi.
const RESET_NONCE = String(process.env.PHOTO_RESET || '').trim();
const BOOT_AT = Date.now();
async function resetOpen() {
  if (!RESET_NONCE || Date.now() - BOOT_AT > 30 * 60 * 1000) return false;
  const c = await cfg(); return !!c && c.resetNonce !== RESET_NONCE;
}
async function cfg() { if (cfgCache === undefined) cfgCache = await rd('data/config.php', false); return cfgCache; }
async function setCfg(c) { cfgCache = c; await wr('data/config.php', c); }
async function capBytes() { const c = await cfg(); const gb = isObj(c) ? Number(c.capGb ?? CAP_DEFAULT_GB) : CAP_DEFAULT_GB; return Math.floor(gb * 1073741824); }
const hmac = (s, k) => crypto.createHmac('sha256', k).update(s).digest('hex');
function makeToken(c) { const p = 'a.' + (now() + 14 * 86400); return p + '.' + hmac(p, c.secret); }
async function isAdmin(x) {
  const c = await cfg(); if (!c) return false;
  const parts = x.hdr('x-auth').split('.');
  if (parts.length !== 3 || parts[0] !== 'a' || parseInt(parts[1], 10) < now()) return false;
  return safeEq(hmac(parts[0] + '.' + parts[1], c.secret), parts[2]);
}
async function needAdmin(x) { if (!(await isAdmin(x))) fail('Cần đăng nhập quản trị.', 401); }
function clientIp(req) { return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '0'; }

// ---------- sự kiện ----------
async function events() { const e = await rd('data/events.php', {}); return isObj(e) ? e : {}; }
const validCode = c => typeof c === 'string' && /^[a-z0-9]{8}$/.test(c);
const validId = c => typeof c === 'string' && /^[a-f0-9]{12}$/.test(c);
function slugify(s) {
  const map = { a: 'àáạảãâầấậẩẫăằắặẳẵÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴ', e: 'èéẹẻẽêềếệểễÈÉẸẺẼÊỀẾỆỂỄ', i: 'ìíịỉĩÌÍỊỈĨ', o: 'òóọỏõôồốộổỗơờớợởỡÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠ', u: 'ùúụủũưừứựửữÙÚỤỦŨƯỪỨỰỬỮ', y: 'ỳýỵỷỹỲÝỴỶỸ', d: 'đĐ' };
  for (const [to, chars] of Object.entries(map)) for (const ch of Array.from(chars)) s = s.split(ch).join(to);
  s = s.replace(/[\u0300-\u036f]/g, '').toLowerCase();
  s = s.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s.slice(0, 60).replace(/^-+|-+$/g, '');
}
function uniqueSlug(want, code, all) {
  let slug = slugify(want);
  if (slug.length < 2 || ['api', 'assets', 'data', 'tram', 'index'].includes(slug)) slug = (slug !== '' ? slug + '-' : 'album-') + code.slice(0, 4);
  const taken = Object.values(all).map(e => e.slug);
  for (let base = slug, n = 2; taken.includes(slug); n++) slug = base + '-' + n;
  return slug;
}
const evDir = code => 'data/e/' + code;
async function photos(code) { const p = await rd(evDir(code) + '/photos.php', []); return Array.isArray(p) ? p : []; }
async function getEvent(x) {
  const code = x.p('e');
  if (!validCode(code)) fail('Mã sự kiện không hợp lệ.', 404);
  const all = await events();
  if (!all[code]) fail('Không tìm thấy sự kiện.', 404);
  return all[code];
}
async function needEventAccess(x, ev) {
  if (await isAdmin(x)) return;
  const k = x.hdr('x-key');
  if (k !== '' && safeEq(ev.key, k)) return;
  fail('Không có quyền với sự kiện này.', 401);
}
const defaultSettings = () => ({ retouch: 2, tone: true, blur: 2, eyes: true, edge: 2048, logoPos: 'br', logoScale: 14, logoOpacity: 100, faces: true, share: '', keepDays: 7, promo: true, raw: false, link: false, listed: true });
const clampI = (v, a, b, d) => { const n = parseInt(v ?? d, 10); return Math.max(a, Math.min(b, isNaN(n) ? 0 : n)); };
function cleanSettings(inp) {
  const s = defaultSettings();
  if (!isObj(inp)) return s;
  s.retouch = clampI(inp.retouch, 0, 3, 2); s.blur = clampI(inp.blur, 0, 3, 2);
  s.tone = !!inp.tone; s.eyes = !!inp.eyes;
  const edge = parseInt(inp.edge ?? 2560, 10); s.edge = [2048, 2560, 3200].includes(edge) ? edge : 2560;
  const pos = String(inp.logoPos ?? 'br'); s.logoPos = ['br', 'bl', 'tr', 'tl'].includes(pos) ? pos : 'br';
  s.logoScale = clampI(inp.logoScale, 5, 40, 14); s.logoOpacity = clampI(inp.logoOpacity, 20, 100, 100);
  s.faces = !!inp.faces;
  s.listed = !('listed' in inp) || !!inp.listed;
  s.link = !!inp.link; s.raw = !!inp.raw;
  s.promo = !('promo' in inp) || !!inp.promo;
  s.share = msub(String(inp.share ?? '').replace(/\s+/gu, ' ').trim(), 200);
  const looks = {};
  for (const [k, l] of entries(inp.looks)) {
    if (!isObj(l) || Object.keys(looks).length >= 30) continue;
    if (k !== '*' && !/^[\p{L}\p{N} ._()+#-]{1,60}$/u.test(k)) continue;
    const o = { auto: !!l.auto };
    for (const f of ['exp', 'con', 'hi', 'sh', 'warm', 'tint', 'sat']) o[f] = clampI(l[f], -100, 100, 0);
    o.skin = clampI(l.skin, 0, 100, 65);
    o.name = msub(String(l.name ?? '').trim(), 80);
    looks[k] = o;
  }
  s.looks = looks;
  const kd = parseInt(inp.keepDays ?? 7, 10); s.keepDays = [0, 7, 30, 90].includes(kd) ? kd : 7;
  return s;
}
function coverOf(list) {
  const n = list.length;
  for (let k = 0; k < n; k++) { const row = list[(Math.floor(n / 3) + k) % n]; if (row[1] >= row[2]) return String(row[0]); }
  return String(list[Math.floor(n / 3)][0]);
}
async function listIndex(code, entry) {
  const cur = await rd('data/events.json', null);
  let items = isObj(cur) && Array.isArray(cur.events) ? cur.events : [];
  items = items.filter(e => (e.code || '') !== code);
  if (entry) items.push(entry);
  items.sort((a, b) => cmpArr([b.date, b.updated], [a.date, a.updated]));
  await wr('data/events.json', { v: 1, updated: nowMs(), events: items });
}
async function rebuildAlbum(ev, list0) {
  const list = [];
  for (const ph of list0) {
    if (ph.hidden) continue;
    const row = [String(ph.id), ph.w, ph.h, ph.shot];
    if (ph.gid) row.push(String(ph.gid));
    list.push(row);
  }
  const st = cleanSettings(ev.settings);
  const doc = { v: 1, code: ev.code, slug: String(ev.slug || ''), name: ev.name, date: ev.date, logo: parseInt(ev.logo || 0, 10), faces: st.faces, share: st.share, promo: st.promo, updated: nowMs(), photos: list };
  if (st.link && ev.driveSrc) doc.folder = String(ev.driveSrc);
  if (ev.expired) { doc.expired = true; doc.photos = []; doc.faces = false; delete doc.folder; }
  await wr(evDir(ev.code) + '/album.json', doc);
  await listIndex(ev.code, st.listed && !doc.expired && list.length ? { code: ev.code, slug: String(ev.slug || ''), name: ev.name, date: ev.date, n: list.length, cover: coverOf(list), faces: st.faces, updated: doc.updated } : null);
  if (ev.slug) await wr('data/s/' + ev.slug + '.json', doc);
}
async function backfillSlugs() {
  const all = await events(); let changed = false;
  for (const k of Object.keys(all)) {
    if (all[k].slug) continue;
    all[k].slug = uniqueSlug(String(all[k].name), String(all[k].code), all);
    await rebuildAlbum(all[k], await photos(String(all[k].code))); changed = true;
  }
  if (changed) await wr('data/events.php', all);
}
async function migrateFaces() {
  const c = await cfg(); if (c && c.migFaces) return;
  const all = await events();
  for (const k of Object.keys(all)) {
    const ev = all[k]; const ph = await photos(String(ev.code));
    if (ph.length > 0 || ev.expired || (ev.settings && ev.settings.faces)) continue;
    all[k].settings = cleanSettings(Object.assign({}, ev.settings || {}, { faces: true }));
    await rebuildAlbum(all[k], ph);
  }
  await wr('data/events.php', all);
  const c2 = Object.assign({}, await cfg() || {}); c2.migFaces = 1; await setCfg(c2);
}
const sumB = list => list.reduce((n, ph) => n + parseInt(ph.b || 0, 10), 0);
async function totalBytes(all) {
  let sum = 0;
  for (const ev of Object.values(all)) { if (ev.bytes !== undefined) { sum += parseInt(ev.bytes, 10); continue; } sum += sumB(await photos(String(ev.code))); }
  return sum;
}
function driveLeft(ev, list) { if (!ev.drive) return 0; return list.filter(ph => !ph.g).length; }
function eventExpires(ev, list) {
  let kd = cleanSettings(ev.settings).keepDays;
  if (!kd || ev.expired) return 0;
  if (kd < 30 && driveLeft(ev, list) > 0) kd = 30;
  let last = Math.max(vnTime(ev.date + 'T23:59:59') || 0, parseInt(ev.created, 10));
  for (const ph of list) last = Math.max(last, parseInt(ph.up || 0, 10));
  return last + kd * 86400;
}
async function cleanupExpired() {
  const all = await events(); let changed = false;
  for (const k of Object.keys(all)) {
    const code = String(all[k].code); const ph = await photos(code);
    const exp = eventExpires(all[k], ph);
    if (!exp || exp > now()) continue;
    const dir = evDir(code);
    await delPrefix(dir + '/f/'); await delPrefix(dir + '/t/'); await delPath(dir + '/faces.php'); await delPath(dir + '/photos.php');
    all[k].expired = now(); all[k].expiredCount = ph.length; all[k].bytes = 0;
    await rebuildAlbum(all[k], []); changed = true;
  }
  if (changed) await wr('data/events.php', all);
}
let lastCleanup = 0;
async function maybeCleanup() { if (Date.now() - lastCleanup < 3600e3) return; lastCleanup = Date.now(); await locked(cleanupExpired); }
function publicEvent(ev, list) {
  let bytes = 0, hidden = 0;
  for (const ph of list) { bytes += parseInt(ph.b || 0, 10); if (ph.hidden) hidden++; }
  return { code: ev.code, slug: String(ev.slug || ''), name: ev.name, date: ev.date, created: ev.created, logo: parseInt(ev.logo || 0, 10), frameL: parseInt(ev.frameL || 0, 10), frameP: parseInt(ev.frameP || 0, 10), settings: cleanSettings(ev.settings), count: list.length, hidden, bytes, expires: eventExpires(ev, list), expired: parseInt(ev.expired || 0, 10), expiredCount: parseInt(ev.expiredCount || 0, 10), drive: isObj(ev.drive) ? ev.drive : null, driveLeft: driveLeft(ev, list), driveSrc: String(ev.driveSrc || ''), pick: String(ev.pick || '') };
}

// ---------- khách chọn ảnh (link riêng, khác link QR của khách mời) ----------
// data/e/<mã>/pick.php: { items: { <id>: { n: tên file, t: lúc chọn } }, note, sent, upd }. Giữ kèm tên file để vẫn gom được ảnh gốc khi album đã hết hạn.
async function readPicks(code) {
  const d = await rd(evDir(code) + '/pick.php', {});
  return { items: isObj(d.items) ? d.items : {}, note: String(d.note || ''), sent: parseInt(d.sent || 0, 10), upd: parseInt(d.upd || 0, 10) };
}
/** Ảnh được tải lại sau khi chỉnh sẽ có mã mới: tìm lại theo tên file (chỉ khi tên đó là duy nhất trong album). */
function resolvePicks(pk, list) {
  const byId = new Map(list.map(ph => [String(ph.id), ph])), byName = new Map();
  for (const ph of list) if (ph.name) byName.set(ph.name, byName.has(ph.name) ? null : ph);
  const res = [], seen = new Set();
  for (const [id, v] of Object.entries(pk.items)) {
    const ph = byId.get(id) || (v.n && byName.get(v.n)) || null;
    const key = ph ? String(ph.id) : id;
    if (seen.has(key)) continue; seen.add(key);
    res.push({ key: id, id: key, name: ph ? String(ph.name || v.n || '') : String(v.n || ''), t: parseInt(v.t || 0, 10), gone: !ph, hidden: !!(ph && ph.hidden) });
  }
  return res;
}
function needPick(x, ev) {
  const t = x.hdr('x-pick');
  if (!ev.pick || !/^[a-f0-9]{20}$/.test(t) || !safeEq(ev.pick, t)) fail('Link chọn ảnh này đã được đóng hoặc không đúng.', 403);
  if (ev.expired) fail('Album đã hết hạn lưu.', 410);
}
const pickView = (pk, list) => ({ ok: true, ids: resolvePicks(pk, list).filter(r => !r.gone && !r.hidden).map(r => r.id), note: pk.note, sent: pk.sent, upd: pk.upd });

// ---------- API ----------
async function api(req, res, u) {
  const a = u.searchParams.get('a') || '';
  const ct = String(req.headers['content-type'] || '');
  let body = {}, files = {};
  if (req.method === 'POST') {
    const raw = await readRaw(req, MAX_UPLOAD + 4 * 1048576);
    if (/multipart\/form-data/i.test(ct)) { const mp = parseMultipart(raw, ct); body = mp.fields; files = mp.files; }
    else if (/application\/json/i.test(ct)) { try { const j = JSON.parse(raw.toString('utf8')); body = isObj(j) ? j : {}; } catch (e) { body = {}; } body.__raw = raw; }
    else { body = Object.fromEntries(new URLSearchParams(raw.toString('utf8'))); }
  }
  const x = ctxOf(req, u, body, files);
  const needPost = () => { if (req.method !== 'POST') fail('Sai phương thức gọi.', 405); };

  switch (a) {
    case 'status': out({ ok: true, version: VERSION, setup: (await cfg()) !== false && !(await resetOpen()), admin: await isAdmin(x), writable: true, limit: MAX_UPLOAD });
    case 'setup': needPost(); return locked(async () => {
      const reset = await resetOpen();
      if ((await cfg()) !== false && !reset) fail('Hệ thống đã được thiết lập. Hãy đăng nhập.', 409);
      const pw = String(x.p('password'));
      if (pw.length < 8) fail('Mật khẩu cần ít nhất 8 ký tự.');
      const c = Object.assign({}, (await cfg()) || {}, { hash: require('bcryptjs').hashSync(pw, 10), secret: hex(32), created: now() });
      if (reset) { c.resetNonce = RESET_NONCE; await wr('data/throttle.php', {}); }
      await setCfg(c); out({ ok: true, token: makeToken(c) });
    });
    case 'login': needPost(); return locked(async () => {
      const c = await cfg(); if (!c) fail('Hệ thống chưa được thiết lập.', 409);
      const th = await rd('data/throttle.php', {}); const ip = clientIp(req), t = now();
      for (const k of Object.keys(th)) if (th[k].t < t - 900) delete th[k];
      if (th[ip] && th[ip].n >= 8) fail('Nhập sai quá nhiều lần. Thử lại sau 15 phút.', 429);
      const ok = require('bcryptjs').compareSync(String(x.p('password')), String(c.hash).replace(/^\$2y\$/, '$2a$'));
      if (!ok) { th[ip] = { n: (th[ip] ? th[ip].n : 0) + 1, t }; await wr('data/throttle.php', th); fail('Mật khẩu không đúng.', 401); }
      delete th[ip]; await wr('data/throttle.php', th);
      out({ ok: true, token: makeToken(c) });
    });
    case 'events': await needAdmin(x); await migrateFaces(); return locked(async () => {
      await backfillSlugs();
      const c = await cfg();
      if (!c.mig7) {
        const all = await events();
        for (const k of Object.keys(all)) if (parseInt((all[k].settings || {}).keepDays ?? 30, 10) === 30) { all[k].settings = all[k].settings || {}; all[k].settings.keepDays = 7; }
        await wr('data/events.php', all); await setCfg(Object.assign({}, c, { mig7: 1 }));
      }
      await cleanupExpired();
      if (!(await exists('data/events.json'))) for (const ev of Object.values(await events())) await rebuildAlbum(ev, await photos(ev.code));
      const list = []; let total = 0;
      for (const ev of Object.values(await events())) { const pe = publicEvent(ev, await photos(ev.code)); pe.key = ev.key; total += pe.bytes; list.push(pe); }
      list.sort((p, q) => q.created - p.created);
      out({ ok: true, events: list, bytes: total, cap: await capBytes(), hasGkey: !!(await cfg()).gkey });
    });
    case 'gkey': { needPost(); await needAdmin(x);
      const key = String(x.p('key')).trim();
      if (key !== '' && !/^AIza[0-9A-Za-z_-]{30,60}$/.test(key)) fail('Khoá không đúng dạng. Khoá Google bắt đầu bằng "AIza".');
      return locked(async () => { await setCfg(Object.assign({}, await cfg(), { gkey: key })); out({ ok: true, hasGkey: key !== '' }); }); }
    case 'drive_src': { needPost(); const ev = await getEvent(x); await needEventAccess(x, ev);
      const folder = String(x.p('folder'));
      if (folder !== '' && !/^[A-Za-z0-9_-]{10,100}$/.test(folder)) fail('Thư mục Drive không hợp lệ.');
      return locked(async () => { const all = await events(); all[ev.code].driveSrc = folder; await wr('data/events.php', all); await rebuildAlbum(all[ev.code], await photos(ev.code)); out({ ok: true }); }); }
    case 'cap': { needPost(); await needAdmin(x);
      const gb = parseInt(x.p('gb'), 10); if (![1, 2, 3, 5, 8, 12].includes(gb)) fail('Mức giới hạn không hợp lệ.');
      return locked(async () => { await setCfg(Object.assign({}, await cfg(), { capGb: gb })); out({ ok: true, cap: gb * 1073741824 }); }); }
    case 'event_save': { needPost(); await needAdmin(x);
      const name = String(x.p('name')).trim(), date = String(x.p('date'));
      if (name === '' || Array.from(name).length > 120) fail('Nhập tên sự kiện (tối đa 120 ký tự).');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('Ngày sự kiện không hợp lệ.');
      return locked(async () => {
        const all = await events(); let code = x.p('e');
        if (code === '' || code === null || code === undefined) {
          const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
          do { code = ''; for (let i = 0; i < 8; i++) code += abc[crypto.randomInt(abc.length)]; } while (all[code]);
          const want = String(x.p('slug')).trim();
          all[code] = { code, slug: uniqueSlug(want !== '' ? want : name, code, all), key: hex(16), created: now(), logo: 0, settings: defaultSettings() };
        } else if (!validCode(code) || !all[code]) fail('Không tìm thấy sự kiện.', 404);
        all[code].name = name; all[code].date = date;
        await wr('data/events.php', all);
        await rebuildAlbum(all[code], await photos(code));
        const pe = publicEvent(all[code], await photos(code)); pe.key = all[code].key;
        out({ ok: true, event: pe });
      }); }
    case 'event_delete': { needPost(); await needAdmin(x); const ev = await getEvent(x);
      return locked(async () => { const all = await events(); delete all[ev.code]; await wr('data/events.php', all); await delPrefix(evDir(ev.code) + '/'); if (ev.slug) await delPath('data/s/' + ev.slug + '.json'); await listIndex(ev.code, null); out({ ok: true }); }); }
    case 'event': { let ev = await getEvent(x); await needEventAccess(x, ev); await migrateFaces(); ev = await getEvent(x);
      if (!ev.slug) { await locked(backfillSlugs); ev = await getEvent(x); }
      const ph = await photos(ev.code); const pe = publicEvent(ev, ph);
      if (await isAdmin(x)) pe.key = ev.key;
      const c = await cfg();
      out({ ok: true, event: pe, photos: ph, usage: { bytes: await totalBytes(await events()), cap: await capBytes() }, gkey: String((c && c.gkey) || '') }); }
    case 'settings': { needPost(); const ev = await getEvent(x); await needEventAccess(x, ev);
      return locked(async () => {
        const all = await events(); const nw = cleanSettings(x.p('settings', null));
        if (!(await isAdmin(x))) nw.keepDays = cleanSettings(ev.settings).keepDays;
        all[ev.code].settings = nw; await wr('data/events.php', all); await rebuildAlbum(all[ev.code], await photos(ev.code));
        out({ ok: true, settings: nw });
      }); }
    case 'logo': { needPost(); const ev = await getEvent(x); await needEventAccess(x, ev);
      return locked(async () => {
        const all = await events(); const dir = evDir(ev.code);
        const kinds = { logo: ['logo.png', 'logo', 3], framel: ['frame-l.png', 'frameL', 12], framep: ['frame-p.png', 'frameP', 12] };
        const kind = String(x.p('kind', 'logo')); if (!kinds[kind]) fail('Loại hình không hợp lệ.');
        const [fname, field, maxMb] = kinds[kind];
        if (x.p('remove') === '1') { await delPath(`${dir}/${fname}`); all[ev.code][field] = 0; }
        else {
          const f = files.logo; if (!f) fail('Thiếu file ảnh.');
          if (!isPng(f.data) || f.size > maxMb * 1048576) fail(`Hình phải là ảnh PNG dưới ${maxMb} MB.`);
          await putBuf(`${dir}/${fname}`, f.data); all[ev.code][field] = now();
        }
        await wr('data/events.php', all); await rebuildAlbum(all[ev.code], await photos(ev.code));
        out({ ok: true, field, v: all[ev.code][field] });
      }); }
    case 'upload': { needPost(); const ev = await getEvent(x); await needEventAccess(x, ev);
      if (ev.expired) fail('Sự kiện này đã hết hạn lưu, ảnh đã được xoá. Hãy tạo sự kiện mới.', 410);
      let meta; try { meta = JSON.parse(String(body.meta ?? '{}')); } catch (e) { meta = {}; } if (!isObj(meta)) meta = {};
      let gid = String(meta.gid ?? ''); if (!/^[A-Za-z0-9_-]{10,100}$/.test(gid)) gid = '';
      let f = gid === '' ? files.photo : null; const t = files.thumb;
      if (gid === '' && !f) fail('Thiếu file ảnh.');
      if (!t) fail('Thiếu file ảnh.');
      const ti = jpegInfo(t.data); let fi;
      if (gid === '') { fi = jpegInfo(f.data); if (!fi) fail('File tải lên không phải ảnh JPEG.'); if (f.size > 16 * 1048576) fail('Ảnh quá lớn.'); }
      else { fi = [Math.max(1, Math.min(20000, parseInt(meta.w || 0, 10))), Math.max(1, Math.min(20000, parseInt(meta.h || 0, 10)))]; if (fi[0] <= 1 || fi[1] <= 1) fail('Thiếu kích thước ảnh.'); f = { size: 0 }; }
      if (!ti) fail('File tải lên không phải ảnh JPEG.');
      if (t.size > 1048576) fail('Ảnh quá lớn.');
      const src = String(meta.src ?? '').slice(0, 300);
      let cam = String(meta.cam ?? ''); if (!/^[\p{L}\p{N} ._()+#-]{1,60}$/u.test(cam)) cam = '';
      const camName = msub(String(meta.camName ?? ''), 80);
      const replace = !!meta.replace;
      return locked(async () => {
        const code = ev.code; const list = await photos(code); const all = await events(); const cap = await capBytes();
        if ((await totalBytes(all)) + f.size + t.size > cap) fail('Ảnh sự kiện đã dùng hết ' + Math.round(cap / 1073741824 * 10) / 10 + ' GB được phép trên hosting. Tải album cũ về rồi xoá sự kiện cũ, sau đó bấm "Thử lại".', 507);
        const dir = evDir(code); let old = null;
        if (src !== '') {
          for (let i = 0; i < list.length; i++) {
            const ph = list[i]; if ((ph.src || '') !== src) continue;
            if (!replace) out({ ok: true, id: ph.id, dup: true });
            old = ph; list.splice(i, 1);
            await delPath(`${dir}/f/${ph.id}.jpg`); await delPath(`${dir}/t/${ph.id}.jpg`);
            const fc = await rd(`${dir}/faces.php`, null); if (fc) { delete fc[ph.id]; await wr(`${dir}/faces.php`, fc); }
            break;
          }
        }
        let id; do { id = hex(6); } while (await exists(`${dir}/t/${id}.jpg`));
        if (gid === '') await putBuf(`${dir}/f/${id}.jpg`, f.data);
        await putBuf(`${dir}/t/${id}.jpg`, t.data);
        const flags = (Array.isArray(meta.flags) ? meta.flags : []).filter(fl => ['blur', 'eyes'].includes(fl));
        let shot = parseInt(meta.shot || 0, 10); if (!(shot > 0) || shot > now() + 86400) shot = now();
        const row = { id, w: fi[0], h: fi[1], shot, up: now(), b: f.size + t.size, src, name: path.basename(String(meta.name ?? '')).slice(0, 120), flags, hidden: old ? !!old.hidden : false, cam, camName };
        if (gid !== '') { row.gid = gid; row.g = gid; }
        list.push(row);
        await wr(`${dir}/photos.php`, list);
        all[code].bytes = sumB(list); await wr('data/events.php', all);
        if (cleanSettings(ev.settings).faces) {
          const fd = [];
          for (const b of (Array.isArray(meta.fd) ? meta.fd : [])) {
            if (typeof b !== 'string' || b.length > 800) continue;
            const n = Buffer.from(b, 'base64').length;
            if (n === 128 || n === 512) fd.push(b);
            if (fd.length >= 40) break;
          }
          if (fd.length) { const faces = await rd(`${dir}/faces.php`, {}); const fo = isObj(faces) ? faces : {}; fo[id] = fd; await wr(`${dir}/faces.php`, fo); }
        }
        await rebuildAlbum(ev, list);
        out({ ok: true, id, replaced: old ? old.id : null });
      }); }
    case 'photos_clear': { needPost(); const ev = await getEvent(x); await needEventAccess(x, ev);
      return locked(async () => {
        const code = ev.code, dir = evDir(code); const n = (await photos(code)).length;
        await delPrefix(dir + '/f/'); await delPrefix(dir + '/t/');
        await wr(`${dir}/photos.php`, []); await wr(`${dir}/faces.php`, {});
        const all = await events(); all[code].bytes = 0; await wr('data/events.php', all);
        await rebuildAlbum(all[code], []); out({ ok: true, deleted: n });
      }); }
    case 'photo_update': case 'photo_delete': { needPost(); const ev = await getEvent(x); await needEventAccess(x, ev);
      const id = x.p('id'); if (!validId(id)) fail('Mã ảnh không hợp lệ.');
      return locked(async () => {
        const code = ev.code, dir = evDir(code); const list = await photos(code); let found = false, onlyDrive = false;
        for (let i = 0; i < list.length; i++) {
          if (list[i].id !== id) continue; found = true;
          if (a === 'photo_delete') {
            await delPath(`${dir}/f/${id}.jpg`); await delPath(`${dir}/t/${id}.jpg`); list.splice(i, 1);
            const faces = await rd(`${dir}/faces.php`, {}); if (isObj(faces) && faces[id]) { delete faces[id]; await wr(`${dir}/faces.php`, faces); }
          } else {
            if (Object.prototype.hasOwnProperty.call(body, 'hidden')) list[i].hidden = !!body.hidden; else onlyDrive = true;
            if (typeof body.g === 'string' && /^[A-Za-z0-9_-]{10,100}$/.test(body.g)) list[i].g = body.g;
          }
          break;
        }
        if (!found) fail('Không tìm thấy ảnh.', 404);
        await wr(`${dir}/photos.php`, list);
        if (onlyDrive) out({ ok: true });
        const all = await events(); all[code].bytes = sumB(list); await wr('data/events.php', all);
        await rebuildAlbum(ev, list); out({ ok: true });
      }); }
    case 'drive_set': { needPost(); const ev = await getEvent(x); await needEventAccess(x, ev);
      const folder = String(x.p('folder')), link = String(x.p('link'));
      if (!/^[A-Za-z0-9_-]{10,100}$/.test(folder) || !link.startsWith('https://drive.google.com/') || link.length > 300) fail('Thư mục Drive không hợp lệ.');
      return locked(async () => { const all = await events(); all[ev.code].drive = { folder, link }; await wr('data/events.php', all); out({ ok: true }); }); }
    case 'find': { needPost(); const ev = await getEvent(x);
      if (!cleanSettings(ev.settings).faces || ev.expired) fail('Sự kiện này chưa bật tìm ảnh bằng selfie.', 403);
      const d = x.p('d', null); const dim = Array.isArray(d) ? d.length : 0;
      if (dim !== 128 && dim !== 512) fail('Dữ liệu khuôn mặt không hợp lệ.');
      const scale = dim === 512 ? 500 : 200; const qv = [];
      for (const v of d) { if (typeof v !== 'number' && !(typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)))) fail('Dữ liệu khuôn mặt không hợp lệ.'); qv.push(Math.max(-127, Math.min(127, Math.round(Number(v) * scale)))); }
      const hidden = new Set((await photos(ev.code)).filter(ph => ph.hidden).map(ph => String(ph.id)));
      const faces = await rd(evDir(ev.code) + '/faces.php', {});
      let hits = []; let withDim = 0, other = 0; const limit = (FACE_T * 200) * (FACE_T * 200);
      for (const [id, list] of entries(faces)) {
        let best = null, has = false;
        for (const b of (Array.isArray(list) ? list : [])) {
          const raw = Buffer.from(String(b), 'base64');
          if (raw.length !== dim) { other++; continue; }
          has = true; if (hidden.has(id)) continue;
          const av = new Int8Array(raw.buffer, raw.byteOffset, raw.length);
          if (dim === 512) { let dot = 0; for (let i = 0; i < 512; i++) dot += av[i] * qv[i]; const sim = dot / 250000; if (best === null || sim > best) best = sim; }
          else { let sum = 0; for (let i = 0; i < 128; i++) { const tt = av[i] - qv[i]; sum += tt * tt; if (sum > limit) break; } if (best === null || sum < best) best = sum; }
        }
        if (has) withDim++;
        if (best === null) continue;
        if (dim === 512) { if (best >= ARC_T) hits.push([id, Math.round(best * 1000) / 1000]); }
        else if (best <= limit) hits.push([id, Math.round(Math.sqrt(best) / 200 * 1000) / 1000]);
      }
      if (!withDim && other) out({ ok: true, ids: [], dist: [], photosWithFaces: 0, need: dim === 512 ? 128 : 512 });
      if (dim === 512) { hits.sort((p, q) => q[1] - p[1]); if (hits.length) { const cap = Math.min(0.40, hits[0][1] - ARC_GAP); hits = hits.filter(h => h[1] >= cap); } }
      else { hits.sort((p, q) => p[1] - q[1]); if (hits.length) { const cap = hits[0][1] + 0.12; hits = hits.filter(h => h[1] <= cap); } }
      out({ ok: true, ids: hits.map(h => h[0]), dist: hits.map(h => h[1]), photosWithFaces: withDim }); }
    case 'pick_link': { needPost(); const ev = await getEvent(x); await needEventAccess(x, ev);
      const op = String(x.p('op')); if (!['on', 'new', 'off'].includes(op)) fail('Thao tác không hợp lệ.');
      return locked(async () => {
        const all = await events(); const e = all[ev.code]; if (!e) fail('Không tìm thấy sự kiện.', 404);
        if (op === 'off') e.pick = ''; else if (op === 'new' || !e.pick) e.pick = hex(10);
        await wr('data/events.php', all); out({ ok: true, pick: e.pick });
      }); }
    case 'picks': { const ev = await getEvent(x); await needEventAccess(x, ev);
      const pk = await readPicks(ev.code);
      out({ ok: true, pick: String(ev.pick || ''), items: resolvePicks(pk, await photos(ev.code)).map(({ key, ...o }) => o), note: pk.note, sent: pk.sent, upd: pk.upd }); }
    case 'pick_get': { const ev = await getEvent(x); needPick(x, ev); out(pickView(await readPicks(ev.code), await photos(ev.code))); }
    case 'pick_save': { needPost(); const ev0 = await getEvent(x); needPick(x, ev0);
      const idsOf = v => (Array.isArray(v) ? v : []).filter(validId).slice(0, 5000);
      const add = idsOf(body.add), del = idsOf(body.del);
      return locked(async () => {
        const ev = await getEvent(x); needPick(x, ev);
        const list = await photos(ev.code), pk = await readPicks(ev.code);
        const ok = new Map(list.filter(ph => !ph.hidden).map(ph => [String(ph.id), ph]));
        const have = new Map(resolvePicks(pk, list).map(r => [r.id, r.key]));
        for (const id of del) { const k = have.get(id); if (k) { delete pk.items[k]; have.delete(id); } }
        for (const id of add) if (ok.has(id) && !have.has(id)) { pk.items[id] = { n: String(ok.get(id).name || ''), t: now() }; have.set(id, id); }
        if (typeof body.note === 'string') pk.note = msub(body.note.replace(/[\u0000-\u0009\u000b-\u001f]/g, '').trim(), 1000);
        pk.upd = now(); if (body.send === true) pk.sent = pk.upd;
        await wr(evDir(ev.code) + '/pick.php', pk);
        out(pickView(pk, list));
      }); }
    case 'hit': { needPost();
      let j; try { j = JSON.parse((body.__raw || Buffer.alloc(0)).toString('utf8')); } catch (e) { j = null; }
      const code = isObj(j) ? j.e : '';
      if (!validCode(code) || !(await exists(evDir(code) + '/album.json'))) out({ ok: true });
      const n = {};
      for (const k of ['open', 'view', 'save', 'share', 'find', 'app']) { const v = parseInt((j.n || {})[k] || 0, 10); if (v > 0) n[k] = Math.min(v, 500); }
      const pp = {};
      for (const [id, arr] of entries(j.p)) {
        if (!validId(id) || !Array.isArray(arr)) continue;
        pp[id] = [0, 1, 2].map(i => Math.min(50, Math.max(0, parseInt(arr[i] || 0, 10) || 0)));
        if (Object.keys(pp).length >= 200) break;
      }
      const vis = String(j.v || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
      if (Object.keys(n).length) {
        const line = JSON.stringify({ t: now(), v: vis, n, p: pp });
        if (pg) await pg.query('INSERT INTO photo_hits (code, line) VALUES ($1, $2)', [code, line]); else memHits.push([code, line]);
      }
      await maybeCleanup();
      out({ ok: true }); }
    case 'report': { const ev = await getEvent(x); await needEventAccess(x, ev);
      const ph = await photos(ev.code);
      const tot = { open: 0, view: 0, save: 0, share: 0, find: 0, app: 0 };
      const vis = new Set(), hours = {}, pp = {};
      const lines = pg ? (await pg.query('SELECT line FROM photo_hits WHERE code = $1 ORDER BY id', [ev.code])).rows.map(r => r.line) : memHits.filter(h => h[0] === ev.code).map(h => h[1]);
      for (const line of lines) {
        let jj; try { jj = JSON.parse(line); } catch (e) { continue; }
        if (!isObj(jj)) continue;
        if (jj.v) vis.add(String(jj.v));
        const hk = vnDateHour(parseInt(jj.t || 0, 10));
        for (const k of Object.keys(tot)) {
          const c = parseInt((jj.n || {})[k] || 0, 10); if (!c) continue;
          tot[k] += c;
          if (!hours[hk]) hours[hk] = { open: 0, view: 0, save: 0, share: 0, find: 0, app: 0 };
          hours[hk][k] += c;
        }
        for (const [id, arr] of entries(jj.p)) { if (!pp[id]) pp[id] = [0, 0, 0]; for (let i = 0; i < 3; i++) pp[id][i] += parseInt((arr || [])[i] || 0, 10); }
      }
      const hlist = Object.keys(hours).sort().map(hk => Object.assign({ h: hk }, hours[hk]));
      const shown = new Set(); const flag = { blur: 0, eyes: 0 }; let first = 0, last = 0;
      for (const p of ph) {
        if (!p.hidden) shown.add(String(p.id));
        for (const fl of (Array.isArray(p.flags) ? p.flags : [])) if (fl in flag) flag[fl]++;
        const up = parseInt(p.up || 0, 10); if (up && (!first || up < first)) first = up; if (up > last) last = up;
      }
      const top = Object.entries(pp).filter(([id]) => shown.has(id)).map(([id, v]) => ({ id, view: v[0], save: v[1], share: v[2] }));
      top.sort((p, q) => cmpArr([q.save + q.share, q.view], [p.save + p.share, p.view]));
      const pe = publicEvent(ev, ph); delete pe.settings;
      out({ ok: true, event: pe, totals: tot, visitors: vis.size, hours: hlist, top: top.slice(0, 12), flagged: flag, firstUp: first, lastUp: last, now: now() }); }
    default: fail('Không có chức năng này.', 404);
  }
}

// ---------- trang các sự kiện (events.php) và sitemap ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
async function eventsPage(req, res, u) {
  if (u.searchParams.has('e') || u.searchParams.has('s')) {
    const q = new URLSearchParams(); for (const k of ['e', 's']) if (u.searchParams.has(k)) q.set(k, u.searchParams.get(k));
    res.writeHead(302, { Location: 'index.html?' + q.toString() }); return res.end();
  }
  const ROOT = 'https://sensegroup.vn/photo/';
  const en = u.searchParams.get('lang') === 'en';
  const self = en ? ROOT + '?lang=en' : ROOT;
  const doc = await rd('data/events.json', null);
  const list = isObj(doc) && Array.isArray(doc.events) ? doc.events : [];
  const date = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '')); if (!m) return ''; return en ? `${MONTHS[parseInt(m[2], 10) - 1]} ${parseInt(m[3], 10)}, ${m[1]}` : `${parseInt(m[3], 10)} tháng ${parseInt(m[2], 10)}, ${m[1]}`; };
  const link = e => e.slug ? ROOT + encodeURIComponent(e.slug) : ROOT + 'index.html?e=' + encodeURIComponent(e.code);
  const cover = e => e.cover ? ROOT + 'data/e/' + encodeURIComponent(e.code) + '/t/' + encodeURIComponent(e.cover) + '.jpg' : '';
  const title = en ? 'Event photos in Da Lat – find yours with a selfie | Sense Group' : 'Ảnh sự kiện Đà Lạt – Tìm ảnh của bạn bằng selfie | Sense Group';
  let desc = en ? 'See and download photos from events and festivals in Da Lat shot by Sense Group: the Flower Festival, concerts, conferences. Type the event name, upload one selfie to find the photos you are in, and download the originals for free.' : 'Xem và tải ảnh các sự kiện, lễ hội ở Đà Lạt do Sense Group chụp: Festival Hoa, đêm nhạc, hội nghị. Gõ tên sự kiện, tải một tấm selfie là lọc ra ảnh có bạn, tải ảnh gốc miễn phí.';
  const names = list.slice(0, 6).map(e => e.name);
  if (names.length) desc += (en ? ' Events: ' : ' Có: ') + names.join('; ') + '.';
  const ogImg = list.length ? cover(list[0]) : '';
  const ld = { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Ảnh sự kiện Sense Group', description: desc, inLanguage: en ? 'en' : 'vi', url: self,
    publisher: { '@type': 'Organization', name: 'Sense Group', url: 'https://www.sensegroup.vn' },
    mainEntity: { '@type': 'ItemList', numberOfItems: list.length, itemListElement: list.map((e, i) => { const it = { '@type': 'ImageGallery', name: e.name, url: link(e), numberOfItems: parseInt(e.n, 10) }; if (e.date) it.datePublished = e.date; if (cover(e)) it.image = cover(e); return { '@type': 'ListItem', position: i + 1, item: it }; }) } };
  const ldJson = JSON.stringify(ld).replace(/</g, '\\u003C').replace(/>/g, '\\u003E');
  const fmtN = n => en ? Number(n).toLocaleString('en-US') : Number(n).toLocaleString('en-US').replace(/,/g, '.');
  const cards = list.map(e => { const c = cover(e), d = date(e.date);
    return `      <a class="ev" href="${esc(link(e))}">
        <span class="ev-img">${c ? `<img src="${esc(c)}" alt="Ảnh sự kiện ${esc(e.name)}" loading="lazy" decoding="async">` : ''}</span>
        <span class="ev-name">${esc(e.name)}</span>
        <span class="ev-meta">${d ? `<span>${esc(d)}</span>` : ''}<span>${fmtN(parseInt(e.n, 10) || 0) + (en ? ' photos' : ' ảnh')}</span>${e.faces ? `<span class="ev-face">${en ? 'Searchable by selfie' : 'Tìm được bằng selfie'}</span>` : ''}</span>
      </a>`; }).join('\n');
  const html = `<!DOCTYPE html>
<html lang="${en ? 'en' : 'vi'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="theme-color" content="#ffffff">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(self)}">
<link rel="alternate" hreflang="vi" href="${esc(ROOT)}">
<link rel="alternate" hreflang="en" href="${esc(ROOT)}?lang=en">
<link rel="alternate" hreflang="x-default" href="${esc(ROOT)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Sense Group">
<meta property="og:locale" content="${en ? 'en_US' : 'vi_VN'}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(self)}">
${ogImg ? `<meta property="og:image" content="${esc(ogImg)}">
<meta name="twitter:card" content="summary_large_image">
` : ''}<script type="application/ld+json">${ldJson}</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Montserrat:wght@700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="assets/events.css?v=2">
</head>
<body class="dir">
<div id="app">
  <header class="hero">
    <div class="hero-in">
      <a class="brand" href="https://www.sensegroup.vn">Sense Group</a>
      <h1>${en ? 'Your photos from events in Da Lat' : 'Ảnh của bạn ở các sự kiện Đà Lạt'}</h1>
      <p class="lead">${en ? 'Type the name of the event you went to. In the album, one selfie is enough to pick out the photos you are in, and download the originals.' : 'Gõ tên sự kiện bạn đã đến. Trong album, một tấm selfie là đủ để lọc ra những ảnh có bạn, tải về đúng bản gốc.'}</p>
      <p><a href="${esc(en ? ROOT : ROOT + '?lang=en')}" lang="${en ? 'vi' : 'en'}">${en ? 'Tiếng Việt' : 'English'}</a></p>
    </div>
  </header>
  <main class="body">
    <section class="evs" aria-label="Các sự kiện">
${cards}
    </section>
  </main>
  <footer class="foot">
    <p>Ảnh do <a href="https://www.sensegroup.vn">Sense Group</a> chụp tại sự kiện. Không thấy sự kiện của bạn? Quét mã QR ở khu vực chụp ảnh, hoặc hỏi nhân viên Sense.</p>
    <p><a href="privacy.html">Quyền riêng tư</a></p>
  </footer>
</div>
<script type="module">
import { renderDirectory } from './assets/events.js?v=4';
renderDirectory(document.getElementById('app'), new URL('./', location.href).href.replace(/events\\.php$/, ''));
</script>
</body>
</html>`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  return res.end(req.method === 'HEAD' ? '' : html);
}
async function sitemap(req, res) {
  const doc = await rd('data/events.json', null);
  const ms = isObj(doc) && doc.updated ? parseInt(doc.updated, 10) : Date.now();
  const lm = new Date(Math.floor(ms / 1000) * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8' });
  res.end(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://sensegroup.vn/photo/</loc><lastmod>${lm}</lastmod><changefreq>daily</changefreq><priority>0.8</priority></url>
  <url><loc>https://sensegroup.vn/photo/?lang=en</loc><lastmod>${lm}</lastmod><changefreq>daily</changefreq><priority>0.6</priority></url>
</urlset>
`);
}

const DATA_MIME = { '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.html': 'text/html; charset=utf-8' };
async function dataFile(req, res, rel) {
  if (/\.(php|tmp|lock)$/i.test(rel) || rel.includes('..')) { res.writeHead(403); return res.end(); }
  const r = await getBuf(rel);
  if (!r) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Không tìm thấy.'); }
  const ext = path.extname(rel).toLowerCase();
  const immut = /\/[ft]\/[a-f0-9]{12}\.jpg$/.test(rel);
  res.writeHead(200, { 'Content-Type': DATA_MIME[ext] || 'application/octet-stream', 'Content-Length': r.data.length, 'Cache-Control': immut ? 'public, max-age=31536000, immutable' : 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Last-Modified': new Date(Number(r.mtime) * 1000).toUTCString() });
  return res.end(req.method === 'HEAD' ? undefined : r.data);
}

const STATIC_MIME = { '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.bin': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };
function staticFile(req, res, root, rel) {
  const f = path.join(root, rel);
  if (!f.startsWith(root + path.sep) && f !== root) { res.writeHead(403); return res.end(); }
  let st; try { st = fs.statSync(f); } catch (e) { return false; }
  if (!st.isFile()) return false;
  const ext = path.extname(f).toLowerCase();
  const h = { 'Content-Type': STATIC_MIME[ext] || 'application/octet-stream', 'Content-Length': st.size, 'X-Content-Type-Options': 'nosniff' };
  h['Cache-Control'] = ['.html', '.js', '.mjs', '.css'].includes(ext) ? 'no-cache' : 'public, max-age=604800';
  if (ext === '.html' && rel !== 'privacy.html') h['X-Robots-Tag'] = 'noindex, nofollow';
  res.writeHead(200, h);
  if (req.method === 'HEAD') { res.end(); return true; }
  fs.createReadStream(f).pipe(res); return true;
}

// pn: đường dẫn sau /photo (bắt đầu bằng /)
async function handle(req, res, u, root) {
  let rel; try { rel = decodeURIComponent(u.pathname.slice('/photo'.length)); } catch (e) { res.writeHead(400); return res.end(); }
  if (rel === '') { res.writeHead(301, { Location: '/photo/' + u.search }); return res.end(); }
  rel = rel.replace(/^\/+/, '');
  try {
    if (rel === 'api/index.php' || rel === 'api/' || rel === 'api') return await api(req, res, u);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    if (rel === '' || rel === 'events.php') return await eventsPage(req, res, u);
    if (rel === 'sitemap.xml' || rel === 'sitemap.php') return await sitemap(req, res);
    if (rel.startsWith('data/')) return await dataFile(req, res, rel);
    if (rel.split('/').some(p => p.startsWith('.')) || /\.php$/i.test(rel)) { res.writeHead(404); return res.end(); }
    if (/^[a-z0-9][a-z0-9-]*\/$/i.test(rel) && !fs.existsSync(path.join(root, rel))) { res.writeHead(302, { Location: '/photo/' + rel.slice(0, -1) }); return res.end(); }
    if (rel.endsWith('/') || (fs.existsSync(path.join(root, rel)) && fs.statSync(path.join(root, rel)).isDirectory())) {
      if (!rel.endsWith('/')) { res.writeHead(301, { Location: '/photo/' + rel + '/' }); return res.end(); }
      if (staticFile(req, res, root, rel + 'index.html')) return;
    }
    if (staticFile(req, res, root, rel)) return;
    if (/^[a-z0-9][a-z0-9-]*$/i.test(rel) && staticFile(req, res, root, 'index.html')) return;
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Không tìm thấy trang.');
  } catch (e) {
    if (e instanceof Out) {
      if (res.headersSent) return res.end();
      res.writeHead(e.code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return res.end(JSON.stringify(e.body));
    }
    console.error('photo', e);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end('{"ok":false,"error":"Lỗi máy chủ."}');
  }
}

// nhập dữ liệu từ thư mục photo/data cũ: [{path, b64}]
async function importFiles(list) {
  let n = 0;
  for (const it of list) { if (!it || typeof it.path !== 'string' || !it.path.startsWith('data/')) continue; await putBuf(it.path, Buffer.from(String(it.b64 || ''), 'base64')); n++; }
  cfgCache = undefined;
  return n;
}
function importHits(list) { return Promise.all((list || []).map(([code, line]) => pg ? pg.query('INSERT INTO photo_hits (code, line) VALUES ($1, $2)', [code, line]) : memHits.push([code, line]))); }

let readyCache = false;
async function ready() { if (readyCache) return true; readyCache = await exists('meta/ready'); return readyCache; }
async function markReady() { await putBuf('meta/ready', Buffer.from('1')); readyCache = true; }

module.exports = { init, handle, importFiles, importHits, ready, markReady, delPrefix };
