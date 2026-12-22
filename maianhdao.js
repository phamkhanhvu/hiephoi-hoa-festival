// Bản đồ mai anh đào trên dalatmap.com (dựng lại từ bản October CMS cũ).
// Điểm hoa lưu trong PostgreSQL (bảng mad_points), ảnh du khách gửi lưu trong mad_files, lượt check-in trong mad_checkins.
// Lần chạy đầu nạp 66 điểm cũ từ maianhdao/seed.json của nhánh dalatmap-site.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let pg = null, schema = null, seeded = false, shellC = null;
const mem = { pts: new Map(), files: new Map(), checks: [], seq: 1000 }; // dùng khi không có DATABASE_URL (chạy thử ở máy)
const sess = new Map(); // phiên quản trị: sid -> hạn
const hits = new Map(); // giới hạn tần suất theo IP
const B = { minlat: 11.8183, minlon: 108.2806, maxlat: 12.0716, maxlon: 108.6053 };
const BASE = 'https://dalatmap.com';
const FIELDS = ['title', 'description', 'address', 'lat', 'lng', 'tree_count', 'status_id', 'bloom_from', 'bloom_to', 'images', 'checked_at', 'checkins'];
const ST = { 8: ['Hoa nhiều', 'nhieu', '#e91e63'], 9: ['Hoa vừa', 'vua', '#f48fb1'], 10: ['Hoa ít', 'it', '#fce4ec'], 11: ['Chưa nở', 'chua-no', '#81c784'] };

function init(pool) { pg = pool || null; }

async function ensure(root) {
  if (pg && !schema) schema = (async () => {
    await pg.query(`CREATE TABLE IF NOT EXISTS mad_points (id SERIAL PRIMARY KEY, status TEXT NOT NULL DEFAULT 'pending', data JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    await pg.query(`CREATE TABLE IF NOT EXISTS mad_files (name TEXT PRIMARY KEY, ct TEXT NOT NULL, data BYTEA NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    await pg.query(`CREATE TABLE IF NOT EXISTS mad_checkins (id SERIAL PRIMARY KEY, point_id INT NOT NULL, status_id INT NOT NULL, who TEXT NOT NULL, image TEXT, image_ok BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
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

// ---------- lưu trữ ----------
async function rows(onlyApproved) {
  if (pg) return (await pg.query('SELECT id, status, data, created_at, updated_at FROM mad_points' + (onlyApproved ? " WHERE status = 'approved'" : '') + ' ORDER BY id DESC')).rows;
  return [...mem.pts.values()].filter(r => !onlyApproved || r.status === 'approved').sort((a, b) => b.id - a.id);
}
async function one(id) {
  if (!Number.isInteger(id)) return null;
  if (pg) return (await pg.query('SELECT id, status, data, created_at, updated_at FROM mad_points WHERE id = $1', [id])).rows[0] || null;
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
const ownFile = u => { const m = /^\/maianhdao\/u\/(u[a-z0-9]+\.jpg)$/.exec(String(u || '')); return m ? m[1] : null; };
async function delFiles(names) {
  names = names.filter(Boolean); if (!names.length) return;
  if (pg) await pg.query('DELETE FROM mad_files WHERE name = ANY($1)', [names]); else names.forEach(n => mem.files.delete(n));
}
async function remove(id) {
  const r = await one(id); if (!r) return;
  if (pg) await pg.query('DELETE FROM mad_points WHERE id = $1', [id]); else mem.pts.delete(id);
  await delFiles((r.data.images || []).map(ownFile));
}
async function putFile(name, buf) {
  if (pg) await pg.query('INSERT INTO mad_files (name, ct, data) VALUES ($1, $2, $3)', [name, 'image/jpeg', buf]); else mem.files.set(name, buf);
}
async function getFile(name) {
  if (pg) { const r = (await pg.query('SELECT data FROM mad_files WHERE name = $1', [name])).rows[0]; return r ? r.data : null; }
  return mem.files.get(name) || null;
}
// lượt check-in
async function recentCheck(pid, who) {
  if (pg) return (await pg.query("SELECT 1 FROM mad_checkins WHERE point_id = $1 AND who = $2 AND created_at > now() - interval '12 hours' LIMIT 1", [pid, who])).rows.length > 0;
  return mem.checks.some(c => c.point_id === pid && c.who === who && Date.now() - c.t < 12 * 3600e3);
}
async function addCheck(pid, st, who, image) {
  if (pg) await pg.query('INSERT INTO mad_checkins (point_id, status_id, who, image) VALUES ($1, $2, $3, $4)', [pid, st, who, image]);
  else mem.checks.push({ id: mem.checks.length + 1, point_id: pid, status_id: st, who, image, image_ok: false, t: Date.now(), created_at: new Date().toISOString() });
}
async function pendingPhotos() {
  if (pg) return (await pg.query('SELECT id, point_id, status_id, image, created_at FROM mad_checkins WHERE image IS NOT NULL AND NOT image_ok ORDER BY id DESC LIMIT 200')).rows;
  return mem.checks.filter(c => c.image && !c.image_ok).reverse();
}
async function setPhoto(id, ok) { // duyệt (đưa vào bộ ảnh của điểm) hoặc bỏ ảnh check-in
  const c = pg ? (await pg.query('SELECT id, point_id, image FROM mad_checkins WHERE id = $1 AND image IS NOT NULL AND NOT image_ok', [id])).rows[0] : mem.checks.find(x => x.id === id && x.image && !x.image_ok);
  if (!c) return false;
  if (ok) {
    const r = await one(c.point_id);
    if (r) await update(r.id, r.status, { ...r.data, images: [...(r.data.images || []), c.image] });
    if (pg) await pg.query('UPDATE mad_checkins SET image_ok = true WHERE id = $1', [id]); else c.image_ok = true;
  } else {
    await delFiles([ownFile(c.image)]);
    if (pg) await pg.query('UPDATE mad_checkins SET image = NULL WHERE id = $1', [id]); else c.image = null;
  }
  return true;
}

// ---------- tiện ích ----------
const iso = d => (d instanceof Date ? d.toISOString() : String(d));
const pub = r => { const o = { id: r.id, created_at: iso(r.created_at) }; for (const k of FIELDS) o[k] = r.data[k] ?? null; return o; };
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, '').trim().slice(0, n);
const isDate = s => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? String(s) : null);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slugify = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'diem-hoa';
const vnDay = off => new Date(Date.now() + 7 * 3600e3 + (off || 0) * 864e5).toISOString().slice(0, 10); // ngày theo giờ Việt Nam
const dmy = s => (s ? s.split('-').reverse().join('/') : '');
function km(a, b, c, d) { const r = x => x * Math.PI / 180, h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); }
function jpeg(u) { const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(u)), buf = m && Buffer.from(m[1], 'base64'); return buf && buf.length >= 100 && buf.length <= 2.5e6 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? buf : null; }
async function saveJpeg(buf) { const n = 'u' + Date.now().toString(36) + crypto.randomBytes(6).toString('hex') + '.jpg'; await putFile(n, buf); return '/maianhdao/u/' + n; }
// Tình trạng hiển thị của một điểm: [tên, mã, màu]. Cùng quy tắc với oc-shim.js ở trình duyệt.
function state(d, created) {
  const t = vnDay(), y = +t.slice(0, 4) - (t.slice(5) >= '10-01' ? 0 : 1);
  // Mùa hoa tính từ 1/10: thông tin còn từ mùa trước thì chờ mùa mới
  if (d.status_id !== 11 && !(d.bloom_to && d.bloom_to >= t) && !(d.bloom_from && d.bloom_from > t) && new Date(d.checked_at || created) < new Date(y + '-10-01T00:00:00+07:00')) return ['Chờ mùa hoa mới', 'cho-mua-moi', '#8a6daa'];
  if (d.bloom_to && d.bloom_to < t) return ['Đã tàn', 'da-tan', '#A1887F'];
  if (d.bloom_from && d.bloom_from > t) return ST[11];
  if (d.status_id !== 11 && !d.bloom_to && Date.now() - new Date(d.checked_at || created).getTime() > 45 * 864e5) return ['Chờ cập nhật', 'cho-cap-nhat', '#9E9E9E'];
  return ST[d.status_id] || ST[8];
}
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

// ---------- du khách gửi điểm mới ----------
async function submit(req, res, ip) {
  const fail = (m, c) => json(res, c || 400, { success: false, message: m });
  if (limited('s:' + ip, 5, 3600e3)) return fail('Bạn gửi hơi nhiều, vui lòng thử lại sau.', 429);
  let b; try { b = JSON.parse(await raw(req, 14e6)); } catch (e) { return fail('Dữ liệu không hợp lệ.'); }
  const f = pointFields(b || {}, [8, 9, 10]);
  if (typeof f === 'string') return fail(f);
  const bufs = (Array.isArray(b.images) ? b.images.slice(0, 6) : []).map(jpeg);
  if (!bufs.length) return fail('Vui lòng gửi ít nhất 1 ảnh.');
  if (bufs.some(x => !x)) return fail('Ảnh không hợp lệ.');
  f.images = [];
  for (const buf of bufs) f.images.push(await saveJpeg(buf));
  f.submitted_email = clean(b.submitted_email, 150); f.submitted_phone = clean(b.submitted_phone, 30);
  await insert('pending', f);
  return json(res, 200, { success: true });
}

// ---------- check-in tại điểm có sẵn: khách đứng gần điểm báo tình trạng hoa hôm nay ----------
// status: 8 nhiều, 9 vừa, 10 ít, 11 chưa nở, 12 đã tàn. Tình trạng đổi ngay; ảnh kèm theo chờ quản trị duyệt.
async function checkin(req, res, ip) {
  const fail = (m, c) => json(res, c || 400, { success: false, message: m });
  let b; try { b = JSON.parse(await raw(req, 4e6)) || {}; } catch (e) { return fail('Dữ liệu không hợp lệ.'); }
  const r = await one(parseInt(b.id, 10)), st = Number(b.status), lat = Number(b.lat), lng = Number(b.lng);
  if (!r || r.status !== 'approved') return fail('Không thấy điểm hoa này.', 404);
  if (![8, 9, 10, 11, 12].includes(st)) return fail('Vui lòng chọn tình trạng hoa.');
  if (b.lat == null || b.lng == null || !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180) || km(lat, lng, r.data.lat, r.data.lng) > 0.5) return fail('Bạn cần ở gần điểm hoa (trong khoảng 500 m) để check-in.');
  const who = crypto.createHash('sha256').update('mad|' + ip).digest('hex').slice(0, 24);
  if (await recentCheck(r.id, who)) return fail('Bạn đã check-in điểm này rồi, hẹn bạn lần sau nhé.', 429);
  if (limited('c:' + ip, 20, 86400e3)) return fail('Bạn check-in hơi nhiều, vui lòng thử lại sau.', 429);
  let image = null;
  if (b.image) { const buf = jpeg(b.image); if (!buf) return fail('Ảnh không hợp lệ.'); image = await saveJpeg(buf); }
  const d = { ...r.data, checked_at: new Date().toISOString(), checkins: (r.data.checkins || 0) + 1 };
  if (st === 12) d.bloom_to = vnDay(-1);
  else if (st === 11) { d.status_id = 11; d.bloom_from = null; d.bloom_to = null; }
  else { d.status_id = st; if (d.bloom_to && d.bloom_to < vnDay()) d.bloom_to = null; if (!d.bloom_from || d.bloom_from < vnDay(-120)) d.bloom_from = vnDay(); }
  await update(r.id, r.status, d);
  await addCheck(r.id, st, who, image);
  return json(res, 200, { success: true, point: pub({ ...r, data: d }) });
}

// ---------- quản trị ----------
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
  if (pn === '/api/mad/admin/points' && !post) {
    const all = await rows(false), title = new Map(all.map(r => [r.id, r.data.title]));
    return json(res, 200, { ok: true, points: all.map(r => ({ ...pub(r), status: r.status, submitted_email: r.data.submitted_email || '', submitted_phone: r.data.submitted_phone || '' })),
      photos: (await pendingPhotos()).map(c => ({ id: c.id, point_id: c.point_id, title: title.get(c.point_id) || '', image: c.image, status_id: c.status_id, created_at: iso(c.created_at) })) });
  }
  if (pn === '/api/mad/admin/save' && post) {
    const b = await body(), r = await one(parseInt(b.id, 10));
    if (!r) return json(res, 404, { ok: false, error: 'Không thấy điểm này.' });
    const f = pointFields(b, [8, 9, 10, 11]);
    if (typeof f === 'string') return json(res, 400, { ok: false, error: f });
    const status = ['approved', 'pending', 'hidden'].includes(b.status) ? b.status : r.status;
    await update(r.id, status, { ...r.data, ...f, checked_at: new Date().toISOString() });
    return json(res, 200, { ok: true });
  }
  if (pn === '/api/mad/admin/delete' && post) { const b = await body(); await remove(parseInt(b.id, 10)); return json(res, 200, { ok: true }); }
  if (pn === '/api/mad/admin/photo' && post) { const b = await body(); return json(res, 200, { ok: await setPhoto(parseInt(b.id, 10), b.ok === true) }); }
  if (pn === '/api/mad/admin/new-season' && post) { // mùa mới: mọi điểm về "Chưa nở", xoá ngày nở/tàn
    let n = 0;
    for (const r of await rows(false)) { await update(r.id, r.status, { ...r.data, status_id: 11, bloom_from: null, bloom_to: null }); n++; }
    return json(res, 200, { ok: true, n });
  }
  return json(res, 404, { ok: false, error: 'Không có chức năng này.' });
}

// ---------- trang riêng từng điểm hoa (cho Google và để chia sẻ) ----------
// Khung trang (đầu, chân, menu của blog) do gen.py dựng sẵn ở maianhdao/shell.html với các mốc %%TITLE%%…
function shell(root) {
  const f = path.join(root, 'maianhdao', 'shell.html');
  try { const m = fs.statSync(f).mtimeMs; if (!shellC || shellC.m !== m) shellC = { m, h: fs.readFileSync(f, 'utf8') }; return shellC.h; } catch (e) { return null; }
}
function html(res, code, root, o) {
  const h = shell(root);
  if (!h) { res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '60' }); return res.end('Trang đang được cập nhật, vui lòng thử lại sau.'); }
  res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(h.replace(/%%(TITLE|DESC|PATH|IMAGE|HEAD|BODY)%%/g, (_, k) => o[k] ?? ''));
}
const pagePath = r => `/diem-hoa/${r.id}-${slugify(r.data.title)}/`;
const badge = s => `<span class="tag" style="color:${s[1] === 'it' ? '#d81b60' : s[2]}">● ${esc(s[0])}</span>`;
const abs = u => (String(u).startsWith('/') ? BASE + u : u);
function cardHtml(r) {
  const d = r.data, s = state(d, r.created_at), img = (d.images || [])[0];
  return `<article class="card">${img ? `<a class="card-img" href="${pagePath(r)}" tabindex="-1" aria-hidden="true"><img src="${esc(img)}" alt="${esc(d.title)}" loading="lazy" decoding="async" width="800" height="500"></a>` : ''}<div class="card-body">${badge(s)}<h3 class="card-title"><a href="${pagePath(r)}">${esc(d.title)}</a></h3><p class="meta">${esc(d.address || '')} · ${d.tree_count || 1} cây</p></div></article>`;
}
async function pointPage(res, root, r) {
  const d = r.data, s = state(d, r.created_at), p = pagePath(r), imgs = d.images || [];
  const name = /mai anh đào/i.test(d.title) ? d.title : 'Mai anh đào ' + d.title;
  const title = `${name} - điểm ngắm mai anh đào Đà Lạt`;
  const desc = clean(`${s[0]}. ${d.address || ''}. ${d.description || ''} Xem ảnh, tình trạng hoa và chỉ đường.`, 300).replace(/\s+/g, ' ').slice(0, 158);
  const near = (await rows(true)).filter(x => x.id !== r.id).map(x => [km(d.lat, d.lng, x.data.lat, x.data.lng), x]).sort((a, b) => a[0] - b[0]).slice(0, 6);
  const upd = d.checked_at ? `cập nhật ${dmy(new Date(new Date(d.checked_at).getTime() + 7 * 3600e3).toISOString().slice(0, 10))}` : '';
  const ld = { '@context': 'https://schema.org', '@type': 'TouristAttraction', name, description: d.description || desc, url: BASE + p, image: imgs.map(abs), address: { '@type': 'PostalAddress', streetAddress: d.address || '', addressLocality: 'Đà Lạt', addressRegion: 'Lâm Đồng', addressCountry: 'VN' }, geo: { '@type': 'GeoCoordinates', latitude: d.lat, longitude: d.lng }, isAccessibleForFree: true };
  const bc = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Trang chủ', '/'], ['Điểm ngắm mai anh đào', '/diem-hoa/'], [d.title, p]].map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x[0], item: BASE + x[1] })) };
  const body = `<article class="post wrap-narrow">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Trang chủ</a> › <a href="/diem-hoa/">Điểm ngắm mai anh đào</a> › <span>${esc(d.title)}</span></nav>
<header class="post-head">${badge(s)}<h1>${esc(name)}</h1><p class="meta">${esc(d.address || '')} · ${d.tree_count || 1} cây${d.checkins ? ` · ${d.checkins} lượt check-in` : ''}${upd ? ' · ' + upd : ''}</p></header>
${imgs[0] ? `<figure class="hero"><img src="${esc(imgs[0])}" alt="${esc(name)}" fetchpriority="high"></figure>` : ''}
<div class="content">
${d.description ? `<p>${esc(d.description)}</p>` : ''}
<p><a class="cta" href="/festivalhoamaianhdao/?diem=${r.id}">Xem trên bản đồ và check-in</a> &nbsp; <a href="https://www.google.com/maps/dir/?api=1&amp;destination=${d.lat},${d.lng}" rel="noopener" target="_blank">Chỉ đường bằng Google Maps →</a></p>
<h2>Thông tin điểm hoa</h2>
<ul><li><strong>Tình trạng:</strong> ${esc(s[0])}${s[1] === 'cho-cap-nhat' || s[1] === 'cho-mua-moi' ? ' (chưa có ai báo tình trạng gần đây; bạn ghé thì check-in giúp nhé)' : ''}</li><li><strong>Địa chỉ:</strong> ${esc(d.address || '')}</li><li><strong>Số lượng cây:</strong> khoảng ${d.tree_count || 1} cây</li>${d.bloom_from ? `<li><strong>Bắt đầu nở:</strong> ${dmy(d.bloom_from)}</li>` : ''}${d.bloom_to ? `<li><strong>${d.bloom_to < vnDay() ? 'Đã tàn từ' : 'Dự kiến tàn'}:</strong> ${dmy(d.bloom_to)}</li>` : ''}<li><strong>Toạ độ:</strong> ${Number(d.lat).toFixed(6)}, ${Number(d.lng).toFixed(6)}</li></ul>
${imgs.length > 1 ? `<h2>Hình ảnh</h2>${imgs.slice(1).map((u, i) => `<img src="${esc(u)}" alt="${esc(name)} - ảnh ${i + 2}" loading="lazy" decoding="async">`).join('\n')}` : ''}
${near.length ? `<h2>Điểm hoa gần đây</h2><ul>${near.map(([k, x]) => `<li><a href="${pagePath(x)}">${esc(x.data.title)}</a> (${k < 1 ? Math.round(k * 1000) + ' m' : k.toFixed(1).replace('.', ',') + ' km'}) · ${esc(state(x.data, x.created_at)[0])}</li>`).join('')}</ul>` : ''}
</div></article>`;
  return html(res, 200, root, { TITLE: esc(title), DESC: esc(desc), PATH: p, IMAGE: esc(abs(imgs[0] || '/maianhdao/assets/images/meta-image-v3.jpg')), HEAD: `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script><script type="application/ld+json">${JSON.stringify(bc).replace(/</g, '\\u003c')}</script>`, BODY: body });
}
async function indexPage(res, root) {
  const all = await rows(true), groups = [['Đang nở', ['nhieu', 'vua', 'it']], ['Chưa nở', ['chua-no']], ['Chờ mùa hoa mới', ['cho-mua-moi']], ['Chờ cập nhật', ['cho-cap-nhat']], ['Đã tàn', ['da-tan']]];
  const by = {}; for (const r of all) (by[state(r.data, r.created_at)[1]] ||= []).push(r);
  let body = `<section class="wrap list-head"><nav class="crumbs" aria-label="Breadcrumb" style="padding-top:0"><a href="/">Trang chủ</a> › <span>Điểm ngắm mai anh đào</span></nav><h1>Điểm ngắm mai anh đào Đà Lạt</h1><p>${all.length} điểm hoa mai anh đào ở Đà Lạt, có ảnh, địa chỉ, chỉ đường và tình trạng hoa do người dân, du khách cập nhật. Xem tất cả trên <a href="/festivalhoamaianhdao/">bản đồ mai anh đào</a>.</p></section>`;
  for (const [label, keys] of groups) { const list = keys.flatMap(k => by[k] || []); if (list.length) body += `<section class="wrap"><h2 class="sec">${label} (${list.length})</h2><div class="grid">${list.map(cardHtml).join('')}</div></section>`; }
  return html(res, 200, root, { TITLE: 'Điểm ngắm mai anh đào Đà Lạt - danh sách, tình trạng hoa, chỉ đường', DESC: esc(`Danh sách ${all.length} điểm ngắm mai anh đào ở Đà Lạt: điểm đang nở, chưa nở, đã tàn; mỗi điểm có ảnh, địa chỉ và chỉ đường.`), PATH: '/diem-hoa/', IMAGE: BASE + '/maianhdao/assets/images/meta-image-v3.jpg', HEAD: '', BODY: body });
}
async function sitemap(res) {
  const all = await rows(true);
  const x = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', `<url><loc>${BASE}/diem-hoa/</loc></url>`];
  for (const r of all) x.push(`<url><loc>${BASE}${pagePath(r)}</loc><lastmod>${iso(r.updated_at || r.created_at).slice(0, 19)}+00:00</lastmod></url>`);
  x.push('</urlset>');
  res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }); res.end(x.join('\n'));
}
function gone(res, root) {
  let h = null; try { h = fs.readFileSync(path.join(root, '404.html')); } catch (e) {}
  res.writeHead(404, { 'Content-Type': h ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' }); res.end(h || 'Không tìm thấy trang.');
}

const owns = pn => pn.startsWith('/api/mad/') || pn.startsWith('/maianhdao/u/') || pn === '/diem-hoa' || pn.startsWith('/diem-hoa/') || pn === '/sitemap-hoa.xml';

async function handle(req, res, u, ctx) {
  const pn = u.pathname, ip = ctx.ip, get = req.method === 'GET' || req.method === 'HEAD';
  try {
    await ensure(ctx.root);
    if (pn.startsWith('/maianhdao/u/')) {
      const n = ownFile(pn), buf = n && get ? await getFile(n) : null;
      if (!buf) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Không tìm thấy.'); }
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
      return res.end(req.method === 'HEAD' ? undefined : buf);
    }
    if (pn === '/sitemap-hoa.xml' || pn === '/diem-hoa' || pn.startsWith('/diem-hoa/')) {
      if (!get) { res.writeHead(405); return res.end(); }
      if (pn === '/sitemap-hoa.xml') return await sitemap(res);
      if (pn === '/diem-hoa') { res.writeHead(301, { Location: '/diem-hoa/' }); return res.end(); }
      if (pn === '/diem-hoa/') return await indexPage(res, ctx.root);
      const m = /^\/diem-hoa\/(\d{1,9})(?:-[a-z0-9-]*)?\/?$/.exec(pn), r = m ? await one(parseInt(m[1], 10)) : null;
      if (!r || r.status !== 'approved') return gone(res, ctx.root);
      if (pn !== pagePath(r)) { res.writeHead(301, { Location: pagePath(r) }); return res.end(); }
      return await pointPage(res, ctx.root, r);
    }
    if (pn === '/api/mad/points' && req.method === 'GET') return json(res, 200, { success: true, points: (await rows(true)).map(pub) }, { 'Cache-Control': 'no-cache' });
    if (pn === '/api/mad/stats' && req.method === 'GET') { // chỉ là con số, để tác vụ nhắc việc đọc
      const all = await rows(false);
      return json(res, 200, { pending: all.filter(r => r.status === 'pending').length, photos: (await pendingPhotos()).length, approved: all.filter(r => r.status === 'approved').length });
    }
    if (pn === '/api/mad/submit' && req.method === 'POST') return await submit(req, res, ip);
    if (pn === '/api/mad/checkin' && req.method === 'POST') return await checkin(req, res, ip);
    if (pn.startsWith('/api/mad/admin/')) return await adminApi(req, res, pn, ip, ctx);
    return json(res, 404, { success: false, message: 'Không có chức năng này.' });
  } catch (e) {
    console.error('maianhdao:', e.message);
    if (!res.headersSent) json(res, 500, { success: false, ok: false, message: 'Lỗi máy chủ, vui lòng thử lại.', error: 'Lỗi máy chủ, vui lòng thử lại.' });
  }
}

module.exports = { init, owns, handle };
