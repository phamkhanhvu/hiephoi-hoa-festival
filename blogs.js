// Blog tĩnh chuẩn SEO cho thanhphodalat.com và dalatmap.com.
// Nội dung nằm ở nhánh git riêng (thanhphodalat-site, dalatmap-site), được server.js đồng bộ qua SOURCES.
const fs = require('fs');
const path = require('path');

const SITES = {
  tpdl: { host: /(^|\.)thanhphodalat\.com$/, apex: 'thanhphodalat.com' },
  // Bản đồ mai anh đào (October CMS) vẫn chạy ở máy chủ gốc; các đường dẫn của nó được chuyển tiếp nguyên vẹn
  dalatmap: { host: /(^|\.)dalatmap\.com$/, apex: 'dalatmap.com', proxy: /^\/(festivalhoamaianhdao|themes|modules|plugins|storage|combine|api|tiles)(\/|$)/, origin: () => process.env.DALATMAP_ORIGIN }
};
const redirCache = {};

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

function handle(key, req, res, u, ctx) {
  const S = SITES[key], host = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].split(':')[0].toLowerCase();
  if (host === 'www.' + S.apex) return go(res, 301, 'https://' + S.apex + u.pathname + u.search);
  if (S.proxy && S.proxy.test(u.pathname) && S.origin()) return proxy(S, req, res, u);
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  const root = ctx.srcDir(key);
  if (!ctx.srcReady(key)) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end('<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=20><meta name=viewport content="width=device-width"><title>Đang tải</title><body style="font-family:sans-serif;text-align:center;padding:4rem">Đang tải dữ liệu, trang sẽ tự làm mới sau ít giây…'); }
  let pn; try { pn = decodeURIComponent(u.pathname); } catch (e) { res.writeHead(400); return res.end(); }
  // link kiểu ?p=123 của WordPress cũ
  const p = u.searchParams.get('p');
  const map = redirects(root);
  if (pn === '/' && p && map['?p=' + p]) return go(res, 301, map['?p=' + p]);
  const to = lookup(root, pn) || (/^\/(wp-admin|wp-login\.php|xmlrpc\.php|wp-json)/.test(pn) ? 'GONE' : null);
  if (to === 'GONE') { res.writeHead(410, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Gone'); }
  if (to) return go(res, 301, to);
  if (/^\/(_|\.)/.test(pn)) return notFound(req, res, root, ctx);
  let f = path.join(root, path.normalize(pn));
  if (f !== root && !f.startsWith(root + path.sep)) return notFound(req, res, root, ctx);
  let st = null; try { st = fs.statSync(f); } catch (e) {}
  if (st && st.isDirectory()) {
    if (!pn.endsWith('/')) return go(res, 301, u.pathname + '/' + u.search);
    f = path.join(f, 'index.html'); st = fs.existsSync(f) ? fs.statSync(f) : null;
  }
  if (!st) return notFound(req, res, root, ctx);
  return ctx.sendFile(req, res, f);
}

function proxy(S, req, res, u) {
  const o = new URL(S.origin()); // ví dụ https://1.2.3.4
  const lib = o.protocol === 'https:' ? require('https') : require('http');
  const headers = { ...req.headers, host: S.apex, 'x-forwarded-proto': 'https', 'x-forwarded-for': req.headers['x-forwarded-for'] || req.socket.remoteAddress };
  const r = lib.request({ host: o.hostname, port: o.port || (o.protocol === 'https:' ? 443 : 80), method: req.method, path: u.pathname + u.search, headers, servername: S.apex, rejectUnauthorized: false, timeout: 30000 }, up => {
    const h = { ...up.headers };
    if (h.location) h.location = h.location.replace(/^https?:\/\/[^/]+/, m => (m.includes(o.hostname) ? 'https://' + S.apex : m));
    res.writeHead(up.statusCode, h); up.pipe(res);
  });
  r.on('timeout', () => r.destroy(new Error('timeout')));
  r.on('error', () => { if (!res.headersSent) { res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' }); } res.end('Bản đồ đang tạm gián đoạn, vui lòng thử lại sau.'); });
  req.pipe(r);
}

function notFound(req, res, root, ctx) {
  const f = path.join(root, '404.html');
  if (!fs.existsSync(f)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Không tìm thấy trang.'); }
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(f).pipe(res);
}

module.exports = { SITES, siteFor, handle, lookup };
