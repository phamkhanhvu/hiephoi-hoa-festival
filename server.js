// Máy chủ Node cho Vibe Host: phục vụ trang tĩnh + API đăng ký (decal, chương trình, gala) + API nội bộ truyền thông.
// Giữ nguyên đường dẫn API cũ (dky/api.php ...) để các trang HTML không phải đổi.
// Lưu dữ liệu: PostgreSQL nếu có biến DATABASE_URL, nếu không thì ghi file trong DATA_DIR.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PORT = parseInt(process.env.PORT || '3000', 10);
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, '.data');
const ADMIN_USER = process.env.ADMIN_USER || '';
const ADMIN_PASS = process.env.ADMIN_PASS || '';
const ADMIN_HASH = process.env.ADMIN_HASH || ''; // bcrypt (tuỳ chọn)

// ---------- lưu trữ ----------
let pool = null;
async function initStore() {
  if (process.env.DATABASE_URL) {
    const { Pool } = require('pg');
    pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === '1' ? { rejectUnauthorized: false } : undefined });
    await pool.query('CREATE TABLE IF NOT EXISTS kv (name text PRIMARY KEY, data jsonb NOT NULL, updated_at timestamptz DEFAULT now())');
    console.log('Lưu dữ liệu: PostgreSQL');
  } else {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    console.log('Lưu dữ liệu: file tại', DATA_DIR, '(chưa có DATABASE_URL)');
  }
}
async function kvGet(name, def) {
  if (pool) { const r = await pool.query('SELECT data FROM kv WHERE name=$1', [name]); return r.rows.length ? r.rows[0].data : def; }
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name + '.json'), 'utf8')); } catch (e) { return def; }
}
async function kvSet(name, val) {
  if (pool) { await pool.query('INSERT INTO kv(name,data) VALUES($1,$2) ON CONFLICT(name) DO UPDATE SET data=$2, updated_at=now()', [name, JSON.stringify(val)]); return; }
  const f = path.join(DATA_DIR, name + '.json');
  fs.writeFileSync(f + '.tmp', JSON.stringify(val)); fs.renameSync(f + '.tmp', f);
}
// một tiến trình duy nhất: khoá bằng hàng đợi promise
let chain = Promise.resolve();
function locked(fn) { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; }

// ---------- tiện ích ----------
const pad = (n, l = 2) => String(n).padStart(l, '0');
function vn(d = new Date()) { return new Date(d.getTime() + 7 * 3600e3); }
function dateStr(d = new Date()) { const v = vn(d); return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())} ${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}:${pad(v.getUTCSeconds())}`; }
function isoC(d = new Date()) { return dateStr(d).replace(' ', 'T') + '+07:00'; }
function stamp(d = new Date()) { return dateStr(d).replace(/[-: ]/g, '').replace(/^(\d{8})(\d{6})$/, '$1-$2'); }
const at = s => new Date(s.replace(' ', 'T') + '+07:00').getTime();
class HttpErr extends Error { constructor(msg, code = 400, extra = {}) { super(msg); this.code = code; this.extra = extra; } }
const fail = (m, c = 400, x = {}) => { throw new HttpErr(m, c, x); };
function clean(v, max) {
  let s = (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') ? String(v).trim() : '';
  s = s.replace(/[\x00-\x1F\x7F]+/g, ' ');
  return Array.from(s).slice(0, max).join('');
}
function cleanMl(v, max) { // giữ xuống dòng (API nội bộ)
  let s = (typeof v === 'string' || typeof v === 'number') ? String(v).trim() : '';
  s = s.replace(/\r\n?/g, '\n');
  return Array.from(s).slice(0, max).join('');
}
const csvCell = s => { s = String(s ?? ''); if (s !== '' && '=+-@\t\r'.includes(s[0])) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
function clientIp(req) { const x = (req.headers['x-forwarded-for'] || '').split(',')[0].trim(); return x || req.socket.remoteAddress || ''; }
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
async function readBody(req) {
  return new Promise((res, rej) => {
    let n = 0; const ch = [];
    req.on('data', c => { n += c.length; if (n > 1e6) { rej(new HttpErr('Dữ liệu quá lớn.', 413)); req.destroy(); } else ch.push(c); });
    req.on('end', () => { try { const j = JSON.parse(Buffer.concat(ch).toString('utf8') || '[]'); res(j && typeof j === 'object' ? j : {}); } catch (e) { res(null); } });
    req.on('error', rej);
  });
}

// ---------- phiên admin ----------
const sessions = new Map(); // sid -> {admin, csrf, exp}
function parseCookies(req) { const o = {}; (req.headers.cookie || '').split(/;\s*/).forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i)] = decodeURIComponent(p.slice(i + 1)); }); return o; }
function getSession(req) { const sid = parseCookies(req).ttnb_sess; const s = sid && sessions.get(sid); if (s && s.exp > Date.now()) return s; if (s) sessions.delete(sid); return null; }
function startSession(res) {
  const sid = crypto.randomBytes(24).toString('hex');
  const s = { admin: true, csrf: crypto.randomBytes(24).toString('hex'), exp: Date.now() + 12 * 3600e3 };
  sessions.set(sid, s);
  res.setHeader('Set-Cookie', `ttnb_sess=${sid}; Path=/; HttpOnly; Secure; SameSite=Lax`);
  return s;
}
async function checkAdminKv(user, pass) {
  const a = await kvGet('admin', null);
  if (!a || !a.salt) return false;
  const h = crypto.scryptSync(String(pass), Buffer.from(a.salt, 'hex'), 32).toString('hex');
  const eq = (x, y) => { const p = Buffer.from(String(x)), q = Buffer.from(String(y)); return p.length === q.length && crypto.timingSafeEqual(p, q); };
  return eq(a.user, user) && eq(a.hash, h);
}
function checkPass(user, pass) {
  const eq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
  if (!ADMIN_USER || !eq(ADMIN_USER, user)) return false;
  if (ADMIN_HASH) { try { return require('bcryptjs').compareSync(String(pass), ADMIN_HASH); } catch (e) { return false; } }
  return ADMIN_PASS !== '' && eq(ADMIN_PASS, pass);
}

// ---------- đặt lại tài khoản quản trị bằng liên kết dùng một lần ----------
// Trong mã chỉ có SHA-256 của mã bí mật (mã thật chỉ gửi riêng cho chủ trang). Hết hạn theo RESET_UNTIL; dùng xong là khoá.
// Lần sau cần đặt lại: tạo mã mới, thay RESET_HASH + RESET_UNTIL rồi push.
const RESET_HASH = '657c1d341f2ec4eb719432ef4adcc26c6e28eaf47eebbbcddd24e4c519bb0cee';
const RESET_UNTIL = at('2026-12-25 23:59:59');
const resetTries = new Map(); // ip -> {n, t}
async function adminReset(req, res, u) {
  const page = (msg, form) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer' }); res.end(`<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Đặt lại mật khẩu quản trị</title><body style="font-family:system-ui,sans-serif;max-width:26rem;margin:3rem auto;padding:0 1rem;line-height:1.5"><h1 style="font-size:1.3rem">Đặt lại mật khẩu quản trị</h1><p id="m">${msg}</p>${form || ''}</body></html>`); };
  const ip = clientIp(req), now = Date.now(), tr = resetTries.get(ip);
  if (tr && now - tr.t > 900e3) resetTries.delete(ip);
  if ((resetTries.get(ip)?.n || 0) >= 10) fail('Thử quá nhiều lần. Vui lòng thử lại sau 15 phút.', 429);
  const post = req.method === 'POST';
  const b = post ? ((await readBody(req)) || {}) : {};
  const tok = String(post ? (b.t ?? '') : (u.searchParams.get('t') || ''));
  const good = () => { const x = Buffer.from(sha(tok)), y = Buffer.from(RESET_HASH); return x.length === y.length && crypto.timingSafeEqual(x, y); };
  const dead = now > RESET_UNTIL || (await kvGet('admin-reset-used', null)) === RESET_HASH;
  if (dead || !good()) {
    const c = resetTries.get(ip) || { n: 0, t: now }; c.n++; resetTries.set(ip, c);
    if (post) fail('Liên kết không hợp lệ, đã dùng hoặc đã hết hạn.', 403);
    return page('Liên kết không hợp lệ, đã dùng hoặc đã hết hạn.');
  }
  if (!post) {
    const cur = await kvGet('admin', null);
    const esc = s => String(s).replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt(0) + ';');
    const inp = 'style="display:block;width:100%;box-sizing:border-box;padding:.6rem;margin:.2rem 0 .9rem;font-size:1rem"';
    return page('Nhập tên đăng nhập và mật khẩu mới (tối thiểu 10 ký tự). Liên kết này chỉ dùng được một lần.', `<form id="f"><label>Tên đăng nhập<input name="user" autocomplete="username" required maxlength="60" value="${esc(cur && cur.user ? cur.user : (ADMIN_USER || ''))}" ${inp}></label><label>Mật khẩu mới<input name="pass" type="password" autocomplete="new-password" required minlength="10" ${inp}></label><label>Nhập lại mật khẩu<input name="pass2" type="password" autocomplete="new-password" required minlength="10" ${inp}></label><button style="padding:.7rem 1.2rem;font-size:1rem">Lưu mật khẩu mới</button></form><script>var f=document.getElementById('f'),m=document.getElementById('m');f.onsubmit=function(e){e.preventDefault();fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({t:new URLSearchParams(location.search).get('t'),user:f.user.value,pass:f.pass.value,pass2:f.pass2.value})}).then(function(r){return r.json()}).then(function(j){if(j.ok){f.remove();history.replaceState(null,'',location.pathname);m.textContent='Đã lưu. Anh đăng nhập lại ở trang quản trị bằng tài khoản mới.'}else{m.textContent=j.error||'Có lỗi, vui lòng thử lại.';m.style.color='#b00020'}}).catch(function(){m.textContent='Mất kết nối, vui lòng thử lại.'})}</script>`);
  }
  const user = clean(b.user ?? '', 60), p1 = String(b.pass ?? ''), p2 = String(b.pass2 ?? '');
  if (!user || p1.length < 10) fail('Tên đăng nhập không được trống và mật khẩu tối thiểu 10 ký tự.');
  if (p1 !== p2) fail('Hai lần nhập mật khẩu chưa khớp.');
  const salt = crypto.randomBytes(16);
  await locked(async () => {
    if ((await kvGet('admin-reset-used', null)) === RESET_HASH) fail('Liên kết đã được dùng.', 403);
    await kvSet('admin', { user, salt: salt.toString('hex'), hash: crypto.scryptSync(p1, salt, 32).toString('hex') });
    await kvSet('admin-reset-used', RESET_HASH);
  });
  sessions.clear(); // đăng xuất mọi phiên cũ
  return json(res, { ok: true });
}

// ---------- API đăng ký (decal / chương trình / gala) ----------
const CLOSE_AT = at('2026-12-10 23:59:59');
const GROUPS = ['Chủ shop hoa', 'Vựa hoa', 'Florist', 'Nhà vườn / trang trại', 'Công ty / doanh nghiệp ngành hoa', 'Hội viên Hiệp hội', 'Người yêu hoa / du khách', 'Khác'];
const PROGS = ['Đêm gala "Vũ Điệu Sắc Hoa" 18/12', 'Lễ kỷ niệm 20 năm Hiệp hội 18/12', 'Lễ khai mạc Festival 20/12', 'Triển lãm quốc tế hoa Lan Hồ Điệp', 'Triển lãm hoa tươi nghệ thuật quốc tế', 'Tour "Đà Lạt muôn màu sắc hoa"', 'Tour trải nghiệm Festival cùng Vietravel (17–20/12)', 'Phiên chợ Rau Hoa', 'Hội thảo KH&CN ngành hoa 22/12', 'Open Day Apollo / Hoa Chi An / THT'];
const TYPES = ['Chủ shop hoa', 'Vựa hoa', 'Florist', 'Công ty kinh doanh chuỗi giá trị ngành hoa', 'Hội viên Hiệp hội', 'Đoàn / xe đoàn'];
const VEHICLES = ['Ô tô con', 'Xe đoàn (16–45 chỗ)', 'Xe tải / xe chở hàng', 'Khác'];
const KINDS = ['Nhóm đồng hành / tài trợ (01–08)', 'Khách dự riêng Gala (09)', 'Khách mời của Ban Tổ chức'];
const GALA = { MAX_SEATS: 20, EARLY_END: at('2026-12-05 23:59:59'), P_EARLY: 2000000, P: 2500000, P_KID: 1000000 };
const normPlate = p => String(p).toUpperCase().replace(/[^A-Z0-9]/g, '');

const FORMS = {
  dky: {
    key: 'dky', max: 5000, file: 'dang-ky-chuong-trinh', salt: 'dky', expired: 'Đã hết hạn đăng ký (10/12/2026).',
    head: ['STT', 'Thời gian', 'Nhóm', 'Đơn vị / họ tên', 'Người liên hệ', 'Điện thoại', 'Email', 'Tỉnh / thành', 'Số người', 'Chương trình đăng ký', 'Ghi chú'],
    csv: r => [r.stt, r.at, r.group, r.org, r.contact, r.phone, r.email, r.province, r.people, (r.progs || []).join('; '), r.note],
    build(b, rows) {
      const group = clean(b.group, 80), org = clean(b.org, 120), contact = clean(b.contact, 80);
      const phone = clean(b.phone, 20).replace(/[^0-9+]/g, ''), email = clean(b.email, 120), province = clean(b.province, 60);
      const people = parseInt(b.people, 10) || 0, note = clean(b.note, 300);
      const progs = [...new Set((Array.isArray(b.progs) ? b.progs : []).filter(p => typeof p === 'string' && PROGS.includes(p)))];
      if (!GROUPS.includes(group)) fail('Vui lòng chọn nhóm đối tượng.');
      if (!org) fail('Vui lòng nhập tên đơn vị hoặc họ tên.');
      if (!contact) fail('Vui lòng nhập tên người liên hệ.');
      if (!/^(\+?84|0)[0-9]{8,10}$/.test(phone)) fail('Số điện thoại chưa đúng.');
      if (email && !validEmail(email)) fail('Email chưa đúng.');
      if (!province) fail('Vui lòng nhập tỉnh / thành.');
      if (people < 1 || people > 200) fail('Số người tham dự từ 1 đến 200.');
      if (!progs.length) fail('Vui lòng chọn ít nhất một chương trình.');
      if (!b.agree) fail('Vui lòng xác nhận thông tin đã khai.');
      return { row: { group, org, contact, phone, email, province, people, progs, note }, extra: {} };
    }
  },
  decal: {
    key: 'decal', max: 3000, file: 'dang-ky-decal', salt: 'dcl', expired: 'Đã hết hạn đăng ký decal (10/12/2026).',
    head: ['STT', 'Thời gian', 'Nhóm', 'Đơn vị / họ tên', 'Người liên hệ', 'Điện thoại', 'Loại xe', 'Biển số', 'Ghi chú'],
    csv: r => [r.stt, r.at, r.type, r.org, r.contact, r.phone, r.vehicle, r.plate, r.note],
    build(b, rows) {
      const type = clean(b.type, 80), org = clean(b.org, 120), contact = clean(b.contact, 80);
      const phone = clean(b.phone, 20).replace(/[^0-9+]/g, ''), vehicle = clean(b.vehicle, 60);
      const plateRaw = clean(b.plate, 20), plate = normPlate(plateRaw), note = clean(b.note, 200);
      if (!TYPES.includes(type)) fail('Vui lòng chọn nhóm đối tượng.');
      if (!org) fail('Vui lòng nhập tên đơn vị hoặc họ tên.');
      if (!contact) fail('Vui lòng nhập tên người liên hệ.');
      if (!/^(\+?84|0)[0-9]{8,10}$/.test(phone)) fail('Số điện thoại chưa đúng.');
      if (!VEHICLES.includes(vehicle)) fail('Vui lòng chọn loại xe.');
      if (!/^[0-9]{2}[A-Z]{1,2}[0-9]{4,6}$/.test(plate)) fail('Biển số chưa đúng định dạng (ví dụ 49A-123.45).');
      if (!b.agree) fail('Vui lòng xác nhận cam kết sử dụng decal.');
      for (const r of rows) if (normPlate(r.plate) === plate) fail('Biển số này đã đăng ký, STT ' + pad(r.stt, 4) + '. Mỗi xe chỉ nhận một decal.', 409);
      return { row: { type, org, contact, phone, vehicle, plate: plateRaw === '' ? plate : plateRaw.toUpperCase(), note }, extra: {} };
    }
  },
  gala: {
    key: 'gala', max: 3000, file: 'dang-ky-gala', salt: 'gala', expired: 'Đã hết hạn đăng ký Gala (10/12/2026).',
    head: ['STT', 'Thời gian', 'Hình thức', 'Đơn vị / họ tên', 'Người liên hệ', 'Điện thoại', 'Email', 'Người lớn', 'Trẻ em', 'Danh sách khách', 'Ghi chú', 'Mức giá', 'Tạm tính (VNĐ)'],
    csv: r => [r.stt, r.at, r.kind, r.org, r.contact, r.phone, r.email, r.adults, r.kids, r.guests, r.note, r.tier ?? '', r.amount ?? 0],
    status: () => ({ early: Date.now() <= GALA.EARLY_END }),
    build(b, rows) {
      const kind = clean(b.kind, 80), org = clean(b.org, 120), contact = clean(b.contact, 80);
      const phone = clean(b.phone, 20).replace(/[^0-9+]/g, ''), email = clean(b.email, 120);
      const adults = parseInt(b.adults, 10) || 0, kids = parseInt(b.kids, 10) || 0, guests = clean(b.guests, 400), note = clean(b.note, 300);
      if (!KINDS.includes(kind)) fail('Vui lòng chọn hình thức tham dự.');
      if (!org) fail('Vui lòng nhập tên đơn vị hoặc họ tên.');
      if (!contact) fail('Vui lòng nhập tên người liên hệ.');
      if (!/^(\+?84|0)[0-9]{8,10}$/.test(phone)) fail('Số điện thoại chưa đúng.');
      if (email && !validEmail(email)) fail('Email chưa đúng.');
      if (adults < 1 || adults > GALA.MAX_SEATS || kids < 0 || kids > GALA.MAX_SEATS) fail('Số khách chưa đúng (tối đa ' + GALA.MAX_SEATS + ' mỗi loại, ít nhất 1 người lớn).');
      if (!b.agree) fail('Vui lòng xác nhận thông tin đã khai.');
      const paying = kind === KINDS[1], early = Date.now() <= GALA.EARLY_END;
      const tier = paying ? (early ? 'Early bird' : 'Giá thường') : 'Không thu phí';
      const amount = paying ? adults * (early ? GALA.P_EARLY : GALA.P) + kids * GALA.P_KID : 0;
      return { row: { kind, org, contact, phone, email, adults, kids, guests, note, tier, amount }, extra: { tier, amount } };
    }
  }
};

async function formApi(name, action, req, res, ses) {
  const F = FORMS[name];
  const rowsKey = name + '-rows';
  if (action === 'status') {
    const rows = await kvGet(rowsKey, []);
    return json(res, { ok: true, count: rows.length, open: Date.now() <= CLOSE_AT, ...(F.status ? F.status() : {}) });
  }
  if (action === 'list' || action === 'export') {
    if (!(ses && ses.admin)) fail('Cần đăng nhập ở trang truyền thông nội bộ trước.', 401);
    const rows = await kvGet(rowsKey, []);
    if (action === 'list') return json(res, { ok: true, rows });
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${F.file}-${stamp()}.csv"`, 'Cache-Control': 'no-store' });
    return res.end('﻿' + F.head.join(',') + '\r\n' + rows.map(r => F.csv(r).map(csvCell).join(',')).join('\r\n') + (rows.length ? '\r\n' : ''));
  }
  if (action !== 'register' || req.method !== 'POST') fail('Yêu cầu không hợp lệ.', 405);
  if (Date.now() > CLOSE_AT) fail(F.expired, 403);
  const b = await readBody(req);
  if (!b || Array.isArray(b)) fail('Dữ liệu không hợp lệ.');
  if (b.website) return json(res, name === 'decal' ? { ok: true, stt: 0 } : { ok: true, stt: 0, code: '0000' });
  const ipk = sha(clientIp(req) + F.salt);
  const result = await locked(async () => {
    const rate = await kvGet(name + '-rate', {});
    const now = Math.floor(Date.now() / 1000);
    for (const k of Object.keys(rate)) { rate[k] = rate[k].filter(t => now - t < 3600); if (!rate[k].length) delete rate[k]; }
    if ((rate[ipk] || []).length >= 10) fail('Bạn gửi quá nhiều lần, vui lòng thử lại sau.', 429);
    const rows = await kvGet(rowsKey, []);
    if (rows.length >= F.max) fail('Đã đủ số lượng đăng ký.', 403);
    const { row, extra } = F.build(b, rows);
    const stt = rows.length ? Math.max(...rows.map(r => r.stt)) + 1 : 1;
    rows.push({ stt, at: dateStr(), ...row });
    (rate[ipk] = rate[ipk] || []).push(now);
    await kvSet(rowsKey, rows);
    await kvSet(name + '-rate', rate);
    return { ok: true, stt, ...(name === 'decal' ? {} : { code: pad(stt, 4) }), ...extra };
  });
  return json(res, result);
}

// ---------- API nội bộ truyền thông (port từ noi-bo/api.php) ----------
const STATUSES = ['Chưa bắt đầu', 'Đang làm', 'Chờ duyệt', 'Bị chặn', 'Hoàn tất'];
const PHASES = ['Trước', 'Trong', 'Sau'];
const FIELDS = ['phase', 'start', 'end', 'task', 'owner', 'output', 'approve', 'note', 'fb', 'short', 'live', 'group', 'status'];
const readSeed = f => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'noi-bo', f), 'utf8')); } catch (e) { return null; } };
const jeq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function cleanSubtasks(list) {
  const out = [];
  if (!Array.isArray(list)) return out;
  for (let s of list) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) s = { text: s };
    const text = cleanMl(s.text ?? '', 300);
    if (!text) continue;
    let status = String(s.status ?? (s.done ? 'Hoàn tất' : 'Chưa bắt đầu'));
    if (!STATUSES.includes(status)) status = 'Chưa bắt đầu';
    out.push({ text, owner: cleanMl(s.owner ?? '', 200), status });
    if (out.length >= 50) break;
  }
  return out;
}
const validDate = v => { const m = typeof v === 'string' && v.match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m) return false; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCFullYear() == m[1] && d.getUTCMonth() == m[2] - 1 && d.getUTCDate() == m[3]; };
function normalize(d) {
  if (!d || typeof d !== 'object') d = {};
  for (const k of ['tasks', 'kpi', 'open', 'log']) d[k] = Array.isArray(d[k]) ? d[k] : [];
  d.tasks = d.tasks.filter(t => t && typeof t === 'object').map(t => {
    if (t.status === 'Chưa cập nhật' || t.status === undefined) t.status = 'Chưa bắt đầu';
    t.statusAt = String(t.statusAt ?? ''); t.subtasks = cleanSubtasks(t.subtasks); return t;
  });
  return d;
}
const logLine = (log, now, code, task, from, to) => log.unshift({ at: now, code, task: Array.from(task).slice(0, 80).join(''), from, to });
async function syncSeed(store) {
  const seed = readSeed('seed.json'); if (!seed) return store;
  let applied = await kvGet('noibo-seed-applied', null);
  if (!applied) applied = readSeed('seed-base.json');
  if (!applied) { await kvSet('noibo-seed-applied', seed); return store; }
  const pick = d => [d.tasks || [], d.kpi || [], d.open || []];
  if (jeq(pick(seed), pick(applied))) return store;
  const now = isoC();
  const baseMap = {}; (applied.tasks || []).forEach(t => { baseMap[String(t.code ?? '')] = t; });
  const idx = {}; store.tasks.forEach((t, i) => { idx[String(t.code ?? '')] = i; });
  for (const st of (seed.tasks || [])) {
    const code = String(st.code ?? ''), inBase = code in baseMap, inStore = code in idx;
    if (!inBase && !inStore) {
      st.statusAt = now; st.subtasks = cleanSubtasks(st.subtasks); store.tasks.push(st);
      logLine(store.log, now, code, String(st.task ?? ''), '(mới)', String(st.status ?? ''));
    } else if (inBase && inStore) {
      const i = idx[code];
      for (const f of FIELDS) {
        if (jeq(st[f] ?? null, baseMap[code][f] ?? null)) continue;
        if (f === 'status' && (store.tasks[i].status ?? '') !== (st.status ?? '')) {
          logLine(store.log, now, code, String(st.task ?? ''), String(store.tasks[i].status ?? ''), String(st.status));
          store.tasks[i].statusAt = now;
        }
        store.tasks[i][f] = st[f] ?? '';
      }
    }
  }
  for (const k of ['kpi', 'open']) if (!jeq(seed[k] || [], applied[k] || []) && jeq(store[k], applied[k] || [])) store[k] = seed[k] || [];
  store.log = store.log.slice(0, 200); store.updatedAt = now;
  await kvSet('noibo-store', store); await kvSet('noibo-seed-applied', seed);
  return store;
}
async function loadData() {
  const raw = await kvGet('noibo-store', null);
  if (!raw) return normalize(readSeed('seed.json'));
  return locked(async () => syncSeed(normalize(await kvGet('noibo-store', null))));
}
async function noiboApi(action, req, res, ses) {
  const post = () => { if (req.method !== 'POST') fail('Yêu cầu không hợp lệ.', 405); };
  if (action === 'state') return json(res, { ok: true, loggedIn: !!ses, csrf: ses ? ses.csrf : null, data: await loadData() });
  if (action === 'setup') { // tạo tài khoản admin lần đầu (chỉ khi chưa có)
    post();
    if (await kvGet('admin', null) || ADMIN_USER) fail('Đã có tài khoản admin.', 403);
    const b = (await readBody(req)) || {};
    const user = clean(b.user ?? '', 60), p1 = String(b.pass ?? ''), p2 = String(b.pass2 ?? '');
    if (!user || p1.length < 10) fail('Tên đăng nhập không được trống và mật khẩu tối thiểu 10 ký tự.');
    if (p1 !== p2) fail('Hai lần nhập mật khẩu chưa khớp.');
    const salt = crypto.randomBytes(16);
    await locked(async () => { if (await kvGet('admin', null)) fail('Đã có tài khoản admin.', 403); await kvSet('admin', { user, salt: salt.toString('hex'), hash: crypto.scryptSync(p1, salt, 32).toString('hex') }); });
    return json(res, { ok: true });
  }
  if (action === 'login') {
    post();
    const hasKv = !!(await kvGet('admin', null));
    if (!hasKv && (!ADMIN_USER || (!ADMIN_PASS && !ADMIN_HASH))) fail('Chưa cấu hình tài khoản admin.', 503);
    const ipKey = sha(clientIp(req)).slice(0, 16), t = Math.floor(Date.now() / 1000);
    const fails = await kvGet('noibo-fails', {});
    for (const k of Object.keys(fails)) if ((fails[k].t || 0) < t - 900) delete fails[k];
    if ((fails[ipKey]?.n || 0) >= 8) fail('Sai quá nhiều lần. Vui lòng thử lại sau 15 phút.', 429);
    const b = (await readBody(req)) || {};
    if (!(await checkAdminKv(String(b.user ?? ''), String(b.pass ?? ''))) && !checkPass(String(b.user ?? ''), String(b.pass ?? ''))) {
      fails[ipKey] = { n: (fails[ipKey]?.n || 0) + 1, t: fails[ipKey]?.t || t };
      await kvSet('noibo-fails', fails);
      await new Promise(r => setTimeout(r, 700));
      fail('Sai tài khoản hoặc mật khẩu.', 401);
    }
    delete fails[ipKey]; await kvSet('noibo-fails', fails);
    const s = startSession(res);
    return json(res, { ok: true, csrf: s.csrf });
  }
  if (action === 'logout') {
    post(); const sid = parseCookies(req).ttnb_sess; if (sid) sessions.delete(sid);
    res.setHeader('Set-Cookie', 'ttnb_sess=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax');
    return json(res, { ok: true });
  }
  if (action === 'import') { // chuyển dữ liệu cũ sang (chỉ admin; chỉ ghi vào nơi đang trống)
    post();
    if (!ses) fail('Cần đăng nhập admin.', 401, { code: 'auth' });
    const b = (await readBody(req)) || {};
    if (b.csrf !== ses.csrf) fail('Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.', 403, { code: 'auth' });
    const done = {};
    await locked(async () => {
      for (const k of ['dky', 'decal', 'gala']) {
        if (!Array.isArray(b[k])) continue;
        const cur = await kvGet(k + '-rows', []);
        if (cur.length) { done[k] = 'bỏ qua (đã có ' + cur.length + ' bản ghi)'; continue; }
        await kvSet(k + '-rows', b[k]); done[k] = b[k].length;
      }
      if (b.store && Array.isArray(b.store.tasks)) {
        if (await kvGet('noibo-store', null)) done.store = 'bỏ qua (đã có dữ liệu)';
        else { await kvSet('noibo-store', normalize(b.store)); done.store = b.store.tasks.length + ' đầu việc'; }
      }
    });
    return json(res, { ok: true, done });
  }
  if (action === 'save') {
    post();
    if (!ses) fail('Cần đăng nhập admin.', 401, { code: 'auth' });
    const b = (await readBody(req)) || {};
    if (b.csrf !== ses.csrf) fail('Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.', 403, { code: 'auth' });
    const inp = b.data;
    if (!inp || !Array.isArray(inp.tasks)) fail('Dữ liệu không hợp lệ.');
    if (inp.tasks.length > 100) fail('Quá nhiều đầu việc.');
    const tasks = [], seen = {};
    for (const t of inp.tasks) {
      if (!t || typeof t !== 'object') continue;
      const code = cleanMl(t.code ?? '', 12), label = code || 'đầu việc chưa có mã', phase = String(t.phase ?? ''), status = String(t.status ?? 'Chưa bắt đầu');
      if (!code) fail('Mỗi đầu việc cần có mã.');
      if (seen[code]) fail(`Mã ${code} bị trùng. Mỗi đầu việc cần một mã riêng.`);
      seen[code] = true;
      if (!cleanMl(t.task ?? '', 600)) fail(`${label}: chưa có nội dung đầu việc.`);
      if (!PHASES.includes(phase)) fail(`${label}: giai đoạn không hợp lệ.`);
      if (!STATUSES.includes(status)) fail(`${label}: trạng thái không hợp lệ.`);
      if (!validDate(t.start) || !validDate(t.end)) fail(`${label}: ngày không hợp lệ.`);
      if (t.start > t.end) fail(`${label}: ngày bắt đầu đang sau hạn.`);
      const n = v => Math.max(0, Math.min(999, parseInt(v, 10) || 0));
      tasks.push({ code, phase, start: String(t.start), end: String(t.end), task: cleanMl(t.task ?? '', 600), owner: cleanMl(t.owner ?? '', 200), output: cleanMl(t.output ?? '', 300), approve: cleanMl(t.approve ?? '', 200), note: cleanMl(t.note ?? '', 1000), fb: n(t.fb), short: n(t.short), live: n(t.live), group: cleanMl(t.group ?? '', 120), status, statusAt: '', subtasks: cleanSubtasks(t.subtasks) });
    }
    const kpi = [];
    for (const r of (Array.isArray(inp.kpi) ? inp.kpi : [])) {
      if (!Array.isArray(r)) continue;
      const row = [cleanMl(r[0] ?? '', 200), cleanMl(r[1] ?? '', 120), cleanMl(r[2] ?? '', 120), cleanMl(r[3] ?? '', 400)];
      if (row.join('') === '') continue; kpi.push(row); if (kpi.length >= 60) break;
    }
    const open = [];
    for (const o of (Array.isArray(inp.open) ? inp.open : [])) { const s = cleanMl(o, 400); if (s) open.push(s); if (open.length >= 60) break; }
    const result = await locked(async () => {
      const hasStore = !!(await kvGet('noibo-store', null));
      let prev = normalize(hasStore ? await kvGet('noibo-store', null) : readSeed('seed.json'));
      if (hasStore) prev = await syncSeed(prev);
      if (String(b.base ?? '') !== String(prev.updatedAt ?? '')) fail('Dữ liệu đã được thay đổi ở nơi khác.', 409, { code: 'conflict', data: prev });
      const prevMap = {}; prev.tasks.forEach(p => { prevMap[String(p.code)] = p; });
      const now = isoC(), log = prev.log, newCodes = {};
      for (const t of tasks) {
        newCodes[t.code] = true;
        const old = prevMap[t.code];
        if (!old) { t.statusAt = now; logLine(log, now, t.code, t.task, '(mới)', t.status); continue; }
        if (old.status !== t.status) { t.statusAt = now; logLine(log, now, t.code, t.task, old.status, t.status); } else t.statusAt = old.statusAt || '';
        const oldSub = {}; old.subtasks.forEach(s => { oldSub[s.text] = s.status; });
        for (const s of t.subtasks) if (oldSub[s.text] !== undefined && oldSub[s.text] !== s.status) logLine(log, now, t.code, 'Đầu mục: ' + s.text, oldSub[s.text], s.status);
      }
      for (const p of prev.tasks) if (!newCodes[String(p.code)]) logLine(log, now, String(p.code), String(p.task), String(p.status), '(đã xóa)');
      const store = { tasks, kpi, open, log: log.slice(0, 200), updatedAt: now };
      await kvSet('noibo-store', store);
      if (!hasStore) { const seed = readSeed('seed.json'); if (seed) await kvSet('noibo-seed-applied', seed); }
      return store;
    });
    return json(res, { ok: true, data: result });
  }
  fail('Yêu cầu không hợp lệ.', 404);
}

// ---------- phục vụ trang tĩnh ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
const GZIP = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.webmanifest', '.txt', '.xml']);
const BLOCK = /^(server\.js|package(-lock)?\.json|node_modules|\.git|\.github|\.data|\.cache|.*\.php|.*\.md|Dockerfile|\.gitignore)$/i;
function sendFile(req, res, f, opts = {}) {
  const st = fs.statSync(f), ext = path.extname(f).toLowerCase();
  const h = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes' };
  const hashed = /-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/.test(f);
  h['Cache-Control'] = ext === '.html' || path.basename(f) === 'sw.js' ? 'no-cache' : (hashed ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
  if (/-8k2x\.html$/.test(f)) h['X-Robots-Tag'] = 'noindex, nofollow';
  const range = req.headers.range && req.headers.range.match(/^bytes=(\d*)-(\d*)$/);
  if (range && st.size > 0) {
    let s0 = range[1] === '' ? Math.max(0, st.size - parseInt(range[2], 10)) : parseInt(range[1], 10);
    let e0 = range[1] === '' || range[2] === '' ? st.size - 1 : Math.min(parseInt(range[2], 10), st.size - 1);
    if (s0 > e0 || s0 >= st.size) { res.writeHead(416, { 'Content-Range': 'bytes */' + st.size }); return res.end(); }
    res.writeHead(206, { ...h, 'Content-Range': `bytes ${s0}-${e0}/${st.size}`, 'Content-Length': e0 - s0 + 1 });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(f, { start: s0, end: e0 }).pipe(res);
  }
  if (GZIP.has(ext) && st.size > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    res.writeHead(200, { ...h, 'Content-Encoding': 'gzip', 'Vary': 'Accept-Encoding' });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(f).pipe(require('zlib').createGzip()).pipe(res);
  }
  res.writeHead(200, { ...h, 'Content-Length': st.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(f).pipe(res);
}
// phục vụ một thư mục gốc; spa = trả index.html cho đường dẫn không có đuôi file
function serveDir(req, res, root, pathname, opts = {}) {
  let rel; try { rel = decodeURIComponent(pathname); } catch (e) { res.writeHead(400); return res.end('Bad request'); }
  rel = path.normalize(rel).replace(/^([/\\])+/, '');
  if (opts.block !== false && rel.split(/[/\\]/).some(p => BLOCK.test(p) || (p.startsWith('.') && p !== '.well-known'))) { res.writeHead(404); return res.end('Not found'); }
  let f = path.join(root, rel);
  if (f !== root && !f.startsWith(root + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
  try { if (fs.statSync(f).isDirectory()) { if (!pathname.endsWith('/') && opts.redirectDir) { res.writeHead(301, { Location: opts.redirectDir + pathname + '/' }); return res.end(); } f = path.join(f, 'index.html'); } } catch (e) {}
  if (!fs.existsSync(f)) {
    if (fs.existsSync(f + '.html')) f += '.html';
    else if (opts.spa && !path.extname(rel) && fs.existsSync(path.join(root, 'index.html'))) f = path.join(root, 'index.html');
    else { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Không tìm thấy trang.'); }
  }
  return sendFile(req, res, f, opts);
}
const serveStatic = (req, res, pathname) => serveDir(req, res, ROOT, pathname);

// ---------- đồng bộ nguồn dalatevent.com từ GitHub (công khai) ----------
const CACHE = process.env.CACHE_DIR || path.join(ROOT, '.cache');
const SOURCES = {
  pos: { repo: 'phamkhanhvu/sense-cafe-pos', branch: 'main' }, // POS quán: push vào repo này là sensegroup.vn/pos tự cập nhật
  dalatevent: { repo: 'phamkhanhvu/zalomini-dalatevent', branch: 'site' },
  game: { repo: 'phamkhanhvu/Game-Festival-Hoa-Dalat', branch: 'main' },
  senvio: { repo: 'phamkhanhvu/bao-tang-hoa-da-lat', branch: 'main' },
  sensegroup: { repo: 'phamkhanhvu/hiephoi-hoa-festival', branch: 'sensegroup-site' },
  tpdl: { repo: 'phamkhanhvu/hiephoi-hoa-festival', branch: 'thanhphodalat-site' }, // thanhphodalat.com (blogs.js)
  dalatmap: { repo: 'phamkhanhvu/hiephoi-hoa-festival', branch: 'dalatmap-site' }, // dalatmap.com (blogs.js)
  nongsan: { repo: 'phamkhanhvu/hiephoi-hoa-festival', branch: 'nongsan-site' } // nongsanxuantruongdalat.com: nội dung + giọng đọc, push là lên, không cần deploy
};
const srcDir = n => path.join(CACHE, n, 'current');
const srcReady = n => fs.existsSync(path.join(srcDir(n), 'index.html'));
async function syncSource(name) {
  const S = SOURCES[name];
  try {
    const meta = await fetch(`https://github.com/${S.repo}.git/info/refs?service=git-upload-pack`, { headers: { 'User-Agent': 'git/2.40', Accept: '*/*' } });
    if (!meta.ok) throw new Error('GitHub ' + meta.status);
    const mm = (await meta.text()).match(new RegExp('([0-9a-f]{40}) refs/heads/' + S.branch.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&') + '\\b'));
    if (!mm) throw new Error('không thấy nhánh ' + S.branch);
    const sha = mm[1];
    const shaFile = path.join(CACHE, name, 'sha');
    let cur = ''; try { cur = fs.readFileSync(shaFile, 'utf8'); } catch (e) {}
    if (cur === sha && srcReady(name)) return;
    const tmp = path.join(CACHE, name, 'tmp-' + sha.slice(0, 7));
    fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
    const r = await fetch(`https://codeload.github.com/${S.repo}/tar.gz/${sha}`, { headers: { 'User-Agent': 'festival-host' } });
    if (!r.ok) throw new Error('codeload ' + r.status);
    await require('tar').extract({ input: r.body, cwd: tmp, strip: 1 });
    const cdir = srcDir(name), old = cdir + '-old';
    fs.rmSync(old, { recursive: true, force: true });
    if (fs.existsSync(cdir)) fs.renameSync(cdir, old);
    fs.renameSync(tmp, cdir);
    fs.writeFileSync(shaFile, sha);
    fs.rmSync(old, { recursive: true, force: true });
    console.log('Đã đồng bộ', name, sha.slice(0, 7));
  } catch (e) { console.error('Đồng bộ', name, 'lỗi:', e.message); }
}
function startSync() {
  const run = () => Object.keys(SOURCES).reduce((p, n) => p.then(() => syncSource(n)), Promise.resolve());
  run(); setInterval(run, 10 * 60 * 1000);
}
const isDalatEventHost = h => /(^|\.)dalatevent\.com$/.test(h) || /^de\./.test(h) || /dalatevent/.test(h);
// ---------- game DalatEvent: tên miền con riêng kiot.dalatevent.com (nguồn `game` ở gốc tên miền) ----------
const KIOT_HOST = 'kiot.dalatevent.com';
const pageLoading = res => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end('<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=20><meta name=viewport content="width=device-width"><title>Đang tải</title><body style="font-family:sans-serif;text-align:center;padding:4rem">Đang tải dữ liệu, trang sẽ tự làm mới sau ít giây…'); };
// Trang cầu nối ở địa chỉ cũ (dalatevent.com/game/chuyen.html). Tiến trình chơi lưu trên máy (localStorage) đi theo từng địa chỉ web,
// nên game ở địa chỉ mới mở trang này trong một khung ẩn để xin bản lưu cũ. Chỉ trả lời đúng địa chỉ mới, chỉ đọc, không ghi gì.
const KIOT_BRIDGE = `<!doctype html><meta charset=utf-8><meta name=robots content=noindex><title>DalatEvent</title><script>
(function(){ var O = 'https://${KIOT_HOST}';
  addEventListener('message', function(e){ if (e.origin !== O || e.data !== 'dl-save?') return;
    var o = { dlSave: 1 };
    try { ['quayhang-dalat-v3', 'quayhang-dalat-v2', 'dl_sidemin'].forEach(function(k){ var v = localStorage.getItem(k); if (v != null) o[k] = v; }); } catch (err) { o.err = 1; }
    e.source.postMessage(o, O); });
  try { if (parent !== window) parent.postMessage('dl-ready', O); } catch (err) {}
})();
</script>`;

const sense = require('./sense');
const blogs = require('./blogs');
const isSenvioHost = h => /(^|\.)langhoadalat\.com$/.test(h) || /^bt\./.test(h);

function json(res, o, code = 200) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(JSON.stringify(o)); }


// ---------- bộ đếm truy cập ----------
const BOT_RE = /bot|crawl|spider|slurp|facebookexternalhit|preview|monitor|uptime|curl|wget|python|node-fetch|headless/i;
let vStats = null, vDirty = false;
async function vLoad() { if (!vStats) vStats = await kvGet('visits', { total: 0, days: {} }); return vStats; }
function vDay() { return dateStr().slice(0, 10); }
async function trackVisit(req, pathname) {
  const ua = req.headers['user-agent'] || '';
  if (!ua || BOT_RE.test(ua)) return;
  const st = await vLoad(), day = vDay();
  const d = st.days[day] || (st.days[day] = { views: 0, uv: 0, pages: {}, seen: [] });
  const vid = sha(clientIp(req) + '|' + ua + '|' + day).slice(0, 12);
  d.views++; st.total++;
  if (!d.seen.includes(vid) && d.seen.length < 20000) { d.seen.push(vid); d.uv++; }
  const key = pathname === '/' ? '/' : pathname;
  d.pages[key] = (d.pages[key] || 0) + 1;
  vDirty = true;
}
setInterval(() => { if (!vDirty || !vStats) return; vDirty = false; const copy = JSON.parse(JSON.stringify(vStats)); const keep = Object.keys(copy.days).sort(); for (const k of keep.slice(0, -7)) delete copy.days[k].seen; locked(() => kvSet('visits', copy)).catch(e => { vDirty = true; console.error('visits', e.message); }); }, 30000);
async function visitApi(action, req, res, ses) {
  const st = await vLoad(), day = vDay(), d = st.days[day] || { views: 0, uv: 0 };
  if (action === 'count') return json(res, { ok: true, total: st.total, today: d.views, todayUnique: d.uv });
  if (!(ses && ses.admin)) fail('Cần đăng nhập ở trang truyền thông nội bộ trước.', 401);
  const days = Object.keys(st.days).sort().slice(-60).map(k => ({ day: k, views: st.days[k].views, uv: st.days[k].uv }));
  const top = {};
  for (const k of Object.keys(st.days).sort().slice(-30)) for (const [p, n] of Object.entries(st.days[k].pages || {})) top[p] = (top[p] || 0) + n;
  const pages = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([page, views]) => ({ page, views }));
  return json(res, { ok: true, total: st.total, today: d.views, todayUnique: d.uv, days, pages });
}


// ---------- trang quản trị langhoadalat.com: ghi chú biên tập (không hiển thị công khai) ----------
const LHDL_SEED = [{"id": 1, "page": "cong-nghe.html", "text": "Thời điểm ‘cuối thập niên 80 – đầu 90’ cần đối chiếu nguồn.", "done": false}, {"id": 2, "page": "cong-nghe.html", "text": "Thông tin về màng plastic nhập từ Israel và các mô hình công nghệ cần xác nhận.", "done": false}, {"id": 3, "page": "cong-nghe.html", "text": "Danh sách hiện vật cần chụp thật, hiện tại chỉ là mô tả.", "done": false}, {"id": 4, "page": "da-thien.html", "text": "Ảnh hiện vật chưa có, cần chụp thật.", "done": false}, {"id": 5, "page": "festival.html", "text": "Kỳ VII (2017) trong sheet trùng nội dung với kỳ VI (2015): cần xác minh lại toàn bộ nội dung.", "done": false}, {"id": 6, "page": "festival.html", "text": "Mọi số liệu về lượt khách và thời gian cần đối chiếu văn bản chính thức.", "done": false}, {"id": 7, "page": "festival.html", "text": "Kỳ XI (2026) đang là dự kiến, cần ghi rõ là ‘dự kiến’ hoặc ‘đang cập nhật’.", "done": false}, {"id": 8, "page": "festival.html", "text": "Tên kỳ Festival giữ nguyên như chính thức, không rút gọn.", "done": false}, {"id": 9, "page": "ha-dong.html", "text": "Ảnh hiện vật chưa có, cần chụp thật.", "done": false}, {"id": 10, "page": "index.html", "text": "Bổ sung giờ mở cửa và số điện thoại (mục Ghé thăm).", "done": false}, {"id": 11, "page": "kho-ky-uc.html", "text": "Mọi hiện vật chưa có ảnh, cần chụp thật.", "done": false}, {"id": 12, "page": "kho-ky-uc.html", "text": "Các hiện vật cần ghi rõ niên đại dự kiến, chất liệu và tình trạng bản gốc hay phục chế.", "done": false}, {"id": 13, "page": "kho-ky-uc.html", "text": "Đoạn thuyết minh ‘QR giọng đọc’ trong đề cương chưa có tệp âm thanh.", "done": false}, {"id": 14, "page": "kho-ky-uc.html", "text": "Ảnh hiện vật chưa có, cần chụp thật.", "done": false}, {"id": 15, "page": "kho-ky-uc.html", "text": "Bổ sung thông tin liên hệ và cách gửi hiện vật (mục Gửi ký ức).", "done": false}, {"id": 16, "page": "thai-phien.html", "text": "Ảnh hiện vật chưa có, cần chụp thật.", "done": false}, {"id": 17, "page": "van-thanh.html", "text": "Ảnh hiện vật chưa có, cần chụp thật.", "done": false}, {"id": 18, "page": "xuan-tho.html", "text": "Ảnh hiện vật chưa có, cần chụp thật.", "done": false}, {"id": 19, "page": "hat-giong.html", "text": "Câu trích “Hoa là người trồng hoa…” lấy từ tinh thần đề cương: cần ghi nguồn trước khi dùng dưới dạng trích dẫn.", "done": false}, {"id": 20, "page": "tu-02-03", "text": "Chú thích ảnh tư liệu tủ 02 và tủ 03 đang là bản đặt tạm, cần đối chiếu poster gốc.", "done": false}, {"id": 21, "page": "tu-04-06", "text": "Nội dung poster tủ 04, 05, 06 chưa có (file gốc quá nặng), cần bản nhẹ hơn.", "done": false}, {"id": 22, "page": "index.html", "text": "Ghim bản đồ đang theo địa chỉ chung, cần vị trí chính xác.", "done": false}];
async function lhdlNotes() { const n = await kvGet('lhdl-notes', null); return Array.isArray(n) ? n : LHDL_SEED; }
async function lhdlAdmin(req, res, u) {
  if (u.pathname === '/quan-tri' || u.pathname === '/quan-tri/') {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
    return res.end(LHDL_ADMIN_HTML);
  }
  if (u.pathname !== '/quan-tri/api') { res.writeHead(404); return res.end('Không tìm thấy trang.'); }
  const action = u.searchParams.get('action') || 'state', ses = getSession(req);
  if (action === 'login' || action === 'logout') return await noiboApi(action, req, res, ses);
  if (action === 'state') return json(res, { ok: true, loggedIn: !!ses, csrf: ses ? ses.csrf : null, notes: ses ? await lhdlNotes() : [] });
  if (!ses) fail('Cần đăng nhập.', 401, { code: 'auth' });
  if (action === 'save') {
    if (req.method !== 'POST') fail('Yêu cầu không hợp lệ.', 405);
    if (req.headers['x-csrf'] !== ses.csrf) fail('Phiên đã hết hạn, vui lòng tải lại trang.', 403);
    const b = await readBody(req);
    if (!b || !Array.isArray(b.notes) || b.notes.length > 500) fail('Dữ liệu không hợp lệ.');
    const notes = b.notes.map((n, i) => ({ id: Number(n.id) || i + 1, page: String(n.page ?? '').slice(0, 80), text: String(n.text ?? '').slice(0, 2000), done: !!n.done })).filter(n => n.text.trim());
    await locked(() => kvSet('lhdl-notes', notes));
    return json(res, { ok: true, notes });
  }
  fail('Yêu cầu không hợp lệ.', 400);
}
const LHDL_ADMIN_HTML = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Quản trị · Văn hóa các làng hoa</title>
<style>
:root{--night:#0f2f2b;--ink:#18221f;--muted:#55625d;--line:rgba(24,34,31,.14);--lamp:#f6c63b}
*{box-sizing:border-box}body{margin:0;font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:linear-gradient(180deg,#f3f6ef,#e9eee5);min-height:100vh}
header{background:linear-gradient(165deg,#154740,#0f2f2b 60%,#0a2320);color:#eaf1e7;padding:18px 20px}header .in{max-width:960px;margin:auto;display:flex;justify-content:space-between;align-items:center;gap:12px}
header b{font:500 19px/1.2 Georgia,serif}header small{display:block;color:#a6b9b0;font-size:12.5px}
main{max-width:960px;margin:24px auto;padding:0 20px}
.card{background:linear-gradient(180deg,#fff,#f6f8f3);border:1px solid var(--line);border-radius:12px;padding:20px;box-shadow:0 12px 30px -20px rgba(15,47,43,.4)}
h1{font:500 26px/1.2 Georgia,serif;margin:0 0 4px}p.sub{color:var(--muted);margin:0 0 18px;font-size:14.5px}
label{display:block;font-size:13px;font-weight:600;color:var(--muted);margin:12px 0 4px}input,textarea,select{width:100%;font:inherit;padding:10px 12px;border:1px solid rgba(24,34,31,.25);border-radius:8px;background:#fff}
button{font:600 14.5px system-ui,sans-serif;padding:10px 16px;border-radius:8px;cursor:pointer;border:1px solid #c8940f;color:#2a1f02;background:linear-gradient(180deg,#ffd969,#f6c63b 55%,#e5ad1c);box-shadow:0 1px 0 rgba(255,255,255,.4) inset,0 2px 6px rgba(0,0,0,.15)}
button.g{border-color:rgba(24,34,31,.25);color:var(--ink);background:linear-gradient(180deg,#fff,#edf1e9)}button.d{border-color:#8f2019;color:#fff;background:linear-gradient(180deg,#e0563f,#c8372d 55%,#a92a22)}
header button{border-color:rgba(234,241,231,.3);color:#eaf1e7;background:linear-gradient(180deg,rgba(255,255,255,.14),rgba(255,255,255,.04))}
.bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:14px}.bar select{width:auto}
.n{display:grid;grid-template-columns:auto 1fr auto;gap:10px 12px;align-items:start;padding:14px 0;border-top:1px solid var(--line)}.n:first-child{border-top:0}
.n input[type=checkbox]{width:20px;height:20px;margin-top:4px}.n .pg{font-size:12px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:#b4482f}
.n.done .t{text-decoration:line-through;color:var(--muted)}.n .t{white-space:pre-wrap}
.msg{font-size:14px;color:var(--muted)}.err{color:#b02e25}
</style></head><body>
<header><div class="in"><div><b>Quản trị nội dung</b><small>Không gian trưng bày, giới thiệu, trải nghiệm văn hóa các làng hoa</small></div><button id="out" hidden>Đăng xuất</button></div></header>
<main>
<section id="login" class="card" hidden><h1>Đăng nhập</h1><p class="sub">Dùng tài khoản quản trị nội bộ.</p>
<form id="lf"><label for="u">Tên đăng nhập</label><input id="u" autocomplete="username" required><label for="p">Mật khẩu</label><input id="p" type="password" autocomplete="current-password" required><p><button>Đăng nhập</button> <span id="lm" class="msg err"></span></p></form></section>
<section id="app" hidden>
<h1>Ghi chú biên tập</h1><p class="sub">Những điểm cần kiểm chứng hoặc bổ sung trước khi đưa lên trang công khai. Chỉ đội ngũ biên tập xem được trang này.</p>
<div class="card"><div class="bar"><select id="flt"><option value="open">Chưa xong</option><option value="all">Tất cả</option><option value="done">Đã xong</option></select><span id="cnt" class="msg"></span></div><div id="list"></div></div>
<div class="card" style="margin-top:16px"><h2 style="font:500 19px Georgia,serif;margin:0">Thêm ghi chú</h2>
<label for="np">Trang / mục</label><input id="np" placeholder="ví dụ: festival.html"><label for="nt">Nội dung</label><textarea id="nt" rows="3"></textarea>
<p class="bar" style="margin-top:12px"><button id="add">Thêm</button><span id="sm" class="msg"></span></p></div>
</section></main>
<script>
var csrf=null,notes=[],$=function(i){return document.getElementById(i)};
function api(a,body){return fetch('/quan-tri/api?action='+a,{method:body?'POST':'GET',headers:Object.assign({'Content-Type':'application/json'},csrf?{'x-csrf':csrf}:{}),body:body?JSON.stringify(body):undefined,credentials:'same-origin'}).then(function(r){return r.json()})}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function render(){var f=$('flt').value,L=notes.filter(function(n){return f==='all'||(f==='done'?n.done:!n.done)});
$('cnt').textContent=notes.filter(function(n){return !n.done}).length+' chưa xong / '+notes.length+' ghi chú';
$('list').innerHTML=L.length?L.map(function(n){return '<div class="n'+(n.done?' done':'')+'"><input type="checkbox" data-id="'+n.id+'" '+(n.done?'checked':'')+' aria-label="Đánh dấu đã xong"><div><div class="pg">'+esc(n.page||'Chung')+'</div><div class="t">'+esc(n.text)+'</div></div><button class="g" data-del="'+n.id+'">Xóa</button></div>'}).join(''):'<p class="msg">Không có ghi chú.</p>'}
function save(){$('sm').textContent='Đang lưu…';return api('save',{notes:notes}).then(function(r){if(!r.ok){$('sm').textContent=r.error||'Lỗi';$('sm').className='msg err';return}notes=r.notes;render();$('sm').textContent='Đã lưu';$('sm').className='msg'})}
function show(r){csrf=r.csrf;if(r.loggedIn){notes=r.notes||[];$('login').hidden=true;$('app').hidden=false;$('out').hidden=false;render()}else{$('login').hidden=false;$('app').hidden=true;$('out').hidden=true}}
api('state').then(show);
$('lf').onsubmit=function(e){e.preventDefault();$('lm').textContent='';api('login',{user:$('u').value,pass:$('p').value}).then(function(r){if(!r.ok){$('lm').textContent=r.error||'Không đăng nhập được';return}api('state').then(show)})};
$('out').onclick=function(){api('logout',{}).then(function(){csrf=null;show({loggedIn:false})})};
$('flt').onchange=render;
$('list').onclick=function(e){var c=e.target.getAttribute('data-id'),d=e.target.getAttribute('data-del');
if(c){notes.forEach(function(n){if(String(n.id)===c)n.done=e.target.checked});save()}
if(d&&confirm('Xóa ghi chú này?')){notes=notes.filter(function(n){return String(n.id)!==d});save()}};
$('add').onclick=function(){var t=$('nt').value.trim();if(!t)return;var id=notes.reduce(function(m,n){return Math.max(m,n.id)},0)+1;notes.push({id:id,page:$('np').value.trim(),text:t,done:false});$('nt').value='';save()};
</script></body></html>`;


// ---------- webhook GitHub: đồng bộ ngay khi có push (thay vì chờ 10 phút) ----------
const hookLast = {};
async function githubHook(req, res) {
  if (req.method !== 'POST') { res.writeHead(405); return res.end(); }
  const ev = req.headers['x-github-event'] || '';
  if (ev === 'ping') return json(res, { ok: true, pong: true });
  if (ev !== 'push') return json(res, { ok: true, ignored: ev });
  const b = await readBody(req);
  const repo = b && b.repository && b.repository.full_name, ref = b && b.ref;
  const names = Object.keys(SOURCES).filter(n => SOURCES[n].repo === repo && ref === 'refs/heads/' + SOURCES[n].branch);
  const now = Date.now(), run = [];
  for (const n of names) { if (now - (hookLast[n] || 0) < 10000) continue; hookLast[n] = now; run.push(n); }
  run.reduce((p, n) => p.then(() => syncSource(n)), Promise.resolve()).catch(() => {});
  return json(res, { ok: true, sync: run }, 202);
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    const host = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].split(':')[0].toLowerCase();
    // xem trước sensegroup.vn trên địa chỉ mặc định của Vibe: mở /?__sg=1 một lần (đặt cookie), ?__sg=0 để tắt
    if (/\.tinhgon\.xyz$/.test(host) && u.searchParams.has('__sg')) { const on = u.searchParams.get('__sg') === '1'; res.writeHead(302, { 'Set-Cookie': `sgpv=${on ? 1 : 0}; Path=/; Secure; SameSite=Lax${on ? '' : '; Max-Age=0'}`, Location: '/' }); return res.end(); }
    // xem trước blog trên địa chỉ mặc định: /?__blog=tpdl hoặc /?__blog=dalatmap (đặt cookie), ?__blog=0 để tắt
    if (/\.tinhgon\.xyz$/.test(host) && u.searchParams.has('__blog')) { const b = u.searchParams.get('__blog'); const on = !!blogs.SITES[b]; res.writeHead(302, { 'Set-Cookie': `bpv=${on ? b : 0}; Path=/; Secure; SameSite=Lax${on ? '' : '; Max-Age=0'}`, Location: '/' }); return res.end(); }
    if (u.pathname === '/dat-lai-mat-khau' && (req.method === 'GET' || req.method === 'POST')) return await adminReset(req, res, u);
    const blogKey = u.pathname === '/hooks/github' ? null : blogs.siteFor(host, req.headers.cookie);
    if (blogKey) return await blogs.handle(blogKey, req, res, u, { srcDir, srcReady, sendFile, kvGet, kvSet, clientIp, adminCheck: async (a, b) => (await checkAdminKv(a, b)) || checkPass(a, b) });
    if (sense.isSenseHost(host) || (/\.tinhgon\.xyz$/.test(host) && /(?:^|;\s*)sgpv=1/.test(req.headers.cookie || ''))) return await sense.handle(req, res, u, { srcDir, srcReady, sendFile, githubHook, kvGet, kvSet, clientIp, adminCheck: async (a, b) => (await checkAdminKv(a, b)) || checkPass(a, b) });
    const de = isDalatEventHost(host);
    let pn = u.pathname;
    if (de && (u.pathname === '/festivalhoadalat2026' || u.pathname.startsWith('/festivalhoadalat2026/'))) { res.writeHead(301, { Location: 'https://dfa.com.vn/festival-hoa-da-lat' }); return res.end(); }
    const m = pn.match(/^\/(dky|decal|gala|noi-bo)\/api\.php$/);
    if (m) {
      const ses = getSession(req), action = u.searchParams.get('action') || (m[1] === 'noi-bo' ? 'state' : 'register');
      if (m[1] === 'noi-bo') return await noiboApi(action, req, res, ses);
      return await formApi(m[1], action, req, res, ses);
    }
    if (isSenvioHost(host) && (pn === '/quan-tri' || pn.startsWith('/quan-tri/'))) return await lhdlAdmin(req, res, u);
    if (pn === '/hooks/github') return await githubHook(req, res);
    if (pn === '/api/visits') return await visitApi(u.searchParams.get('action') || 'count', req, res, getSession(req));
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    if (host === KIOT_HOST) { // game ở gốc tên miền con; /game/... (đường dẫn cũ gõ theo thói quen) thì bỏ tiền tố
      if (u.pathname === '/game' || u.pathname.startsWith('/game/')) { res.writeHead(302, { Location: (u.pathname.slice('/game'.length) || '/') + u.search }); return res.end(); }
      return srcReady('game') ? serveDir(req, res, srcDir('game'), u.pathname, { block: false }) : pageLoading(res);
    }
    if (/(^|\.)nongsanxuantruongdalat\.com$/.test(host)) return serveDir(req, res, srcReady('nongsan') ? srcDir('nongsan') : path.join(__dirname, 'nongsan'), u.pathname, { block: false }); // nhánh nongsan-site; thư mục nongsan/ trong main là bản dự phòng
    if (/(^|\.)senvio\.vn$/.test(host)) return serveDir(req, res, path.join(__dirname, 'senvio'), u.pathname, { block: false });
    if (isSenvioHost(host)) {
      if (!srcReady('senvio')) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end('<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=20><meta name=viewport content="width=device-width"><title>Đang tải</title><body style="font-family:sans-serif;text-align:center;padding:4rem">Đang tải dữ liệu, trang sẽ tự làm mới sau ít giây…'); }
      return serveDir(req, res, srcDir('senvio'), u.pathname, { block: false });
    }
    if (!de) { if (req.method === 'GET' && (u.pathname === '/' || (u.pathname.endsWith('.html') && !u.pathname.includes('8k2x')))) trackVisit(req, u.pathname).catch(() => {}); return serveStatic(req, res, u.pathname); }
    if (u.pathname === '/game/chuyen.html') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': `frame-ancestors https://${KIOT_HOST}`, 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff' }); return res.end(req.method === 'HEAD' ? undefined : KIOT_BRIDGE); }
    if (u.pathname === '/game' || u.pathname.startsWith('/game/')) {
      // game đã dời sang kiot.dalatevent.com: địa chỉ cũ chuyển hướng, giữ đường dẫn và ?map=...; các host xem thử (de.*, tinhgon) vẫn mở /game tại chỗ
      if (/^(www\.)?dalatevent\.com$/.test(host)) { res.writeHead(302, { Location: 'https://' + KIOT_HOST + (u.pathname.slice('/game'.length) || '/') + u.search, 'Cache-Control': 'no-store' }); return res.end(); }
      if (!srcReady('game')) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end('<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=20><meta name=viewport content="width=device-width"><title>Đang tải</title><body style="font-family:sans-serif;text-align:center;padding:4rem">Đang tải dữ liệu, trang sẽ tự làm mới sau ít giây…'); }
      return serveDir(req, res, srcDir('game'), u.pathname.slice('/game'.length) || '/', { redirectDir: '/game', block: false });
    }
    if (!srcReady('dalatevent')) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end('<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=20><meta name=viewport content="width=device-width"><title>Đang tải</title><body style="font-family:sans-serif;text-align:center;padding:4rem">Đang tải dữ liệu, trang sẽ tự làm mới sau ít giây…'); }
    return serveDir(req, res, srcDir('dalatevent'), u.pathname, { spa: true, block: false });
  } catch (e) {
    if (res.headersSent) return res.end();
    if (e instanceof HttpErr) return json(res, { ok: false, error: e.message, ...e.extra }, e.code);
    console.error(e);
    json(res, { ok: false, error: 'Lỗi máy chủ, vui lòng thử lại.' }, 500);
  }
});

initStore().then(() => sense.posInit(pool)).then(() => blogs.init(pool)).then(() => server.listen(PORT, '0.0.0.0', () => { console.log('Lắng nghe cổng', PORT); startSync(); })).catch(e => { console.error(e); process.exit(1); });
