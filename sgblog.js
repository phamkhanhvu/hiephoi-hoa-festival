// Trang quản trị blog (/quan-tri/) cho các site blog tĩnh: nhân viên đăng nhập, soạn bài, tải ảnh, bấm đăng là lên web.
// Dùng cho sensegroup.vn (sense.js) và dalatnganhoa.com (blogs.js); mỗi site một bản tạo bằng create({ src, db, domain, brand, icon }).
// Bài đăng từ đây lưu trong PostgreSQL (bảng <db>_posts, ảnh trong <db>_media; sensegroup.vn là sgblog_*), không nằm trong nhánh nội dung.
// Tài khoản người đăng bài (kv "sgblog-users") và liên kết mời dùng chung cho mọi site.
// Mỗi khi có thay đổi, máy chủ dựng lại blog bằng sgblog-gen.js (cùng đầu ra với _tools/gen.py) và giữ trong bộ nhớ
// những trang khác so với nhánh (bài mới, /blog/, chuyên mục, sitemap, RSS, khối bài mới ở trang chủ). sense.js hỏi lookup() trước khi phát file tĩnh.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const gen = require('./sgblog-gen');

function create(O) {
const q = sql => sql.replace(/sgblog_(posts|media)/g, O.db + '_$1'); // tên bảng theo site
let pg = null, schema = null;
const mem = { posts: new Map(), media: new Map() }; // chạy thử ở máy khi không có DATABASE_URL
let ver = 1;                      // tăng mỗi lần dữ liệu đổi
let cur = null;                   // { key, files: Map, gone: Set, build, nextAt }
let building = null, failed = null;
let mediaDims = null;             // tên ảnh -> [w, h]
const fails = new Map();          // giới hạn đăng nhập sai theo IP
const ADMIN_HTML = fs.readFileSync(path.join(__dirname, 'sgblog-admin.html'), 'utf8').replace(/__BRAND__/g, O.brand).replace(/__DOMAIN__/g, O.domain).replace(/__ICON__/g, O.icon);
const RESERVED = new Set(['quan-tri', 'blog', 'blog-media', 'blog-assets', 'category', 'tim-kiem', 'pos', 'photo', 'hooks', 'wp-content', 'wp-json', 'wp-admin', 'wp-includes', 'covers', 'page', 'feed', 'api', 'dat-lai-mat-khau', 'index.html', 'sitemap.xml', 'feed.xml', 'robots.txt', 'search.json', '404.html']);

function init(pool) { pg = pool || null; }
async function ensure() {
  if (pg && !schema) schema = (async () => {
    await pg.query(q('CREATE TABLE IF NOT EXISTS sgblog_posts (url TEXT PRIMARY KEY, data JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())'));
    await pg.query(q('CREATE TABLE IF NOT EXISTS sgblog_media (name TEXT PRIMARY KEY, ct TEXT NOT NULL, w INT NOT NULL, h INT NOT NULL, uploader TEXT, data BYTEA NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())'));
  })().catch(e => { schema = null; throw e; });
  if (schema) await schema;
}

// ---------- lưu trữ ----------
async function dbPosts() { await ensure(); return pg ? (await pg.query(q('SELECT data FROM sgblog_posts'))).rows.map(r => r.data) : [...mem.posts.values()].map(p => JSON.parse(JSON.stringify(p))); }
async function dbPost(url) { await ensure(); if (pg) { const r = await pg.query(q('SELECT data FROM sgblog_posts WHERE url = $1'), [url]); return r.rows.length ? r.rows[0].data : null; } return mem.posts.has(url) ? JSON.parse(JSON.stringify(mem.posts.get(url))) : null; }
async function dbPut(p) { await ensure(); if (pg) await pg.query(q('INSERT INTO sgblog_posts (url, data) VALUES ($1, $2) ON CONFLICT (url) DO UPDATE SET data = EXCLUDED.data, updated_at = now()'), [p.url, JSON.stringify(p)]); else mem.posts.set(p.url, p); ver++; }
async function dbDel(url) { await ensure(); if (pg) await pg.query(q('DELETE FROM sgblog_posts WHERE url = $1'), [url]); else mem.posts.delete(url); ver++; }
async function dims() {
  if (mediaDims) return mediaDims;
  await ensure();
  const m = new Map();
  if (pg) for (const r of (await pg.query(q('SELECT name, w, h FROM sgblog_media'))).rows) m.set(r.name, [r.w, r.h]);
  else for (const [n, f] of mem.media) m.set(n, [f.w, f.h]);
  return (mediaDims = m);
}
async function mediaPut(name, ct, w, h, by, data) {
  await ensure();
  if (pg) await pg.query(q('INSERT INTO sgblog_media (name, ct, w, h, uploader, data) VALUES ($1, $2, $3, $4, $5, $6)'), [name, ct, w, h, by, data]); else mem.media.set(name, { ct, w, h, data });
  (await dims()).set(name, [w, h]);
}
async function mediaGet(name) {
  await ensure();
  if (pg) { const r = await pg.query(q('SELECT ct, data FROM sgblog_media WHERE name = $1'), [name]); return r.rows[0] || null; }
  return mem.media.get(name) || null;
}

// ---------- dựng blog và phần khác biệt so với nhánh ----------
const srcSha = ctx => { try { return fs.readFileSync(path.join(ctx.srcDir(O.src), '..', 'sha'), 'utf8').trim(); } catch (e) { return ''; } };
const mediaUrlName = u => { const m = /^\/blog-media\/([a-z0-9]{6,40}\.(?:jpg|png|webp|gif))$/.exec(String(u || '')); return m ? m[1] : null; };
async function current(ctx, force) {
  if (!ctx.srcReady(O.src)) return null;
  const key = srcSha(ctx) + ':' + ver;
  if (cur && cur.key === key && !(cur.nextAt && Date.now() >= cur.nextAt) && !force) return cur;
  if (building) { await building.catch(() => {}); return cur; }
  if (failed && failed.key === key && Date.now() - failed.t < 60e3 && !force) return cur; // dựng lỗi: không thử lại liên tục
  building = (async () => {
    const root = ctx.srcDir(O.src), recs = await dbPosts(), d = await dims(), now = Date.now();
    const b = gen.build({ root, now, extra: recs.filter(p => !p.hidden), hidden: recs.filter(p => p.hidden).map(p => p.url), mediaSize: u => { const n = mediaUrlName(u); return n ? d.get(n) || null : null; } });
    const files = new Map(), gone = new Set(b.removed);
    if (recs.length) for (const [rel, c] of b.files) { let old = null; try { old = fs.readFileSync(path.join(root, rel), 'utf8'); } catch (e) {} if (old !== c) files.set(rel, c); }
    const future = recs.filter(p => !p.hidden && !p.draft).map(p => gen.parseDate(p.date).ts - 300e3).filter(t => t > now);
    cur = { key, files, gone: recs.length ? gone : new Set(), build: b, recs, nextAt: future.length ? Math.min(...future) + 1000 : 0 };
    return cur;
  })();
  try { const r = await building; failed = null; return r; } catch (e) { failed = { key, t: Date.now() }; throw e; } finally { building = null; }
}
// sense.js gọi trước khi phát file tĩnh. Trả về null nếu không có gì đè lên nhánh.
const TYPES = { '.html': 'text/html; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
async function lookup(ctx, rel) {
  let c; try { c = await current(ctx); } catch (e) { console.error('sgblog', e); c = cur; }
  if (!c || (!c.files.size && !c.gone.size)) return null;
  rel = rel.replace(/\\/g, '/');
  if (rel.startsWith('_')) return null;
  const key = rel === '' || rel.endsWith('/') ? rel + 'index.html' : rel;
  if (c.files.has(key)) return { body: c.files.get(key), type: TYPES[path.extname(key)] || 'application/octet-stream' };
  if (c.gone.has(key)) return { gone: true };
  if (!path.extname(rel) && (c.files.has(rel + '/index.html'))) return { slash: true };
  if (!path.extname(rel) && c.gone.has(rel + '/index.html')) return { gone: true };
  return null;
}
function page404(ctx) { return cur && cur.files.get('404.html') || null; }

// ---------- tiện ích ----------
const json = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(JSON.stringify(o)); };
const bad = (res, msg, code = 400) => json(res, code, { ok: false, error: msg });
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const b64u = b => Buffer.from(b).toString('base64url');
const clean = (v, max) => Array.from(String(v == null ? '' : v).replace(/[\x00-\x1F\x7F]+/g, ' ').trim()).slice(0, max).join('');
function readRaw(req, max) {
  return new Promise((ok, no) => {
    let n = 0; const ch = [];
    req.on('data', c => { n += c.length; if (n > max) { no(Object.assign(new Error('Dữ liệu quá lớn.'), { code: 413 })); req.destroy(); } else ch.push(c); });
    req.on('end', () => ok(Buffer.concat(ch))); req.on('error', no);
  });
}
const vnNow = (t = Date.now()) => new Date(t + 7 * 3600e3).toISOString().slice(0, 19);

// ---------- tài khoản và phiên ----------
// Quản trị: tài khoản admin chung của máy chủ (ctx.adminCheck). Biên tập viên: danh sách trong kv "sgblog-users", do quản trị tạo.
async function secret(ctx) { let s = await ctx.kvGet('sgblog-secret', null); if (!s || !s.k) { s = { k: crypto.randomBytes(32).toString('hex') }; await ctx.kvSet('sgblog-secret', s); } return s.k; }
const users = async ctx => (await ctx.kvGet('sgblog-users', [])) || [];
const hashPass = (pass, salt) => crypto.scryptSync(String(pass), Buffer.from(salt, 'hex'), 32).toString('hex');
async function sign(ctx, o) { const body = b64u(JSON.stringify(o)); return body + '.' + crypto.createHmac('sha256', await secret(ctx)).update(body).digest('base64url'); }
async function session(ctx, req) {
  const m = /(?:^|;\s*)sgb=([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)/.exec(req.headers.cookie || '');
  if (!m) return null;
  if (!safeEq(m[2], crypto.createHmac('sha256', await secret(ctx)).update(m[1]).digest('base64url'))) return null;
  let o; try { o = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')); } catch (e) { return null; }
  if (!o || !(o.exp > Date.now())) return null;
  if (o.r === 'editor') { const u = (await users(ctx)).find(x => x.user === o.u); if (!u || u.hash.slice(0, 12) !== o.k) return null; o.name = u.name || u.user; } else o.name = o.u;
  return o;
}
const cookie = (v, maxAge) => `sgb=${v}; Path=/quan-tri; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

// Liên kết mời (/quan-tri/moi#<mã>): người nhận tự đặt mật khẩu cho tài khoản đăng bài của mình, dùng được một lần.
// Trong mã chỉ có SHA-256 của mã bí mật (mã thật chỉ gửi riêng cho người nhận), hết hạn theo "until".
// Mời thêm người: tạo mã mới, thêm một dòng rồi push. Tên đăng nhập đã có thì liên kết đặt lại mật khẩu của người đó.
const INVITES = [
  { user: 'nhung', name: 'Chế Mỹ Nhung', hash: '89148450566bde372b1d780ee057761de5c06ab900fae931e3a2e4af87cfbbea', until: '2027-01-02T23:59:59+07:00' },
];
const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');

// ---------- làm sạch HTML bài viết ----------
const VOID = new Set(['br', 'hr', 'img']);
const ALLOW = new Set(['p', 'br', 'hr', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'a', 'img', 'strong', 'b', 'em', 'i', 'u', 's', 'blockquote', 'figure', 'figcaption', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'div', 'pre', 'code', 'sup', 'sub', 'iframe']);
const KILL = new Set(['script', 'style', 'object', 'embed', 'form', 'textarea', 'select', 'button', 'noscript', 'template', 'svg', 'math', 'head', 'title', 'meta', 'link', 'xml']);
const BLOCK = new Set(['p', 'h2', 'h3', 'h4', 'ul', 'ol', 'blockquote', 'table', 'figure', 'div', 'hr', 'pre']);
const ALIGN = new Set(['p', 'h2', 'h3', 'h4', 'div', 'figure', 'td', 'th']);
const attr = v => String(v).replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function attrs(s) { const o = {}; const re = /([a-zA-Z_:][-\w:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g; let m; while ((m = re.exec(s))) { const k = m[1].toLowerCase(); if (!(k in o)) o[k] = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : ''; } return o; }
const okHref = h => /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(h.trim());
const okSrc = h => /^(https:\/\/|\/(?!\/))/i.test(h.trim());
function sanitize(html) {
  html = String(html || '').replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '').replace(/<![^>]*>/g, '').replace(/<\?[^>]*>/g, '');
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let out = '', last = 0, m, skip = null; const stack = [];
  const text = t => { if (!skip) out += t.replace(/</g, '&lt;'); };
  while ((m = re.exec(html))) {
    text(html.slice(last, m.index)); last = re.lastIndex;
    let name = m[2].toLowerCase(); const close = m[1] === '/';
    if (skip) { if (close && name === skip) skip = null; continue; }
    if (KILL.has(name)) { if (!close && !/\/\s*$/.test(m[3])) skip = name; continue; }
    if (name === 'h1') name = 'h2'; if (name === 'h5' || name === 'h6') name = 'h4';
    if (name === 'strike' || name === 'del') name = 's';
    if (!ALLOW.has(name)) continue;
    if (close) {
      if (VOID.has(name)) continue;
      const i = stack.lastIndexOf(name); if (i < 0) continue;
      while (stack.length > i) out += `</${stack.pop()}>`;
      continue;
    }
    if (name === 'li') { const i = stack.lastIndexOf('li'), l = Math.max(stack.lastIndexOf('ul'), stack.lastIndexOf('ol')); if (i > l) while (stack.length > i) out += `</${stack.pop()}>`; }
    if (BLOCK.has(name) && stack[stack.length - 1] === 'p') out += `</${stack.pop()}>`;
    const a = attrs(m[3]); let s = '';
    if (name === 'a') { if (a.href === undefined || !okHref(a.href)) continue; s += ` href="${attr(a.href.trim())}"`; if (a.title) s += ` title="${attr(a.title)}"`; }
    else if (name === 'img') { if (a.src === undefined || !okSrc(a.src)) continue; s += ` src="${attr(a.src.trim())}"`; if (a.alt) s += ` alt="${attr(a.alt)}"`; }
    else if (name === 'iframe') {
      const y = /^https:\/\/www\.youtube(?:-nocookie)?\.com\/embed\/([\w-]{6,20})/.exec(a.src || '');
      if (!y) { skip = 'iframe'; continue; }
      out += `<iframe src="https://www.youtube-nocookie.com/embed/${y[1]}" title="Video YouTube" loading="lazy" allowfullscreen style="width:100%;aspect-ratio:16/9;height:auto;border:0"></iframe>`; skip = 'iframe'; continue;
    } else if (name === 'td' || name === 'th') { for (const k of ['colspan', 'rowspan']) if (/^\d{1,2}$/.test(a[k] || '')) s += ` ${k}="${a[k]}"`; }
    if (ALIGN.has(name)) { const al = /text-align\s*:\s*(center|right)/i.exec(a.style || ''); if (al) s += ` style="text-align:${al[1].toLowerCase()}"`; }
    out += `<${name}${s}>`;
    if (!VOID.has(name)) stack.push(name);
  }
  text(html.slice(last));
  while (stack.length) out += `</${stack.pop()}>`;
  return out.replace(/<(p|div|h2|h3|h4|li|blockquote)>(?:\s|&nbsp;|<br>)*<\/\1>/g, '').replace(/\n{3,}/g, '\n\n').trim();
}

// ---------- API ----------
const postStatus = (p, now) => p.hidden ? 'hidden' : p.draft ? 'draft' : gen.parseDate(p.date).ts > now + 300e3 ? 'scheduled' : 'published';
const permaUrl = (cfg, date, slug) => { const d = gen.parseDate(date), z = n => String(n).padStart(2, '0'); return ((cfg && cfg.permalink) || '/{y}/{m}/{d}/{slug}/').replace('{y}', d.y).replace('{m}', z(d.mo)).replace('{d}', z(d.d)).replace('{slug}', slug); };
function sitePost(ctx, url, cfg) { // bài gốc trong nhánh (đọc từ _posts); bài không ghi url thì tính theo permalink của site, như bộ dựng
  const dir = path.join(ctx.srcDir(O.src), '_posts');
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) { if (!f.endsWith('.json')) continue; try { const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); if ((p.url || permaUrl(cfg, p.date, p.slug || gen.slugify(p.title || ''))) === url) return p; } catch (e) {} }
  return null;
}
async function api(req, res, u, ctx, action) {
  const post = req.method === 'POST';
  if (post && req.headers['x-requested-with'] !== 'sgb') return bad(res, 'Yêu cầu không hợp lệ.', 403);
  const body = async (max = 2e6) => { const raw = await readRaw(req, max); try { const j = JSON.parse(raw.toString('utf8') || '{}'); return j && typeof j === 'object' ? j : {}; } catch (e) { return {}; } };
  const ip = ctx.clientIp(req), now = Date.now();

  if (action === 'login' && post) {
    const f = fails.get(ip); if (f && now - f.t > 900e3) fails.delete(ip);
    if ((fails.get(ip)?.n || 0) >= 8) return bad(res, 'Sai quá nhiều lần. Vui lòng thử lại sau 15 phút.', 429);
    const b = await body(), user = String(b.user ?? '').trim(), pass = String(b.pass ?? '');
    let tok = null;
    const ed = (await users(ctx)).find(x => x.user === user);
    if (ed && safeEq(ed.hash, hashPass(pass, ed.salt))) tok = { u: ed.user, r: 'editor', k: ed.hash.slice(0, 12) };
    else if (user && pass && await ctx.adminCheck(user, pass)) tok = { u: user, r: 'admin' };
    if (!tok) { const c = fails.get(ip) || { n: 0, t: now }; c.n++; fails.set(ip, c); await new Promise(r => setTimeout(r, 600)); return bad(res, 'Sai tên đăng nhập hoặc mật khẩu.', 401); }
    fails.delete(ip);
    tok.exp = now + 14 * 86400e3;
    res.setHeader('Set-Cookie', cookie(await sign(ctx, tok), 14 * 86400));
    return json(res, 200, { ok: true });
  }
  if (action === 'logout' && post) { res.setHeader('Set-Cookie', cookie('x', 0)); return json(res, 200, { ok: true }); }
  if ((action === 'invite-check' || action === 'invite') && post) {
    const f = fails.get(ip); if (f && now - f.t > 900e3) fails.delete(ip);
    if ((fails.get(ip)?.n || 0) >= 8) return bad(res, 'Thử quá nhiều lần. Vui lòng thử lại sau 15 phút.', 429);
    const b = await body(), tok = String(b.t ?? '');
    const h = /^[A-Za-z0-9_-]{30,100}$/.test(tok) ? sha256(tok) : '';
    const inv = h ? INVITES.find(x => safeEq(x.hash, h)) : null;
    if (!inv) { const c = fails.get(ip) || { n: 0, t: now }; c.n++; fails.set(ip, c); await new Promise(r => setTimeout(r, 600)); return bad(res, 'Liên kết không đúng. Hãy mở lại đúng liên kết đã được gửi cho bạn.', 403); }
    if (!(now <= Date.parse(inv.until))) return bad(res, 'Liên kết đã hết hạn. Hãy xin liên kết mới.', 410);
    const used = (await ctx.kvGet('sgblog-invites-used', [])) || [];
    if (used.includes(inv.hash)) return bad(res, 'Liên kết này đã được dùng. Hãy đăng nhập bằng mật khẩu đã đặt.', 410);
    if (action === 'invite-check') return json(res, 200, { ok: true, user: inv.user, name: inv.name });
    const pass = String(b.pass ?? '');
    if (pass.length < 8) return bad(res, 'Mật khẩu tối thiểu 8 ký tự.');
    if (pass.length > 200) return bad(res, 'Mật khẩu quá dài.');
    if (pass.toLowerCase() === inv.user) return bad(res, 'Mật khẩu không được trùng tên đăng nhập.');
    const list = await users(ctx);
    let rec = list.find(x => x.user === inv.user);
    if (!rec) { rec = { user: inv.user, name: inv.name, created: vnNow(now).slice(0, 10) }; list.push(rec); }
    if (!rec.name) rec.name = inv.name;
    rec.salt = crypto.randomBytes(16).toString('hex'); rec.hash = hashPass(pass, rec.salt);
    await ctx.kvSet('sgblog-users', list);
    await ctx.kvSet('sgblog-invites-used', used.concat(inv.hash));
    res.setHeader('Set-Cookie', cookie(await sign(ctx, { u: rec.user, r: 'editor', k: rec.hash.slice(0, 12), exp: now + 14 * 86400e3 }), 14 * 86400));
    return json(res, 200, { ok: true, user: rec.user });
  }
  const ses = await session(ctx, req);
  if (action === 'state') {
    if (!ses) return json(res, 200, { ok: true, loggedIn: false });
    const c = await current(ctx);
    return json(res, 200, { ok: true, loggedIn: true, user: ses.u, name: ses.name, role: ses.r, ready: !!c, cats: c ? c.build.cfg.cats : {}, domain: c ? c.build.cfg.domain : O.domain, permalink: c ? c.build.cfg.permalink || '/{y}/{m}/{d}/{slug}/' : '/{slug}/' });
  }
  if (!ses) return bad(res, 'Cần đăng nhập.', 401);
  const c = await current(ctx);
  if (!c) return bad(res, 'Máy chủ đang tải dữ liệu, vui lòng thử lại sau ít giây.', 503);
  const cfg = c.build.cfg;

  if (action === 'posts') {
    const recs = c.recs, inDb = new Map(recs.map(p => [p.url, p]));
    const rows = c.build.posts.map(p => ({ url: p.url, title: p.title, date: p._d.iso, cat: p.cat[0], image: p.image, status: 'published', mine: inDb.has(p.url), by: (inDb.get(p.url) || {}).author || '' }));
    for (const p of recs) { const st = postStatus(p, now); if (st !== 'published') rows.push({ url: p.url, title: p.title, date: p.date, cat: (p.cat || [])[0] || '', image: p.image || '', status: st, mine: true, by: p.author || '' }); }
    rows.sort((a, b) => (a.status === 'published' ? 1 : 0) - (b.status === 'published' ? 1 : 0) || Date.parse(gen.parseDate(b.date).iso) - Date.parse(gen.parseDate(a.date).iso));
    return json(res, 200, { ok: true, posts: rows });
  }
  if (action === 'post') {
    const url = String(u.searchParams.get('url') || '');
    const p = (await dbPost(url)) || sitePost(ctx, url, cfg);
    if (!p) return bad(res, 'Không tìm thấy bài.', 404);
    // bài của nhánh không ghi ảnh đại diện (dùng ảnh bìa tự tạo /covers/...): đưa ảnh bìa đó vào ô ảnh để sửa bài không phải chọn lại
    const built = p.image ? null : c.build.posts.find(x => x.url === url), cover = built && /^\/covers\//.test(built.image || '') ? built.image : '';
    return json(res, 200, { ok: true, post: { url, title: p.title, html: p.html, cat: (p.cat || [])[0] || '', image: p.image || cover, imageAlt: p.imageAlt || '', desc: p.desc || '', seotitle: p.seotitle || '', kw: p.kw || '', date: p.date, status: postStatus(p, now) } });
  }
  if (action === 'save' && post) {
    const b = await body(3e6);
    const title = clean(b.title, 200); if (!title) return bad(res, 'Bài chưa có tiêu đề.');
    const html = sanitize(b.html); const draft = b.draft === true;
    if (!draft && gen.stripTags(html).length < 50) return bad(res, 'Nội dung bài còn quá ngắn để đăng.');
    const cat = String(b.cat || ''); if (!cfg.cats[cat]) return bad(res, 'Hãy chọn chuyên mục.');
    let image = String(b.image || '').trim(); if (image && !/^(https:\/\/|\/(?!\/))[^\s"<>]+$/.test(image)) return bad(res, 'Ảnh đại diện không hợp lệ.');
    if (!draft && !image) return bad(res, 'Hãy chọn ảnh đại diện trước khi đăng.');
    const root = ctx.srcDir(O.src), dated = /\{[ymd]\}/.test(cfg.permalink || '/{y}/{m}/{d}/{slug}/');
    const taken = async x => RESERVED.has(x.replace(/^\/|\/$/g, '')) || fs.existsSync(path.join(root, x)) || !!(await dbPost(x));
    let base = null, url = String(b.url || '');
    if (url) { base = (await dbPost(url)) || sitePost(ctx, url, cfg); if (!base) return bad(res, 'Không tìm thấy bài để sửa.', 404); }
    else { const slug = gen.slugify(clean(b.slug, 120) || title); if (!slug) return bad(res, 'Tiêu đề cần có chữ hoặc số.'); base = { slug, tags: [] }; }
    const wasLive = base.date && !base.draft && !base.hidden;
    let date = base.date || vnNow(now);
    if (b.date) { let d; try { d = gen.parseDate(String(b.date)); } catch (e) { return bad(res, 'Ngày đăng không hợp lệ.'); } date = d.iso.slice(0, 19); }
    else if (!wasLive || gen.parseDate(date).ts > now) date = vnNow(now); // nháp chuyển sang đăng, hoặc bỏ hẹn giờ: lấy giờ hiện tại
    // Đường dẫn: đặt khi tạo bài. Site có ngày trong đường dẫn: bài nháp chưa từng lên web (chưa có cờ live) thì đường dẫn đi theo ngày đăng;
    // bài đã từng đăng thì giữ nguyên đường dẫn dù gỡ về nháp rồi đăng lại.
    const oldUrl = url;
    if (!url || (dated && !wasLive && !base.live && !sitePost(ctx, url, cfg))) {
      const s0 = base.slug || gen.slugify(title); let slug = s0, nu = permaUrl(cfg, date, slug);
      if (nu !== oldUrl && await taken(nu)) { let n = 2; while (await taken(permaUrl(cfg, date, `${s0.slice(0, 76)}-${n}`))) n++; slug = `${s0.slice(0, 76)}-${n}`; nu = permaUrl(cfg, date, slug); }
      url = nu; base = { ...base, slug };
    }
    const p = { ...base, url, title, html, cat: [cat, cfg.cats[cat]], image, imageAlt: clean(b.imageAlt, 200), desc: clean(b.desc, 320), seotitle: clean(b.seotitle, 120), kw: clean(b.kw, 200), date, modified: wasLive ? vnNow(now) : date, draft, author: base.author || ses.name, editedBy: ses.name };
    if (!p.imageAlt) delete p.imageAlt; delete p.hidden; if (!draft) { delete p.draft; p.live = true; }
    await dbPut(p);
    if (oldUrl && oldUrl !== url) await dbDel(oldUrl); // nháp đổi ngày: bỏ bản ở đường dẫn cũ
    await current(ctx);
    return json(res, 200, { ok: true, url, status: postStatus(p, Date.now()) });
  }
  if (action === 'delete' && post) {
    const b = await body(), url = String(b.url || '');
    const rec = await dbPost(url), orig = sitePost(ctx, url, cfg);
    if (!rec && !orig) return bad(res, 'Không tìm thấy bài.', 404);
    if (orig) await dbPut({ url, hidden: true, title: orig.title, date: orig.date, cat: orig.cat, image: orig.image || '', author: (rec || {}).author || '', editedBy: ses.name }); // bài gốc của web: chỉ ẩn, khôi phục được
    else await dbDel(url);
    await current(ctx);
    return json(res, 200, { ok: true });
  }
  if (action === 'restore' && post) { // bỏ ẩn hoặc bỏ bản sửa, trả về bài gốc của web
    const b = await body(), url = String(b.url || '');
    if (!sitePost(ctx, url, cfg)) return bad(res, 'Bài này không có bản gốc để khôi phục.', 404);
    await dbDel(url); await current(ctx);
    return json(res, 200, { ok: true });
  }
  if (action === 'preview') {
    const url = String(u.searchParams.get('url') || ''), rec = await dbPost(url);
    if (!rec || rec.hidden) return bad(res, 'Không tìm thấy bài.', 404);
    const d = await dims(), recs = (await dbPosts()).filter(p => !p.hidden && p.url !== url);
    const b = gen.build({ root: ctx.srcDir(O.src), extra: recs.concat([{ ...rec, _preview: true }]), mediaSize: x => { const n = mediaUrlName(x); return n ? d.get(n) || null : null; } });
    const h = b.files.get(url.slice(1) + 'index.html');
    if (!h) return bad(res, 'Không dựng được bản xem trước.', 500);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    return res.end(h.replace('<body>', '<body><p style="margin:0;padding:.6rem 1rem;background:#F26A21;color:#fff;font:600 14px system-ui;text-align:center">Bản xem trước. Bài chưa hiện trên web.</p>'));
  }
  if (action === 'upload' && post) {
    const buf = await readRaw(req, 5e6);
    const sz = gen.sizeOf(buf);
    const ext = buf[0] === 0xff && buf[1] === 0xd8 ? 'jpg' : buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG' ? 'png' : buf.toString('latin1', 0, 3) === 'GIF' ? 'gif' : buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : null;
    if (!ext || !sz || !(sz[0] > 0 && sz[1] > 0) || sz[0] > 6000 || sz[1] > 6000) return bad(res, 'Ảnh không hợp lệ (chỉ nhận JPG, PNG, WebP, GIF).');
    const name = crypto.randomBytes(9).toString('hex') + '.' + ext;
    await mediaPut(name, { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' }[ext], sz[0], sz[1], ses.u, buf);
    return json(res, 200, { ok: true, url: '/blog-media/' + name, w: sz[0], h: sz[1] });
  }
  // --- tài khoản ---
  if (action === 'password' && post) {
    if (ses.r !== 'editor') return bad(res, 'Tài khoản quản trị đổi mật khẩu bằng liên kết đặt lại.', 400);
    const b = await body(), list = await users(ctx), me = list.find(x => x.user === ses.u), np = String(b.pass ?? '');
    if (!me || !safeEq(me.hash, hashPass(String(b.old ?? ''), me.salt))) return bad(res, 'Mật khẩu hiện tại chưa đúng.', 403);
    if (np.length < 8) return bad(res, 'Mật khẩu mới tối thiểu 8 ký tự.');
    me.salt = crypto.randomBytes(16).toString('hex'); me.hash = hashPass(np, me.salt);
    await ctx.kvSet('sgblog-users', list);
    res.setHeader('Set-Cookie', cookie(await sign(ctx, { u: me.user, r: 'editor', k: me.hash.slice(0, 12), exp: now + 14 * 86400e3 }), 14 * 86400));
    return json(res, 200, { ok: true });
  }
  if (action === 'users' || action === 'user-save' || action === 'user-delete') {
    if (ses.r !== 'admin') return bad(res, 'Chỉ tài khoản quản trị mới quản lý được người đăng bài.', 403);
    const list = await users(ctx);
    if (action === 'users') return json(res, 200, { ok: true, users: list.map(x => ({ user: x.user, name: x.name || '', created: x.created || '' })) });
    if (!post) return bad(res, 'Yêu cầu không hợp lệ.', 405);
    const b = await body(), user = String(b.user ?? '').trim().toLowerCase();
    if (action === 'user-delete') { await ctx.kvSet('sgblog-users', list.filter(x => x.user !== user)); return json(res, 200, { ok: true }); }
    if (!/^[a-z0-9._-]{3,30}$/.test(user)) return bad(res, 'Tên đăng nhập gồm 3-30 ký tự: chữ thường không dấu, số, dấu chấm, gạch.');
    const pass = String(b.pass ?? ''), ex = list.find(x => x.user === user);
    if (!ex && list.length >= 30) return bad(res, 'Đã đủ số tài khoản.');
    if ((!ex || pass) && pass.length < 8) return bad(res, 'Mật khẩu tối thiểu 8 ký tự.');
    const rec = ex || { user, created: vnNow(now).slice(0, 10) };
    rec.name = clean(b.name, 60);
    if (pass) { rec.salt = crypto.randomBytes(16).toString('hex'); rec.hash = hashPass(pass, rec.salt); }
    if (!ex) list.push(rec);
    await ctx.kvSet('sgblog-users', list);
    return json(res, 200, { ok: true });
  }
  return bad(res, 'Không có chức năng này.', 404);
}

// Trả true nếu đã xử lý yêu cầu (trang quản trị, API, ảnh bài viết).
async function handle(req, res, u, ctx) {
  const pn = u.pathname;
  const m = /^\/blog-media\/([a-z0-9]{6,40}\.(?:jpg|png|webp|gif))$/.exec(pn);
  if (m) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return true; }
    const f = await mediaGet(m[1]);
    if (!f) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Không tìm thấy ảnh.'); return true; }
    res.writeHead(200, { 'Content-Type': f.ct, 'Content-Length': f.data.length, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : f.data); return true;
  }
  if (pn === '/quan-tri') { res.writeHead(301, { Location: '/quan-tri/' }); res.end(); return true; }
  if (!pn.startsWith('/quan-tri/')) return false;
  if (pn === '/quan-tri/' || pn === '/quan-tri/moi') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' });
    res.end(req.method === 'HEAD' ? undefined : ADMIN_HTML); return true;
  }
  const a = /^\/quan-tri\/api\/([a-z-]+)$/.exec(pn);
  if (!a || (req.method !== 'GET' && req.method !== 'POST')) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Không tìm thấy trang.'); return true; }
  try { await api(req, res, u, ctx, a[1]); }
  catch (e) { if (e && e.code === 413) bad(res, 'Dữ liệu quá lớn.', 413); else { console.error('sgblog api', O.src, e); if (!res.headersSent) bad(res, 'Lỗi máy chủ, vui lòng thử lại.', 500); else res.end(); } }
  return true;
}

return { init, handle, lookup, page404, sanitize };
}

// sensegroup.vn dùng thẳng module này (sense.js); site khác gọi create().
module.exports = Object.assign(create({ src: 'sensegroup', db: 'sgblog', domain: 'sensegroup.vn', brand: 'Sense Group', icon: '/wp-content/uploads/2024/07/icon-co-1.png' }), { create });
