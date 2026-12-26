// Blog tĩnh chuẩn SEO cho dalatnganhoa.com (trước là thanhphodalat.com) và dalatmap.com.
// Nội dung nằm ở nhánh git riêng (thanhphodalat-site, dalatmap-site), được server.js đồng bộ qua SOURCES.
// Từ 26/12/2026 dữ liệu của thanhphodalat.com chạy trên tên miền dalatnganhoa.com; tên miền cũ (và www) chuyển 301 sang tên miền mới, giữ nguyên đường dẫn.
// dalatmap.com còn có bản đồ mai anh đào: trang tĩnh trong nhánh nội dung, dữ liệu qua maianhdao.js.
const fs = require('fs');
const path = require('path');
const mad = require('./maianhdao');
const sgblog = require('./sgblog');

const SITES = {
  tpdl: { host: /(^|\.)(dalatnganhoa|thanhphodalat)\.com$/, apex: 'dalatnganhoa.com' },
  dalatmap: { host: /(^|\.)dalatmap\.com$/, apex: 'dalatmap.com', mad: true }
};
const redirCache = {};
// Trang quản trị đăng bài (/quan-tri/) của site blog: cùng bộ mã với sensegroup.vn (sgblog.js), tài khoản người đăng bài dùng chung.
// Bài đăng từ trang quản trị nằm trong cơ sở dữ liệu và đè lên các trang tĩnh của nhánh nội dung.
const ADMIN = { tpdl: sgblog.create({ src: 'tpdl', db: 'tpdlblog', domain: 'dalatnganhoa.com', brand: 'dalatnganhoa.com', icon: '/favicon.svg' }) };

function init(pool) { mad.init(pool); for (const a of Object.values(ADMIN)) a.init(pool); }

function siteFor(host, cookie) {
  for (const [k, s] of Object.entries(SITES)) if (s.host.test(host)) return k;
  if (/\.tinhgon\.xyz$/.test(host)) { const m = (cookie || '').match(/(?:^|;\s*)bpv=(\w+)/); if (m && SITES[m[1]]) return m[1]; }
  return null;
}

function redirects(root) {
  const f = path.join(root, '_redirects.json');
  let st; try { st = fs.statSync(f); } catch (e) { return {}; }
  const c = redirCache[f];
  if (c && c.m === st.mtimeMs) return c.map;
  let map = {}; try { map = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) {}
  redirCache[f] = { m: st.mtimeMs, map };
  return map;
}

// Tra đường dẫn cũ trong _redirects.json của nhánh nội dung (khớp chính xác, rồi theo tiền tố trong _prefix)
function lookup(root, pn) {
  const map = redirects(root);
  let to = map[pn] || map[pn.endsWith('/') ? pn : pn + '/'];
  if (!to && map._prefix) for (const [pre, dest] of Object.entries(map._prefix)) if (pn.startsWith(pre)) { to = dest; break; }
  return to || null;
}

function go(res, code, loc) { res.writeHead(code, { Location: loc, 'Cache-Control': 'public, max-age=3600' }); res.end(); }
const loading = res => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end('<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=20><meta name=viewport content="width=device-width"><title>Đang tải</title><body style="font-family:sans-serif;text-align:center;padding:4rem">Đang tải dữ liệu, trang sẽ tự làm mới sau ít giây…'); };

async function handle(key, req, res, u, ctx) {
  const S = SITES[key], adm = ADMIN[key], host = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].split(':')[0].toLowerCase();
  if (host !== S.apex && S.host.test(host)) return go(res, 301, 'https://' + S.apex + u.pathname + u.search); // www và tên miền cũ về tên miền chính
  const root = ctx.srcDir(key);
  if (S.mad && mad.owns(u.pathname)) {
    if (!ctx.srcReady(key)) { res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': '20' }); return res.end('{"success":false,"message":"Đang tải dữ liệu, vui lòng thử lại sau ít giây."}'); }
    return mad.handle(req, res, u, { root, adminCheck: ctx.adminCheck, ip: ctx.clientIp(req) });
  }
  if (adm && (u.pathname === '/quan-tri' || u.pathname.startsWith('/quan-tri/') || u.pathname.startsWith('/blog-media/'))) { if (await adm.handle(req, res, u, ctx)) return; } // trang quản trị đăng bài, ảnh bài viết
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  if (!ctx.srcReady(key)) return loading(res);
  let pn; try { pn = decodeURIComponent(u.pathname); } catch (e) { res.writeHead(400); return res.end(); }
  // link kiểu ?p=123 của WordPress cũ
  const p = u.searchParams.get('p');
  if (pn === '/' && p) { const to = redirects(root)['?p=' + p]; if (to) return go(res, 301, to); }
  const to = lookup(root, pn) || (/^\/(wp-admin|wp-login\.php|xmlrpc\.php|wp-json)/.test(pn) ? 'GONE' : null);
  if (to === 'GONE') { res.writeHead(410, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Gone'); }
  if (to) return go(res, 301, to);
  if (/^\/(_|\.)/.test(pn)) return notFound(req, res, root, adm);
  let f = path.join(root, path.normalize(pn));
  if (f !== root && !f.startsWith(root + path.sep)) return notFound(req, res, root, adm);
  if (adm) { // bài đăng từ trang quản trị và các trang danh sách dựng lại theo đó đè lên file của nhánh
    const o = await adm.lookup(ctx, path.normalize(pn).replace(/^([/\\])+/, ''));
    if (o && o.gone) return notFound(req, res, root, adm);
    if (o && o.slash) return go(res, 301, u.pathname + '/' + u.search);
    if (o) { const b = Buffer.from(o.body, 'utf8'); res.writeHead(200, { 'Content-Type': o.type, 'Content-Length': b.length, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }); return res.end(req.method === 'HEAD' ? undefined : b); }
  }
  let st = null; try { st = fs.statSync(f); } catch (e) {}
  if (st && st.isDirectory()) {
    if (!pn.endsWith('/')) return go(res, 301, u.pathname + '/' + u.search);
    f = path.join(f, 'index.html'); st = fs.existsSync(f) ? fs.statSync(f) : null;
  }
  if (!st) return notFound(req, res, root, adm);
  return ctx.sendFile(req, res, f);
}

function notFound(req, res, root, adm) {
  const own = adm && adm.page404();
  if (own) { res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }); return res.end(req.method === 'HEAD' ? undefined : own); }
  const f = path.join(root, '404.html');
  if (!fs.existsSync(f)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Không tìm thấy trang.'); }
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(f).pipe(res);
}

module.exports = { SITES, init, siteFor, handle, lookup };
