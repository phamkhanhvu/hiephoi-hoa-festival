// Bản đồ mai anh đào trên dalatmap.com (dựng lại từ bản October CMS cũ).
// Điểm hoa lưu trong PostgreSQL (bảng mad_points), ảnh du khách gửi lưu trong mad_files.
// Lần chạy đầu nạp 66 điểm cũ từ maianhdao/seed.json của nhánh dalatmap-site.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let pg = null, schema = null, seeded = false;
const mem = { pts: new Map(), files: new Map(), seq: 1000 }; // dùng khi không có DATABASE_URL (chạy thử ở máy)
const sess = new Map(); // phiên quản trị: sid -> hạn
const hits = new Map(); // giới hạn tần suất theo IP
const B = { minlat: 11.8183, minlon: 108.2806, maxlat: 12.0716, maxlon: 108.6053 };
const FIELDS = ['title', 'description', 'address', 'lat', 'lng', 'tree_count', 'status_id', 'bloom_from', 'bloom_to', 'images'];

function init(pool) { pg = pool || null; }

async function ensure(root) {
  if (pg && !schema) schema = (async () => {
    await pg.query(`CREATE TABLE IF NOT EXISTS mad_points (id SERIAL PRIMARY KEY, status TEXT NOT NULL DEFAULT 'pending', data JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    await pg.query(`CREATE TABLE IF NOT EXISTS mad_files (name TEXT PRIMARY KEY, ct TEXT NOT NULL, data BYTEA NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  })().catch(e => { schema = null; throw e; });
  if (schema) await schema;
  if (seeded) return;
  const f = path.join(root, 'maianhdao', 'seed.json');
  if (!fs.existsSync(f)) return;
  seeded = true;
  try {
    if (pg) { const { rows } = await pg.query('SELECT count(*)::int AS n FROM mad_points'); if (rows[0].n > 0) return; } else if (mem.pts.size) return;
    for (const p of JSON.parse(fs.readFileSync(f, 'utf8'))) {
      const { id, created_at, ...data } = p;
      if (pg) await pg.query('INSERT INTO mad_points (id, status, data, created_at) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING', [id, 'approved', JSON.stringify(data), created_at]);
      else mem.pts.set(id, { id, status: 'approved', data, created_at });
    }
    if (pg) await pg.query("SELECT setval(pg_get_serial_sequence('mad_points', 'id'), GREATEST((SELECT max(id) FROM mad_points), 1))");
    console.log('Đã nạp dữ liệu bản đồ mai anh đào');
  } catch (e) { seeded = false; throw e; }
}

async function rows(onlyApproved) {
  if (pg) return (await pg.query('SELECT id, status, data, created_at FROM mad_points' + (onlyApproved ? " WHERE status = 'approved'" : '') + ' ORDER BY id DESC')).rows;
  return [...mem.pts.values()].filter(r => !onlyApproved || r.status === 'approved').sort((a, b) => b.id - a.id);
}
async function one(id) {
  if (pg) return (await pg.query('SELECT id, status, data, created_at FROM mad_points WHERE id = $1', [id])).rows[0] || null;
  return mem.pts.get(id) || null;
}
async function insert(status, data) {
  if (pg) return (await pg.query('INSERT INTO mad_points (status, data) VALUES ($1, $2) RETURNING id', [status, JSON.stringify(data)])).rows[0].id;
  const id = ++mem.seq; mem.pts.set(id, { id, status, data, created_at: new Date().toISOString() }); return id;
}
async function update(id, status, data) {
  if (pg) await pg.query('UPDATE mad_points SET status = $2, data = $3, updated_at = now() WHERE id = $1', [id, status, JSON.stringify(data)]);
  else { const r = mem.pts.get(id); if (r) { r.status = status; r.data = data; } }
}
async function remove(id) {
  const r = await one(id); if (!r) return;
  const mine = (r.data.images || []).map(u => /^\/maianhdao\/u\/(u[a-z0-9]+\.jpg)$/.exec(u)).filter(Boolean).map(m => m[1]);
  if (pg) { await pg.query('DELETE FROM mad_points WHERE id = $1', [id]); if (mine.length) await pg.query('DELETE FROM mad_files WHERE name = ANY($1)', [mine]); }
  else { mem.pts.delete(id); mine.forEach(n => mem.files.delete(n)); }
}
async function putFile(name, buf) {
  if (pg) await pg.query('INSERT INTO mad_files (name, ct, data) VALUES ($1, $2, $3)', [name, 'image/jpeg', buf]); else mem.files.set(name, buf);
}
async function getFile(name) {
  if (pg) { const r = (await pg.query('SELECT data FROM mad_files WHERE name = $1', [name])).rows[0]; return r ? r.data : null; }
  return mem.files.get(name) || null;
}

const iso = d => (d instanceof Date ? d.toISOString() : String(d));
const pub = r => { const o = { id: r.id, created_at: iso(r.created_at) }; for (const k of FIELDS) o[k] = r.data[k] ?? null; return o; };
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, '').trim().slice(0, n);
const isDate = s => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? String(s) : null);
function json(res, code, obj, extra) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }); res.end(JSON.stringify(obj)); }
function raw(req, max) {
  return new Promise((resolve, reject) => {
    let n = 0; const ch = [];
    req.on('data', c => { n += c.length; if (n > max) { reject(new Error('too_large')); req.destroy(); } else ch.push(c); });
    req.on('end', () => resolve(Buffer.concat(ch).toString('utf8')));
    req.on('error', reject);
  });
}
function limited(key, max, win) {
  const now = Date.now();
  if (hits.size > 5000) hits.clear();
  const a = (hits.get(key) || []).filter(t => now - t < win);
  if (a.length >= max) { hits.set(key, a); return true; }
  a.push(now); hits.set(key, a); return false;
}
function isAdmin(req) {
  const m = /(?:^|;\s*)mad_sess=([a-f0-9]{48})/.exec(req.headers.cookie || '');
  const exp = m && sess.get(m[1]);
  if (exp && exp > Date.now()) return true;
  if (m) sess.delete(m[1]);
  return false;
}
// Trường dữ liệu của một điểm, đã kiểm tra. Trả về chuỗi lỗi nếu không hợp lệ.
function pointFields(b, statuses) {
  const lat = Number(b.lat ?? b.coordinate_lat), lng = Number(b.lng ?? b.coordinate_long), st = Number(b.status_id ?? b.flower_status_id);
  if (!(lat >= B.minlat && lat <= B.maxlat && lng >= B.minlon && lng <= B.maxlon)) return 'Vị trí nằm ngoài khu vực Đà Lạt.';
  if (!statuses.includes(st)) return 'Vui lòng chọn tình trạng hoa.';
  const address = clean(b.address, 300);
  if (!address) return 'Vui lòng nhập địa chỉ.';
  return { title: clean(b.title, 150) || address, description: clean(b.description, 2000), address, lat, lng, tree_count: Math.min(100000, Math.max(1, parseInt(b.tree_count, 10) || 1)), status_id: st, bloom_from: isDate(b.bloom_from), bloom_to: isDate(b.bloom_to) };
}

async function submit(req, res, ip) {
  const fail = (m, c) => json(res, c || 400, { success: false, message: m });
  if (limited('s:' + ip, 5, 3600e3)) return fail('Bạn gửi hơi nhiều, vui lòng thử lại sau.', 429);
  let b; try { b = JSON.parse(await raw(req, 14e6)); } catch (e) { return fail('Dữ liệu không hợp lệ.'); }
  const f = pointFields(b || {}, [8, 9, 10]);
  if (typeof f === 'string') return fail(f);
  const imgs = Array.isArray(b.images) ? b.images.slice(0, 6) : [];
  if (!imgs.length) return fail('Vui lòng gửi ít nhất 1 ảnh.');
  const bufs = [];
  for (const u of imgs) {
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(u));
    const buf = m && Buffer.from(m[1], 'base64');
    if (!buf || buf.length < 100 || buf.length > 2.5e6 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return fail('Ảnh không hợp lệ.');
    bufs.push(buf);
  }
  f.images = [];
  for (const buf of bufs) { const n = 'u' + Date.now().toString(36) + crypto.randomBytes(6).toString('hex') + '.jpg'; await putFile(n, buf); f.images.push('/maianhdao/u/' + n); }
  f.submitted_email = clean(b.submitted_email, 150); f.submitted_phone = clean(b.submitted_phone, 30);
  await insert('pending', f);
  return json(res, 200, { success: true });
}

async function adminApi(req, res, pn, ip, ctx) {
  const post = req.method === 'POST';
  // chống gửi chéo trang: cookie SameSite=Strict + bắt buộc tiêu đề riêng
  if (post && req.headers['x-requested-with'] !== 'mad') return json(res, 403, { ok: false, error: 'Yêu cầu không hợp lệ.' });
  const body = async () => { try { return JSON.parse(await raw(req, 1e6)) || {}; } catch (e) { return {}; } };
  if (pn === '/api/mad/admin/login' && post) {
    if (limited('l:' + ip, 8, 900e3)) return json(res, 429, { ok: false, error: 'Sai quá nhiều lần. Thử lại sau 15 phút.' });
    const b = await body();
    if (!(await ctx.adminCheck(String(b.user ?? ''), String(b.pass ?? '')))) return json(res, 401, { ok: false, error: 'Sai tài khoản hoặc mật khẩu.' });
    const sid = crypto.randomBytes(24).toString('hex');
    sess.set(sid, Date.now() + 12 * 3600e3);
    return json(res, 200, { ok: true }, { 'Set-Cookie': `mad_sess=${sid}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200` });
  }
  if (!isAdmin(req)) return json(res, 401, { ok: false, error: 'Cần đăng nhập.' });
  if (pn === '/api/mad/admin/logout' && post) {
    const m = /(?:^|;\s*)mad_sess=([a-f0-9]{48})/.exec(req.headers.cookie || ''); if (m) sess.delete(m[1]);
    return json(res, 200, { ok: true }, { 'Set-Cookie': 'mad_sess=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0' });
  }
  if (pn === '/api/mad/admin/points' && !post) return json(res, 200, { ok: true, points: (await rows(false)).map(r => ({ ...pub(r), status: r.status, submitted_email: r.data.submitted_email || '', submitted_phone: r.data.submitted_phone || '' })) });
  if (pn === '/api/mad/admin/save' && post) {
    const b = await body(), r = await one(parseInt(b.id, 10));
    if (!r) return json(res, 404, { ok: false, error: 'Không thấy điểm này.' });
    const f = pointFields(b, [8, 9, 10, 11]);
    if (typeof f === 'string') return json(res, 400, { ok: false, error: f });
    const status = ['approved', 'pending', 'hidden'].includes(b.status) ? b.status : r.status;
    await update(r.id, status, { ...r.data, ...f });
    return json(res, 200, { ok: true });
  }
  if (pn === '/api/mad/admin/delete' && post) { const b = await body(); await remove(parseInt(b.id, 10)); return json(res, 200, { ok: true }); }
  if (pn === '/api/mad/admin/new-season' && post) { // mùa mới: mọi điểm về "Chưa nở", xoá ngày nở/tàn
    let n = 0;
    for (const r of await rows(false)) { await update(r.id, r.status, { ...r.data, status_id: 11, bloom_from: null, bloom_to: null }); n++; }
    return json(res, 200, { ok: true, n });
  }
  return json(res, 404, { ok: false, error: 'Không có chức năng này.' });
}

const owns = pn => pn.startsWith('/api/mad/') || pn.startsWith('/maianhdao/u/');

async function handle(req, res, u, ctx) {
  const pn = u.pathname, ip = ctx.ip;
  try {
    await ensure(ctx.root);
    if (pn.startsWith('/maianhdao/u/')) {
      const m = /^\/maianhdao\/u\/(u[a-z0-9]+\.jpg)$/.exec(pn), buf = m && (req.method === 'GET' || req.method === 'HEAD') ? await getFile(m[1]) : null;
      if (!buf) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Không tìm thấy.'); }
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
      return res.end(req.method === 'HEAD' ? undefined : buf);
    }
    if (pn === '/api/mad/points' && req.method === 'GET') return json(res, 200, { success: true, points: (await rows(true)).map(pub) }, { 'Cache-Control': 'no-cache' });
    if (pn === '/api/mad/submit' && req.method === 'POST') return await submit(req, res, ip);
    if (pn.startsWith('/api/mad/admin/')) return await adminApi(req, res, pn, ip, ctx);
    return json(res, 404, { success: false, message: 'Không có chức năng này.' });
  } catch (e) {
    console.error('maianhdao:', e.message);
    if (!res.headersSent) json(res, 500, { success: false, ok: false, message: 'Lỗi máy chủ, vui lòng thử lại.', error: 'Lỗi máy chủ, vui lòng thử lại.' });
  }
}

module.exports = { init, owns, handle };
