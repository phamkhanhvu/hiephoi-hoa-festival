// sensegroup.vn trên Vibe Host: web tĩnh xuất từ WordPress + POS quán (thay pos/api.php, pos/sepay.php)
// + chuyển tiếp tạm phần chưa chuyển (/photo) về host cũ.
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const photo = require('./photo');
const sgblog = require('./sgblog');

const OLD_IP = '103.138.88.43'; // host Mắt Bão cũ (gói mở tạm, hết hẳn khoảng 26/12/2026)
const IMPORT_HASH = 'da2033eadeefccf6a174628234437b948c08d6726bb233be9d0599105f26eacd'; // thay khi tạo token

const isSenseHost = h => /(^|\.)sensegroup\.vn$/.test(h) || /^sg\./.test(h);

// ---------- POS: lưu PostgreSQL (bảng pos_docs giống MySQL cũ) ----------
let pg = null, mem = null;
async function posInit(pool) {
  await photo.init(pool);
  sgblog.init(pool);
  if (pool) {
    pg = pool;
    await pg.query('CREATE TABLE IF NOT EXISTS pos_docs (col varchar(40) NOT NULL, id varchar(80) NOT NULL, data text NOT NULL, PRIMARY KEY (col, id))');
    await pg.query('CREATE TABLE IF NOT EXISTS pos_vers (col varchar(40) PRIMARY KEY, v bigint NOT NULL DEFAULT 0)');
  } else {
    mem = { docs: new Map(), vers: new Map() }; // chạy thử cục bộ khi không có DATABASE_URL
  }
  sepaySummary('khởi động').catch(e => console.error('sepay', e.message));
}
const k2 = (c, i) => c + '\u0000' + i;
async function dbAll(col) {
  if (pg) return (await pg.query('SELECT id, data FROM pos_docs WHERE col = $1', [col])).rows;
  return [...mem.docs.entries()].filter(([k]) => k.startsWith(col + '\u0000')).map(([k, v]) => ({ id: k.slice(col.length + 1), data: v }));
}
async function dbGet(col, id) {
  if (pg) { const r = await pg.query('SELECT data FROM pos_docs WHERE col = $1 AND id = $2', [col, id]); return r.rows.length ? r.rows[0].data : null; }
  return mem.docs.has(k2(col, id)) ? mem.docs.get(k2(col, id)) : null;
}
async function dbSet(col, id, data) {
  if (pg) return pg.query('INSERT INTO pos_docs (col, id, data) VALUES ($1, $2, $3) ON CONFLICT (col, id) DO UPDATE SET data = EXCLUDED.data', [col, id, data]);
  mem.docs.set(k2(col, id), data);
}
async function dbInsertIgnore(col, id, data) {
  if (pg) return (await pg.query('INSERT INTO pos_docs (col, id, data) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [col, id, data])).rowCount > 0;
  if (mem.docs.has(k2(col, id))) return false; mem.docs.set(k2(col, id), data); return true;
}
async function dbDel(col, id) {
  if (pg) return pg.query('DELETE FROM pos_docs WHERE col = $1 AND id = $2', [col, id]);
  mem.docs.delete(k2(col, id));
}
async function bump(col) {
  if (pg) return pg.query('INSERT INTO pos_vers (col, v) VALUES ($1, 1) ON CONFLICT (col) DO UPDATE SET v = pos_vers.v + 1', [col]);
  mem.vers.set(col, (mem.vers.get(col) || 0) + 1);
}
async function vers() {
  if (pg) { const o = {}; for (const r of (await pg.query('SELECT col, v FROM pos_vers')).rows) o[r.col] = Number(r.v); return o; }
  return Object.fromEntries(mem.vers);
}

const isNum = x => typeof x === 'number' || (typeof x === 'string' && x.trim() !== '' && !isNaN(Number(x)));
function rowmatch(d, w) {
  for (const c of w) {
    if (!Array.isArray(c)) return false;
    const [f, o, v] = c;
    const x = Object.prototype.hasOwnProperty.call(d, f) ? d[f] : null;
    switch (o) {
      case '==': if (v === null) { if (x !== null) return false; } else if (x !== v) return false; break;
      case '!=': if (x === v) return false; break;
      case '>=': if (x === null || !(x >= v)) return false; break;
      case '>': if (x === null || !(x > v)) return false; break;
      case '<=': if (x === null || !(x <= v)) return false; break;
      case '<': if (x === null || !(x < v)) return false; break;
      default: return false;
    }
  }
  return true;
}
function cmp(a, b) { // gần với toán tử <=> của PHP cho số / chuỗi / null
  if (a === b) return 0;
  if (a === null || a === undefined) return (b === null || b === undefined) ? 0 : -1;
  if (b === null || b === undefined) return 1;
  if (isNum(a) && isNum(b)) return Number(a) < Number(b) ? -1 : Number(a) > Number(b) ? 1 : 0;
  const x = String(a), y = String(b); return x < y ? -1 : x > y ? 1 : 0;
}
const parse = s => { try { const d = JSON.parse(s); return d && typeof d === 'object' ? d : {}; } catch (e) { return {}; } };

function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof obj === 'string' ? obj : JSON.stringify(obj));
}
function readRaw(req, max) {
  return new Promise((resolve, reject) => {
    let n = 0; const ch = [];
    req.on('data', c => { n += c.length; if (n > max) { reject(new Error('too_large')); req.destroy(); } else ch.push(c); });
    req.on('end', () => resolve(Buffer.concat(ch).toString('utf8')));
    req.on('error', reject);
  });
}

async function posApi(req, res) {
  if ((req.headers['sec-fetch-site'] || '') === 'cross-site') return sendJson(res, 403, '{"error":"forbidden"}');
  if (req.method !== 'POST') return sendJson(res, 400, '{"error":"bad_request"}');
  let inp; try { inp = JSON.parse(await readRaw(req, 8e6)); } catch (e) { inp = null; }
  if (!inp || typeof inp !== 'object' || Array.isArray(inp)) return sendJson(res, 400, '{"error":"bad_request"}');
  const op = inp.op || '';
  const col = String(inp.col ?? '').replace(/[^a-zA-Z0-9_\-]/g, '');
  const id = String(inp.id ?? '').replace(/[^a-zA-Z0-9_\-.]/g, '');
  try {
    if (op === 'ver') return sendJson(res, 200, await vers());
    if (col === '') return sendJson(res, 400, '{"error":"col"}');
    if (op === 'query') {
      const where = Array.isArray(inp.where) ? inp.where : [];
      const limit = Math.max(1, Math.min(5000, parseInt(inp.limit ?? 5000, 10) || 1));
      let rows = (await dbAll(col)).map(r => ({ id: r.id, data: parse(r.data) })).filter(r => rowmatch(r.data, where));
      rows.sort((a, b) => cmp(a.id.toLowerCase(), b.id.toLowerCase()));
      const ob = inp.orderBy;
      if (ob) rows.sort((a, b) => cmp(a.data[ob] ?? null, b.data[ob] ?? null));
      return sendJson(res, 200, { docs: rows.slice(0, limit) });
    }
    if (op === 'get') {
      const d = await dbGet(col, id);
      return sendJson(res, 200, d !== null ? { exists: true, data: JSON.parse(d) } : { exists: false });
    }
    if (op === 'set') {
      if (id === '' || !inp.data || typeof inp.data !== 'object') return sendJson(res, 400, '{"error":"bad"}');
      await dbSet(col, id, JSON.stringify(inp.data)); await bump(col); return sendJson(res, 200, '{"ok":true}');
    }
    if (op === 'claim') {
      const won = await dbInsertIgnore('claims', id, JSON.stringify({ at: Math.floor(Date.now() / 1000) }));
      return sendJson(res, 200, { won });
    }
    if (op === 'del') { await dbDel(col, id); await bump(col); return sendJson(res, 200, '{"ok":true}'); }
    return sendJson(res, 400, '{"error":"op"}');
  } catch (e) { console.error('pos', e.message); return sendJson(res, 500, '{"error":"server"}'); }
}

const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
// Nhật ký SePay (chỉ hiện trong Nhật ký hoạt động của Vibe, không lộ ra web): để biết SePay có gọi tới không và vì sao tiền về mà bill không tự xác nhận.
// Không ghi khoá API và không ghi nguyên nội dung chuyển khoản.
const vnTime = ms => new Date(ms + 7 * 3600e3).toISOString().replace('T', ' ').slice(5, 16);
const bare = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]/g, '');
async function sepaySummary(tag) {
  const confRaw = await dbGet('config', 'sepay');
  const rows = (await dbAll('bank_tx')).map(r => parse(r.data)).filter(x => x && x.at).sort((a, b) => b.at - a.at);
  const d2 = Date.now() - 2 * 864e5;
  console.log('[sepay] ' + tag + ': khoá API ' + (confRaw && parse(confRaw).key ? 'đã đặt' : 'CHƯA ĐẶT') + ' · đã nhận ' + rows.length + ' giao dịch, 48 giờ qua ' + rows.filter(x => x.at >= d2).length
    + ' · gần nhất: ' + (rows.slice(0, 5).map(x => vnTime(x.at) + ' ' + x.amount + 'đ' + (x.billId ? '' : ' (chưa gắn bill)')).join(' | ') || 'chưa có'));
}
async function sepayHook(req, res, u) {
  try {
    const confRaw = await dbGet('config', 'sepay');
    const conf = confRaw ? parse(confRaw) : {};
    const key = String(conf.key || '');
    const auth = String(req.headers.authorization || '').trim();
    const qk = String(u.searchParams.get('key') || '');
    const ok = key !== '' && (safeEq('Apikey ' + key, auth) || (qk !== '' && safeEq(key, qk)));
    if (!ok) {
      console.log('[sepay] ' + req.method + ' bị từ chối 401: ' + (key === '' ? 'POS chưa đặt khoá API' : auth === '' && qk === '' ? 'không gửi kèm khoá' : 'khoá gửi tới không khớp (kiểu ' + (auth.split(' ')[0] || '?key').slice(0, 12) + ')'));
      return sendJson(res, 401, '{"success":false,"error":"unauthorized"}');
    }
    let inp; try { inp = JSON.parse(await readRaw(req, 1e6)); } catch (e) { inp = null; }
    if (!inp || typeof inp !== 'object' || inp.id === undefined || inp.id === null) { console.log('[sepay] đúng khoá nhưng dữ liệu gửi tới không hợp lệ (400)'); return sendJson(res, 400, '{"success":false}'); }
    if ((inp.transferType || '') !== 'in') { console.log('[sepay] bỏ qua giao dịch tiền ra'); return sendJson(res, 200, '{"success":true,"ignored":true}'); }
    const id = String(inp.id).replace(/[^0-9A-Za-z_\-]/g, '');
    const doc = {
      sid: id, amount: Math.round(Number(inp.transferAmount || 0)), content: String(inp.content ?? ''),
      code: String(inp.code ?? ''), gateway: String(inp.gateway ?? ''), acc: String(inp.accountNumber ?? ''),
      ref: String(inp.referenceCode ?? ''), bankTime: String(inp.transactionDate ?? ''), at: Date.now(), billId: null
    };
    const fresh = await dbInsertIgnore('bank_tx', 'sp' + id, JSON.stringify(doc));
    if (fresh) await bump('bank_tx');
    try {
      const wait = (await dbAll('tables')).map(r => parse(r.data)).filter(t => t && t.pay && t.pay.ref), c = bare(doc.content);
      const hit = wait.find(t => c.includes(String(t.pay.ref).toLowerCase()));
      console.log('[sepay] nhận ' + doc.amount + 'đ' + (fresh ? '' : ' (SePay gửi lại, đã có)') + ' · ' + (hit ? 'khớp mã hoá đơn bàn ' + hit.label + ', bill ' + hit.pay.total + 'đ' + (hit.pay.total === doc.amount ? ', đúng tiền' : ', KHÁC số tiền') : 'nội dung không chứa mã hoá đơn nào đang chờ (' + wait.length + ' bàn đang chờ thu)'));
    } catch (e) { console.error('sepay log', e.message); }
    return sendJson(res, 200, '{"success":true}');
  } catch (e) { console.error('sepay', e.message); return sendJson(res, 500, '{"success":false}'); }
}

// nhập dữ liệu POS từ host cũ (một lần, khoá bằng token)
async function posImport(req, res, u) {
  const t = String(u.searchParams.get('token') || '');
  if (req.method !== 'POST' || !t || !safeEq(crypto.createHash('sha256').update(t).digest('hex'), IMPORT_HASH)) return sendJson(res, 404, '{"error":"not_found"}');
  let inp; try { inp = JSON.parse(await readRaw(req, 60e6)); } catch (e) { return sendJson(res, 400, '{"error":"bad"}'); }
  if (inp && Array.isArray(inp.stashDelete)) { // xoá kho tạm data/_mig/
    for (const pre of inp.stashDelete) if (typeof pre === 'string' && pre.startsWith('data/_mig/')) await photo.delPrefix(pre);
    return sendJson(res, 200, { ok: true });
  }
  if (inp && Array.isArray(inp.photoFiles)) {
    const n = await photo.importFiles(inp.photoFiles); await photo.importHits(inp.photoHits || []);
    if (inp.photoReady) await photo.markReady();
    return sendJson(res, 200, { ok: true, photoFiles: n });
  }
  if (!inp || !Array.isArray(inp.docs)) return sendJson(res, 400, '{"error":"bad"}');
  if (inp.replace) { if (pg) { await pg.query('DELETE FROM pos_docs'); await pg.query('DELETE FROM pos_vers'); } else { mem.docs.clear(); mem.vers.clear(); } }
  let n = 0;
  for (const d of inp.docs) { if (!d || typeof d.col !== 'string' || typeof d.id !== 'string') continue; await dbSet(d.col, d.id, JSON.stringify(d.data ?? {})); n++; }
  for (const [c, v] of Object.entries(inp.vers || {})) {
    if (pg) await pg.query('INSERT INTO pos_vers (col, v) VALUES ($1, $2) ON CONFLICT (col) DO UPDATE SET v = GREATEST(pos_vers.v, EXCLUDED.v) + 1', [c, Number(v) || 0]);
    else mem.vers.set(c, (Number(v) || 0) + 1);
  }
  return sendJson(res, 200, { ok: true, docs: n });
}

// ---------- chuyển tiếp tạm về host cũ ----------
function proxyOld(req, res) {
  const headers = { ...req.headers, host: 'sensegroup.vn' };
  delete headers['x-forwarded-host']; delete headers.connection;
  const p = https.request({ host: OLD_IP, servername: 'sensegroup.vn', port: 443, method: req.method, path: req.url, headers, timeout: 60000 }, r => {
    const h = { ...r.headers }; delete h.connection; delete h['transfer-encoding'];
    res.writeHead(r.statusCode || 502, h); r.pipe(res);
  });
  p.on('timeout', () => p.destroy(new Error('timeout')));
  p.on('error', e => { if (!res.headersSent) { res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' }); } res.end('Tạm thời không kết nối được, vui lòng thử lại.'); console.error('proxyOld', e.message); });
  req.pipe(p);
}

// ---------- web tĩnh ----------
const REDIRECTS = { '/wp-sitemap.xml': '/sitemap.xml', '/sitemap_index.xml': '/sitemap.xml', '/wp-admin': '/', '/wp-login.php': '/', '/feed': '/feed.xml' };

// Mật khẩu vào /pos (thay thư mục bảo vệ "Sense POS" của Plesk). Biến môi trường POS_AUTH = "tên:mật khẩu" (nhiều cặp cách nhau dấu phẩy).
// Chưa đặt POS_AUTH thì /pos vẫn chạy trên host cũ (chuyển tiếp), dữ liệu chưa chuyển.
// Mục không có dấu ":" là chỉ mật khẩu (tên đăng nhập gõ gì cũng được).
const POS_USERS = String(process.env.POS_AUTH || '').split(',').map(s => s.trim()).filter(Boolean);
function posAuthed(req) {
  const m = String(req.headers.authorization || '').match(/^Basic\s+(\S+)/i);
  if (!m) return false;
  const pair = Buffer.from(m[1], 'base64').toString('utf8');
  const pass = pair.slice(pair.indexOf(':') + 1);
  return POS_USERS.some(p => p.includes(':') ? safeEq(p, pair) : safeEq(p, pass));
}

// Giao diện POS lấy thẳng từ repo phamkhanhvu/sense-cafe-pos (nguồn "pos" trong SOURCES của server.js): chỉ phát index.html.
// Chưa đồng bộ xong (vài giây sau khi khởi động) thì dùng tạm bản pos/index.html trong nhánh sensegroup-site.
function posPage(ctx) {
  return ctx.srcReady('pos') ? { src: 'sense-cafe-pos', f: path.join(ctx.srcDir('pos'), 'index.html') } : { src: 'sensegroup-site', f: path.join(ctx.srcDir('sensegroup'), 'pos', 'index.html') };
}
// /pos/__ver (không cần mật khẩu): bản POS đang chạy là commit nào, để kiểm tra sau mỗi lần push. Không lộ dữ liệu.
let verCache = null;
function posVer(res, ctx) {
  const { src, f } = posPage(ctx);
  let commit = '', sha1 = '';
  try {
    const st = fs.statSync(f);
    if (!verCache || verCache.f !== f || verCache.m !== st.mtimeMs) verCache = { f, m: st.mtimeMs, sha1: crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex') };
    sha1 = verCache.sha1;
  } catch (e) {}
  if (src === 'sense-cafe-pos') { try { commit = fs.readFileSync(path.join(ctx.srcDir('pos'), '..', 'sha'), 'utf8').trim().slice(0, 7); } catch (e) {} }
  return sendJson(res, 200, { source: src, commit, sha1 });
}

// work.sensegroup.vn (Sense Work): bản web tĩnh dựng sẵn, nằm ở thư mục _work của nhánh sensegroup-site
function workSite(req, res, u, ctx) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  const root = path.join(ctx.srcDir('sensegroup'), '_work');
  const name = { '/': 'index.html', '/index.html': 'index.html', '/firebase-config.js': 'firebase-config.js', '/platform-firebase.js': 'platform-firebase.js', '/robots.txt': 'robots.txt' }[u.pathname];
  if (!name) { res.writeHead(302, { Location: '/' }); return res.end(); }
  const f = path.join(root, name);
  if (!fs.existsSync(f)) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end('<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=15>Đang tải…'); }
  const type = name.endsWith('.js') ? 'text/javascript; charset=utf-8' : name.endsWith('.txt') ? 'text/plain; charset=utf-8' : 'text/html; charset=utf-8';
  const st = fs.statSync(f);
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(f).pipe(res);
}

// ---------- Trang khách của quán (công khai, không cần mật khẩu): /sensecafe/diem ----------
// Khách quét mã QR trên hoá đơn, nhập số điện thoại để xem điểm tích luỹ, và xem lịch diễn 7 ngày tới.
// Giao diện là file khach.html trong repo sense-cafe-pos. Máy chủ chỉ trả ra SỐ ĐIỂM của số điện thoại được hỏi
// (không tên, không số lần ghé, không tiền đã chi), và giới hạn số lần tra để không ai dò được danh sách khách.
const CUST_PATH = '/sensecafe/diem';
const phoneKey = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('84') && d.length >= 11) d = '0' + d.slice(2); return d; }; // giống phoneKey trong POS
const vnDay = ms => new Date(ms + 7 * 3600e3).toISOString().slice(0, 10);
let custCache = null;
async function custData() {
  if (custCache && Date.now() - custCache.at < 60e3) return custCache.data;
  const conf = parse(await dbGet('config', 'main'));
  const showNames = conf.pubBand !== false; // Cài đặt trong POS: hiện tên người diễn hay chỉ ghi "có band diễn"
  const days = Array.from({ length: 7 }, (_, i) => vnDay(Date.now() + i * 864e5));
  const rota = await Promise.all(days.map(d => dbGet('bandrota', d)));
  const shows = (await dbAll('shows')).map(r => parse(r.data)).filter(x => x.date >= days[0] && x.date <= days[6]);
  const money = x => Math.max(0, Math.round(Number(x) || 0));
  const schedule = days.map((d, i) => {
    const r = parse(rota[i]), roles = { ...(r.roles && typeof r.roles === 'object' ? r.roles : {}) };
    if (Array.isArray(roles.voice)) { roles.voice1 = roles.voice1 || roles.voice.slice(0, 1); roles.voice2 = roles.voice2 || roles.voice.slice(1, 2); }
    const names = k => (Array.isArray(roles[k]) ? roles[k] : []).map(x => String(x).trim().slice(0, 40)).filter(Boolean);
    const voice = [...names('voice1'), ...names('voice2')], guitar = names('guitar'), cajon = names('cajon'), other = names('khac');
    const out = { day: d, off: !!r.off, live: !r.off && voice.length + guitar.length + cajon.length + other.length > 0 };
    if (showNames && out.live) Object.assign(out, { voice, guitar, cajon, other });
    const sh = shows.filter(x => x.date === d).sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')))[0];
    if (sh) { out.show = { start: String(sh.start || '').slice(0, 5), end: String(sh.end || '').slice(0, 5), cover: money(sh.cover), minSpend: money(sh.minSpend) }; if (showNames && sh.artist) out.show.artist = String(sh.artist).slice(0, 120); if (!r.off) out.live = true; }
    return out;
  });
  const data = {
    cafe: { name: String(conf.name || '').slice(0, 80), address: String(conf.address || '').slice(0, 160), phone: String(conf.phone || '').slice(0, 40) },
    loyalty: { on: conf.loyOn !== false, earn: money(conf.loyEarn) || 10000, value: conf.loyValue === undefined || conf.loyValue === null ? 1000 : money(conf.loyValue) }, // mặc định giống POS
    schedule,
  };
  custCache = { at: Date.now(), data };
  return data;
}
const custHits = new Map(); let custAll = [];
function custLimited(ip) { // mỗi địa chỉ: 8 lần / 10 phút, 40 lần / ngày; cả trang: 300 lần / giờ
  const now = Date.now();
  custAll = custAll.filter(t => now - t < 3600e3);
  const a = (custHits.get(ip) || []).filter(t => now - t < 864e5);
  const over = custAll.length >= 300 || a.length >= 40 || a.filter(t => now - t < 600e3).length >= 8;
  if (!over) { a.push(now); custAll.push(now); }
  custHits.set(ip, a);
  if (custHits.size > 5000) for (const [k, v] of custHits) if (!v.some(t => now - t < 864e5)) custHits.delete(k);
  return over;
}
const clientIp = req => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '0';
async function custSite(req, res, u, ctx, base = CUST_PATH) {
  const pn = u.pathname, get = req.method === 'GET' || req.method === 'HEAD';
  if (pn === base) { res.writeHead(301, { Location: base + '/' }); return res.end(); }
  if (pn === base + '/' && get) {
    const f = path.join(ctx.srcDir('pos'), 'khach.html');
    if (ctx.srcReady('pos') && fs.existsSync(f)) return ctx.sendFile(req, res, f);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end('<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=10><meta name=viewport content="width=device-width,initial-scale=1"><title>Sense Coffee & Acoustic</title><p style="font:16px sans-serif;padding:24px">Trang đang tải, vui lòng đợi vài giây…</p>');
  }
  try {
    if (pn === base + '/lich.json' && get) return sendJson(res, 200, await custData());
    if (pn === base + '/tra' && req.method === 'POST') {
      const d = await custData();
      if (!d.loyalty.on) return sendJson(res, 200, { ok: false, error: 'off' });
      if (custLimited(clientIp(req))) return sendJson(res, 429, { ok: false, error: 'limit' });
      let inp; try { inp = JSON.parse(await readRaw(req, 300)); } catch (e) { inp = null; }
      const k = phoneKey(inp && inp.phone);
      if (!/^0\d{8,10}$/.test(k)) return sendJson(res, 400, { ok: false, error: 'phone' });
      const c = parse(await dbGet('customers', k));
      const points = Math.max(0, Math.floor(Number(c.points) || 0));
      return sendJson(res, 200, { ok: true, points, value: points * d.loyalty.value });
    }
  } catch (e) { console.error('khach', e.message); return sendJson(res, 500, { ok: false, error: 'server' }); }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Không tìm thấy trang.');
}

// acoustic.sensegroup.vn: địa chỉ riêng của Sense Acoustic Cafe.
//   /       trang giới thiệu quán (cùng nội dung với sensegroup.vn/sense-acoustic-cafe/, thẻ canonical vẫn trỏ về đó)
//   /diem   trang khách xem điểm và lịch diễn (cùng trang với sensegroup.vn/sensecafe/diem)
//   còn lại chuyển sang sensegroup.vn cùng đường dẫn (POS vẫn ở sensegroup.vn/pos).
const CAFE_HOST = 'acoustic.sensegroup.vn', CAFE_HOME = '/sense-acoustic-cafe/';

async function handle(req, res, u, ctx) {
  let pn = u.pathname;
  const host = (req.headers.host || '').split(':')[0].toLowerCase();
  if (host === 'work.sensegroup.vn') return workSite(req, res, u, ctx);
  if (host === CAFE_HOST) {
    if (pn === '/diem' || pn.startsWith('/diem/')) return custSite(req, res, u, ctx, '/diem');
    if (pn.startsWith(CUST_PATH)) { res.writeHead(301, { Location: '/diem' + pn.slice(CUST_PATH.length) }); return res.end(); }
    if (pn === '/robots.txt') { res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }); return res.end('User-agent: *\nAllow: /\n'); }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    if (pn !== '/' && pn !== '/index.html') { res.writeHead(302, { Location: 'https://sensegroup.vn' + req.url }); return res.end(); }
    pn = CAFE_HOME; // phát trang giới thiệu quán ngay tại / (phần phát file tĩnh bên dưới lo tiếp)
  }
  if (pn === CUST_PATH || pn.startsWith(CUST_PATH + '/')) return custSite(req, res, u, ctx);
  if (/^\/_/.test(pn)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Không tìm thấy trang.'); }
  if (pn === '/pos/__import') return posImport(req, res, u);
  if (pn === '/pos/__ver') return posVer(res, ctx);
  if (pn === '/pos' || pn.startsWith('/pos/')) {
    if (!POS_USERS.length) return proxyOld(req, res);
    if (pn === '/pos/sepay.php') return sepayHook(req, res, u);
    if (!posAuthed(req)) { res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Sense POS"', 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end('Cần đăng nhập.'); }
    if (pn === '/pos/api.php') return posApi(req, res);
    if (pn === '/pos') { res.writeHead(301, { Location: '/pos/' }); return res.end(); }
    if ((pn === '/pos/' || pn === '/pos/index.html') && (req.method === 'GET' || req.method === 'HEAD') && ctx.srcReady('pos')) return ctx.sendFile(req, res, path.join(ctx.srcDir('pos'), 'index.html'));
  }
  if (pn === '/photo' || pn.startsWith('/photo/')) {
    if (!(await photo.ready())) return proxyOld(req, res);
    return photo.handle(req, res, u, path.join(ctx.srcDir('sensegroup'), 'photo'));
  }
  if (pn === '/hooks/github') return ctx.githubHook(req, res);
  if (pn === '/quan-tri' || pn.startsWith('/quan-tri/') || pn.startsWith('/blog-media/')) { if (await sgblog.handle(req, res, u, ctx)) return; } // trang quản trị blog
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  if ((req.headers.host || '').startsWith('www.sensegroup')) { res.writeHead(301, { Location: 'https://sensegroup.vn' + req.url }); return res.end(); }
  { const to = require('./blogs').lookup(ctx.srcDir('sensegroup'), pn); if (to) { res.writeHead(301, { Location: to }); return res.end(); } }
  if (REDIRECTS[pn.replace(/\/$/, '') || pn]) { res.writeHead(301, { Location: REDIRECTS[pn.replace(/\/$/, '') || pn] }); return res.end(); }
  if (pn.startsWith('/wp-json') || pn.startsWith('/wp-admin/') || pn === '/xmlrpc.php') { res.writeHead(410, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Gone'); }
  const root = ctx.srcDir('sensegroup');
  if (!ctx.srcReady('sensegroup')) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end('<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=20><meta name=viewport content="width=device-width"><title>Đang tải</title><body style="font-family:sans-serif;text-align:center;padding:4rem">Đang tải dữ liệu, trang sẽ tự làm mới sau ít giây…'); }
  // /?p=123 (link cũ) → đường dẫn đẹp nếu có trong bảng
  if (pn === '/' && (u.searchParams.get('p') || u.searchParams.get('page_id'))) {
    try { const map = JSON.parse(fs.readFileSync(path.join(root, '_ids.json'), 'utf8')); const to = map[u.searchParams.get('p') || u.searchParams.get('page_id')]; if (to) { res.writeHead(301, { Location: to }); return res.end(); } } catch (e) {}
  }
  let rel; try { rel = decodeURIComponent(pn); } catch (e) { res.writeHead(400); return res.end(); }
  rel = path.normalize(rel).replace(/^([/\\])+/, '');
  if (rel.split(/[/\\]/).some(p => p.startsWith('.') && p !== '.well-known')) return notFound(req, res, root, ctx);
  let f = path.join(root, rel);
  if (f !== root && !f.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  { // bài đăng từ trang quản trị và các trang danh sách dựng lại theo đó (sgblog.js) đè lên file của nhánh
    const o = await sgblog.lookup(ctx, rel);
    if (o && o.gone) return notFound(req, res, root, ctx);
    if (o && o.slash) { res.writeHead(301, { Location: pn + '/' + u.search }); return res.end(); }
    if (o) { const b = Buffer.from(o.body, 'utf8'); res.writeHead(200, { 'Content-Type': o.type, 'Content-Length': b.length, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }); return res.end(req.method === 'HEAD' ? undefined : b); }
  }
  let st = null; try { st = fs.statSync(f); } catch (e) {}
  if (st && st.isDirectory()) {
    if (!pn.endsWith('/')) { res.writeHead(301, { Location: pn + '/' + u.search }); return res.end(); }
    f = path.join(f, 'index.html'); st = null; try { st = fs.statSync(f); } catch (e) {}
  }
  if (!st && !path.extname(rel) && fs.existsSync(path.join(f, 'index.html'))) { res.writeHead(301, { Location: pn + '/' + u.search }); return res.end(); }
  if (!st) return notFound(req, res, root, ctx);
  // ảnh PNG đã nén sang JPEG (giữ tên file cũ để link không đổi): trả đúng loại theo nội dung
  if (/^wp-content\/uploads\/.+\.png$/i.test(rel.replace(/\\/g, '/'))) {
    const fd = fs.openSync(f, 'r'), b = Buffer.alloc(3); fs.readSync(fd, b, 0, 3, 0); fs.closeSync(fd);
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': st.size, 'Cache-Control': 'public, max-age=604800', 'X-Content-Type-Options': 'nosniff' });
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(f).pipe(res);
    }
  }
  return ctx.sendFile(req, res, f);
}
function notFound(req, res, root, ctx) {
  const own = sgblog.page404();
  if (own) { res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }); return res.end(req.method === 'HEAD' ? undefined : own); }
  const f = path.join(root, '404.html');
  if (fs.existsSync(f)) {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(f).pipe(res);
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Không tìm thấy trang.');
}

module.exports = { isSenseHost, handle, posInit };
