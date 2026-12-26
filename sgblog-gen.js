// Bộ dựng blog tĩnh (bản Node của _tools/gen.py ở các nhánh nội dung), chạy ngay trên máy chủ.
// Cho cùng đầu ra từng byte với gen.py để máy chủ chỉ phải giữ những trang thật sự khác so với nhánh nội dung
// (bài đăng từ trang quản trị nằm trong cơ sở dữ liệu, không nằm trong nhánh).
// build({ root, extra, hidden, mediaSize, now }) -> { files: Map(đường dẫn -> nội dung), posts, cfg }
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ENT = require('./sgblog-entities.json');
const DROP = new Set(ENT.drop);
// khoảng trắng theo str.split()/\s của Python
const WS = '\\t\\n\\x0b\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const RE_WS = new RegExp('[' + WS + ']+', 'g'), RE_TRIM = new RegExp('^[' + WS + ']+|[' + WS + ']+$', 'g');

const E = s => String(s == null || s === false || s === '' ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
const xe = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const md5 = s => crypto.createHash('md5').update(s).digest('hex');
const pad = (n, l = 2) => String(n).padStart(l, '0');

function unescapeHtml(s) {
  if (!s.includes('&')) return s;
  return s.replace(/&(#[0-9]+;?|#[xX][0-9a-fA-F]+;?|[^\t\n\f <&#;]{1,32};?)/g, (m, g) => {
    if (g[0] === '#') {
      const num = /^#[xX]/.test(g) ? parseInt(g.slice(2).replace(/;$/, ''), 16) : parseInt(g.slice(1).replace(/;$/, ''), 10);
      if (ENT.bad[num] !== undefined) return ENT.bad[num];
      if ((num >= 0xD800 && num <= 0xDFFF) || num > 0x10FFFF) return '\uFFFD';
      if (DROP.has(num)) return '';
      return String.fromCodePoint(num);
    }
    if (ENT.html5[g] !== undefined) return ENT.html5[g];
    for (let x = g.length - 1; x > 1; x--) if (ENT.html5[g.slice(0, x)] !== undefined) return ENT.html5[g.slice(0, x)] + g.slice(x);
    return '&' + g;
  });
}
const stripTags = h => unescapeHtml(h.replace(/<[^>]+>/g, ' ').replace(RE_WS, ' ')).replace(RE_TRIM, '');
function slugify(s) {
  s = String(s).replace(/đ/g, 'd').replace(/Đ/g, 'D').normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();
  return s.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}
// ngày giờ: giữ múi giờ ghi trong bài (mặc định +07:00) như datetime.fromisoformat
function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(String(s).trim());
  if (!m) throw new Error('Ngày không hợp lệ: ' + s);
  let off = m[7] || '+07:00'; if (off === 'Z') off = '+00:00'; if (off.length === 5) off = off.slice(0, 3) + ':' + off.slice(3);
  const ymd = `${m[1]}-${m[2]}-${m[3]}`, hms = `${m[4] || '00'}:${m[5] || '00'}:${m[6] || '00'}`;
  const iso = `${ymd}T${hms}${off}`;
  return { ts: Date.parse(iso), iso, ymd, y: +m[1], mo: +m[2], d: +m[3], hms, off };
}
const vnDate = d => `${pad(d.d)}/${pad(d.mo)}/${d.y}`;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const rfc822 = d => `${DAYS[new Date(Date.UTC(d.y, d.mo - 1, d.d)).getUTCDay()]}, ${pad(d.d)} ${MONS[d.mo - 1]} ${d.y} ${d.hms} ${d.off.replace(':', '')}`;
const roundEven = x => { const f = Math.floor(x), r = x - f; return r > 0.5 ? f + 1 : r < 0.5 ? f : (f % 2 ? f + 1 : f); };
// json.dumps(ensure_ascii=False) của Python: ngăn cách ", " và ": "
function pyJson(v) {
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v)) return '[' + v.map(pyJson).join(', ') + ']';
  if (typeof v === 'object') return '{' + Object.keys(v).map(k => JSON.stringify(k) + ': ' + pyJson(v[k])).join(', ') + '}';
  return JSON.stringify(v);
}

// ---------- kích thước ảnh (đọc phần đầu file, giống Pillow .size) ----------
function sizeOf(buf) {
  if (buf.length < 26) return null;
  if (buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG') return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  if (buf.toString('latin1', 0, 3) === 'GIF') return [buf.readUInt16LE(6), buf.readUInt16LE(8)];
  if (buf[0] === 0x42 && buf[1] === 0x4d) return [buf.readInt32LE(18), Math.abs(buf.readInt32LE(22))];
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
    const t = buf.toString('latin1', 12, 16);
    if (t === 'VP8X') return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)];
    if (t === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
    if (t === 'VP8L') { const b = buf.readUInt32LE(21); return [(b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1]; }
    return null;
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const mk = buf[i + 1];
      if (mk === 0xff) { i++; continue; }
      if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
      if ((mk >= 0xd0 && mk <= 0xd9) || mk === 0x01) { i += 2; continue; }
      i += 2 + buf.readUInt16BE(i + 2);
    }
    return undefined; // chưa đọc tới: cần đọc thêm
  }
  if (buf.toString('latin1', 4, 8) === 'ftyp' && /avif|avis|mif1|heic|heix/.test(buf.toString('latin1', 8, Math.min(buf.length, 8 + Math.max(0, buf.readUInt32BE(0) - 8))))) return avifSize(buf);
  return null;
}
// AVIF/HEIF: kích thước ảnh chính = hộp "ispe" gắn với item chính (pitm) trong meta/iprp, như Pillow trả về.
// Trả undefined khi hộp meta chưa nằm trọn trong phần đã đọc (cần đọc thêm).
function avifSize(buf) {
  const boxes = (s, e) => {
    const out = []; let o = s;
    while (o + 8 <= e) {
      let sz = buf.readUInt32BE(o), hd = 8; const t = buf.toString('latin1', o + 4, o + 8);
      if (sz === 1) { if (o + 16 > e) break; sz = Number(buf.readBigUInt64BE(o + 8)); hd = 16; } else if (sz === 0) sz = e - o;
      if (sz < hd) break;
      if (o + sz > e) { out.push({ t, s: o + hd, e, cut: true }); break; }
      out.push({ t, s: o + hd, e: o + sz }); o += sz;
    }
    return out;
  };
  try {
    const top = boxes(0, buf.length), meta = top.find(b => b.t === 'meta');
    if (!meta) return top.some(b => b.cut) || !top.some(b => b.t === 'mdat') ? undefined : null;
    if (meta.cut) return undefined;
    const kids = boxes(meta.s + 4, meta.e), pitm = kids.find(b => b.t === 'pitm'), iprp = kids.find(b => b.t === 'iprp');
    if (!iprp) return null;
    const pk = boxes(iprp.s, iprp.e), ipco = pk.find(b => b.t === 'ipco'), ipma = pk.find(b => b.t === 'ipma');
    if (!ipco) return null;
    const props = boxes(ipco.s, ipco.e);
    const ispe = b => [buf.readUInt32BE(b.s + 4), buf.readUInt32BE(b.s + 8)];
    if (pitm && ipma) {
      const pid = buf[pitm.s] === 0 ? buf.readUInt16BE(pitm.s + 4) : buf.readUInt32BE(pitm.s + 4);
      const ver = buf[ipma.s], wide = buf[ipma.s + 3] & 1; let o = ipma.s + 4; const n = buf.readUInt32BE(o); o += 4;
      for (let i = 0; i < n && o < ipma.e; i++) {
        const id = ver < 1 ? buf.readUInt16BE(o) : buf.readUInt32BE(o); o += ver < 1 ? 2 : 4;
        const cnt = buf[o++];
        for (let j = 0; j < cnt; j++) {
          const idx = wide ? buf.readUInt16BE(o) & 0x7fff : buf[o] & 0x7f; o += wide ? 2 : 1;
          if (id === pid && props[idx - 1] && props[idx - 1].t === 'ispe') return ispe(props[idx - 1]);
        }
      }
    }
    const first = props.find(b => b.t === 'ispe');
    return first ? ispe(first) : null;
  } catch (e) { return null; }
}
const sizeCache = new Map(); // đường dẫn file -> {m, size}
function fileSize(fp) {
  let st; try { st = fs.statSync(fp); } catch (e) { return null; }
  if (!st.isFile()) return null;
  const c = sizeCache.get(fp);
  if (c && c.m === st.mtimeMs && c.s === st.size) return c.size;
  let size = null;
  try {
    const fd = fs.openSync(fp, 'r');
    try {
      let b = Buffer.alloc(Math.min(st.size, 65536)); fs.readSync(fd, b, 0, b.length, 0);
      size = sizeOf(b);
      if (size === undefined) { b = Buffer.alloc(st.size); fs.readSync(fd, b, 0, b.length, 0); size = sizeOf(b) || null; }
    } finally { fs.closeSync(fd); }
  } catch (e) { size = null; }
  if (size && !(size[0] > 0 && size[1] > 0)) size = null;
  sizeCache.set(fp, { m: st.mtimeMs, s: st.size, size });
  return size;
}

function build(opts) {
  const ROOT = opts.root, TOOLS = path.join(ROOT, '_tools');
  const now = opts.now || Date.now();
  const read = f => fs.readFileSync(f, 'utf8');
  const CFG = JSON.parse(read(path.join(ROOT, '_site.json')));
  const BASE = 'https://' + CFG.domain;
  const PER_PAGE = CFG.perPage || 12, LIST = CFG.listPath || '/', ASSETS = CFG.assetDir || 'assets';
  const cats = CFG.cats, CAT_DESC = CFG.catDesc || {};
  const mediaSize = opts.mediaSize || (() => null);
  const imgSize = url => {
    if (!url || !url.startsWith('/')) return null;
    const ms = mediaSize(url); if (ms) return ms;
    return fileSize(path.join(ROOT, url.replace(/^\/+/, '').split('?')[0]));
  };

  // ---------- nạp bài ----------
  const hidden = new Set(opts.hidden || []);
  const byUrl = new Map();
  const prep = p => {
    p._d = parseDate(p.date);
    p._m = parseDate(p.modified || p.date);
    if (!p.slug) p.slug = slugify(p.title);
    if (!p.url) p.url = (CFG.permalink || '/{y}/{m}/{d}/{slug}/').replace('{y}', p._d.y).replace('{m}', pad(p._d.mo)).replace('{d}', pad(p._d.d)).replace('{slug}', p.slug);
    if (!p.cat || !p.cat.length) p.cat = Object.entries(cats)[0];
    return p;
  };
  let posts = [];
  const dir = path.join(ROOT, '_posts');
  for (const f of (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter(f => f.endsWith('.json')).sort()) {
    const p = JSON.parse(read(path.join(dir, f)));
    if (p.draft) continue;
    prep(p);
    if (p._d.ts > now + 300e3) continue; // bài hẹn giờ
    posts.push(p);
  }
  const extra = (opts.extra || []).map(p => prep({ ...p }));
  const over = new Set(extra.map(p => p.url));
  posts = posts.filter(p => !over.has(p.url) && !hidden.has(p.url));
  for (const p of extra) { if (p.draft && !p._preview) continue; if (p._d.ts > now + 300e3 && !p._preview) continue; posts.push(p); }
  posts.sort((a, b) => b._d.ts - a._d.ts);
  for (const p of posts) byUrl.set(p.url, p);
  const pagesDir = path.join(ROOT, '_pages');
  const pages = (fs.existsSync(pagesDir) ? fs.readdirSync(pagesDir) : []).filter(f => f.endsWith('.json')).sort().map(f => JSON.parse(read(path.join(pagesDir, f))));

  for (const p of posts) {
    if (!p.image) { const rel = `/covers/${p.slug}.jpg`; p.image = fs.existsSync(path.join(ROOT, rel.slice(1))) ? rel : (CFG.ogImage || CFG.orgLogo || '/logo.png'); }
    p._text = stripTags(p.html);
    p._words = p._text ? p._text.split(RE_WS).length : 0;
    p._read = Math.max(1, roundEven(p._words / 220));
    if (!p.desc) {
      const t = Array.from(p._text);
      if (t.length > 158) { const c = t.slice(0, 155).join(''), i = c.lastIndexOf(' '); p.desc = (i < 0 ? c : c.slice(0, i)) + '…'; } else p.desc = p._text;
    }
  }

  // ---------- xử lý nội dung bài ----------
  const domRe = CFG.domain.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
  const extRe = new RegExp('<a\\s([^>]*href="https?://(?!(?:www\\.)?' + domRe + ')[^"]*"[^>]*)>', 'g');
  function prepBody(p) {
    let h = p.html; const toc = [], seen = new Set();
    h = h.replace(/<h([23])(\s[^>]*)?>([\s\S]*?)<\/h\1>/gi, (m, lvl, attrs, inner) => {
      attrs = attrs || '';
      const txt = stripTags(inner); let i = slugify(txt) || 'muc';
      while (seen.has(i)) i += '-2';
      seen.add(i);
      if (lvl === '2') toc.push([i, txt]);
      attrs = attrs.replace(/\s*id="[^"]*"/g, '');
      return `<h${lvl}${attrs} id="${i}">${inner}</h${lvl}>`;
    });
    h = h.replace(/<h1(\s[^>]*)?>([\s\S]*?)<\/h1>/gi, '<h2>$2</h2>'); // chỉ một h1 mỗi trang
    let n = 0;
    h = h.replace(/<img\b[^>]*>/gi, tag => {
      n++;
      if (!tag.includes('loading=')) tag = tag.slice(0, -1).replace(/\/+$/, '') + ' loading="lazy" decoding="async">';
      const src = /src="([^"]+)"/.exec(tag);
      if (src && !tag.includes('width=')) { const sz = imgSize(src[1]); if (sz) tag = tag.slice(0, -1) + ` width="${sz[0]}" height="${sz[1]}">`; }
      if (/alt=""/.test(tag) || !tag.includes('alt=')) { tag = tag.replace(/\salt=""/g, ''); tag = tag.slice(0, -1) + ` alt="${E(p.title)} - ảnh ${n}">`; }
      return tag;
    });
    h = h.replace(extRe, (m, g) => '<a ' + g + (g.includes('rel=') ? '' : ' rel="noopener" target="_blank"') + '>');
    return [h, toc];
  }

  // ---------- khung trang ----------
  let CSS = read(path.join(TOOLS, 'style.css'));
  if (CFG.theme) CSS += '\n:root{' + Object.entries(CFG.theme).map(([k, v]) => `--${k}:${v}`).join(';') + '}\n';
  const CSS_HASH = md5(CSS).slice(0, 8);
  const JS = read(path.join(TOOLS, 'site.js')), JS_HASH = md5(JS).slice(0, 8);
  // topmenu dùng chung của cả site (nhánh nội dung tự ghi ra _tools/menu.html); không có file này thì dùng menu mặc định của bộ dựng
  const MENU_FILE = path.join(TOOLS, 'menu.html'), MENU = fs.existsSync(MENU_FILE) ? read(MENU_FILE).replace(RE_TRIM, '') : '';
  const byCat = {};
  for (const p of posts) (byCat[p.cat[0]] = byCat[p.cat[0]] || []).push(p);
  const catName = p => cats[p.cat[0]] !== undefined ? cats[p.cat[0]] : p.cat[1];
  const YEAR = new Date(now).getUTCFullYear();
  const orgLd = () => ({ '@type': 'Organization', '@id': BASE + '/#org', name: CFG.publisher, url: CFG.publisherUrl || BASE, logo: { '@type': 'ImageObject', url: BASE + (CFG.orgLogo || '/logo.png') } });

  function layout(title, desc, pth, body, o = {}) {
    const { image = null, ld = null, ogType = 'website', robots = 'index, follow, max-image-preview:large', extraHead = '', active = '' } = o;
    const canon = BASE + pth;
    const img = image && (image.startsWith('/') ? BASE + image : image);
    const nav = CFG.nav.map(([l, u]) => `<a href="${E(u)}"${u === active ? ' aria-current=page' : ''}>${E(l)}</a>`).join('');
    const lds = { '@context': 'https://schema.org', '@graph': [orgLd(), { '@type': 'WebSite', '@id': BASE + '/#web', url: BASE + '/', name: CFG.name, inLanguage: 'vi-VN', publisher: { '@id': BASE + '/#org' },
      potentialAction: { '@type': 'SearchAction', target: BASE + '/tim-kiem/?q={q}', 'query-input': 'required name=q' } }].concat(ld || []) };
    const footCats = Object.entries(cats).filter(([s]) => byCat[s] && byCat[s].length).map(([s, n]) => `<li><a href="/category/${s}/">${E(n)}</a></li>`).join('');
    const footPages = (CFG.footLinks || []).map(([l, u]) => `<li><a href="${E(u)}">${E(l)}</a></li>`).join('');
    const ga = CFG.ga4;
    const gaTag = ga ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${ga}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("js",new Date());gtag("config","${ga}")</script>` : '';
    const fullTitle = title.includes(CFG.name) ? title : `${title} | ${CFG.name}`;
    const top = MENU || `<header class="top">
 <div class="wrap top-in">
  <a class="brand" href="/" aria-label="${E(CFG.name)} - Trang chủ">${CFG.logoImgHtml || '<img src="/favicon.svg" width="34" height="34" alt="">'}<span>${CFG.logoHtml}</span></a>
  <button class="menu-btn" aria-label="Mở menu" aria-expanded="false" aria-controls="nav">☰</button>
  <nav id="nav" class="nav" aria-label="Menu chính">${nav}<a class="search-link" href="/tim-kiem/" aria-label="Tìm kiếm">⌕</a></nav>
 </div>
</header>`;
    return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${E(fullTitle)}</title>
<meta name="description" content="${E(desc)}">
<link rel="canonical" href="${E(canon)}">
<meta name="robots" content="${robots}">
<meta property="og:locale" content="vi_VN">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="${E(CFG.name)}">
<meta property="og:title" content="${E(title)}">
<meta property="og:description" content="${E(desc)}">
<meta property="og:url" content="${E(canon)}">
${img ? `<meta property="og:image" content="${E(img)}"><meta name="twitter:image" content="${E(img)}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="${CFG.themeColor}">
<link rel="icon" href="${CFG.favicon || '/favicon.svg'}">
<link rel="apple-touch-icon" href="${CFG.orgLogo || '/logo.png'}">
<link rel="alternate" type="application/rss+xml" title="${E(CFG.name)}" href="${BASE}/feed.xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${CFG.fontsHref || 'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;700&family=Lora:wght@600;700&display=swap'}">
<link rel="stylesheet" href="/${ASSETS}/style.css?v=${CSS_HASH}">
${extraHead}
<script type="application/ld+json">${pyJson(lds)}</script>
${gaTag}
</head>
<body>
<a class="skip" href="#main">Bỏ qua menu</a>
${top}
<main id="main">${body}</main>
<footer class="foot">
 <div class="wrap foot-in">
  <div><p class="foot-brand">${CFG.logoHtml || E(CFG.name)}</p><p>${E(CFG.about)}</p></div>
  <div><h2>Chuyên mục</h2><ul>${footCats}</ul></div>
  <div><h2>Thông tin</h2><ul>${footPages}<li><a href="/feed.xml">RSS</a></li><li><a href="/sitemap.xml">Sơ đồ trang</a></li></ul></div>
 </div>
 <p class="wrap copy">© ${YEAR} ${E(CFG.name)} · Thực hiện bởi <a href="${E(CFG.publisherUrl || BASE)}">${E(CFG.publisher)}</a></p>
</footer>
<script src="/${ASSETS}/site.js?v=${JS_HASH}" defer></script>
</body>
</html>`;
  }

  function card(p, big = false, eager = false) {
    const sz = imgSize(p.image) || [1200, 630], hx = big ? '2' : '3';
    return `<article class="card${big ? ' card-big' : ''}">
 <a class="card-img" href="${E(p.url)}" tabindex="-1" aria-hidden="true"><img src="${E(p.image)}" alt="${E(p.imageAlt || p.title)}" width="${sz[0]}" height="${sz[1]}" ${eager ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'}></a>
 <div class="card-body">
  <a class="tag" href="/category/${E(p.cat[0])}/">${E(catName(p))}</a>
  <h${hx} class="card-title"><a href="${E(p.url)}">${E(p.title)}</a></h${hx}>
  ${big ? `<p class="card-desc">${E(p.desc)}</p>` : ''}
  <p class="meta"><time datetime="${p._d.iso}">${vnDate(p._d)}</time> · ${p._read} phút đọc</p>
 </div>
</article>`;
  }
  function pager(base, page, total) {
    if (total <= 1) return '';
    const u = n => n === 1 ? base : `${base}page/${n}/`, items = [];
    if (page > 1) items.push(`<a rel="prev" href="${u(page - 1)}">← Mới hơn</a>`);
    for (let n = 1; n <= total; n++) {
      if (n === page) items.push(`<span aria-current="page">${n}</span>`);
      else if (n === 1 || n === total || Math.abs(n - page) <= 2) items.push(`<a href="${u(n)}">${n}</a>`);
      else if (Math.abs(n - page) === 3) items.push('<span>…</span>');
    }
    if (page < total) items.push(`<a rel="next" href="${u(page + 1)}">Cũ hơn →</a>`);
    return '<nav class="pager" aria-label="Phân trang">' + items.join('') + '</nav>';
  }
  const files = new Map(), OUT = new Set();
  const write = (pth, content) => { let rel = pth.replace(/^\/+/, ''); if (pth.endsWith('/')) rel += 'index.html'; files.set(rel, content); OUT.add(rel); };
  const bcLd = items => ({ '@type': 'BreadcrumbList', itemListElement: items.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: BASE + u })) });
  const bcHtml = items => '<nav class="crumbs" aria-label="Breadcrumb">' + items.slice(0, -1).map(([n, u]) => `<a href="${E(u)}">${E(n)}</a>`).join(' › ') + ` › <span>${E(items[items.length - 1][0])}</span></nav>`;
  const HOME_CRUMBS = [['Trang chủ', '/']].concat(LIST !== '/' ? [[CFG.listName || 'Blog', LIST]] : []);

  // ---------- trang bài ----------
  posts.forEach((p, i) => {
    const [body, toc] = prepBody(p);
    const cname = catName(p);
    const crumbs = HOME_CRUMBS.concat([[cname, `/category/${p.cat[0]}/`], [p.title, p.url]]);
    let rel = (byCat[p.cat[0]] || []).filter(q => q !== p).slice(0, 4);
    if (rel.length < 4) rel = rel.concat(posts.filter(q => q !== p && !rel.includes(q)).slice(0, 4 - rel.length));
    const newer = i > 0 ? posts[i - 1] : null, older = i + 1 < posts.length ? posts[i + 1] : null;
    const sz = imgSize(p.image) || [1200, 630];
    const imgAbs = p.image.startsWith('/') ? BASE + p.image : p.image;
    const art = { '@type': 'BlogPosting', '@id': BASE + p.url + '#article', mainEntityOfPage: BASE + p.url, headline: Array.from(p.title).slice(0, 110).join(''), description: p.desc,
      image: { '@type': 'ImageObject', url: imgAbs, width: sz[0], height: sz[1] }, datePublished: p._d.iso, dateModified: p._m.iso,
      author: { '@type': 'Organization', name: CFG.author || CFG.name, url: BASE + '/gioi-thieu/' }, publisher: { '@id': BASE + '/#org' },
      articleSection: cname, wordCount: p._words, inLanguage: 'vi-VN' };
    if (p.kw) art.keywords = p.kw;
    const ld = [art, bcLd(crumbs)];
    let faqHtml = '';
    if (p.faq && p.faq.length) {
      ld.push({ '@type': 'FAQPage', mainEntity: p.faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
      faqHtml = '<section class="faq"><h2 id="hoi-dap">Câu hỏi thường gặp</h2>' + p.faq.map(f => `<details><summary>${E(f.q)}</summary><p>${E(f.a)}</p></details>`).join('') + '</section>';
      toc.push(['hoi-dap', 'Câu hỏi thường gặp']);
    }
    const tocHtml = toc.length >= 3 ? '<details class="toc" open><summary>Nội dung bài viết</summary><ol>' + toc.map(([id, t]) => `<li><a href="#${id}">${E(t)}</a></li>`).join('') + '</ol></details>' : '';
    const tags = (p.tags || []).slice(0, 12).map(t => `<li>#${E(t[1])}</li>`).join('');
    const share = `<div class="share"><span>Chia sẻ:</span><a rel="noopener" target="_blank" href="https://www.facebook.com/sharer/sharer.php?u=${E(BASE + p.url)}">Facebook</a><a rel="noopener" target="_blank" href="https://zalo.me/share?u=${E(BASE + p.url)}">Zalo</a><button type="button" data-copy="${E(BASE + p.url)}">Sao chép link</button></div>`;
    const navPn = '<nav class="pn">' + (newer ? `<a href="${E(newer.url)}"><small>Bài mới hơn</small>${E(newer.title)}</a>` : '<span></span>') + (older ? `<a class="r" href="${E(older.url)}"><small>Bài cũ hơn</small>${E(older.title)}</a>` : '') + '</nav>';
    const page = `<article class="post wrap-narrow">
 ${bcHtml(crumbs)}
 <header class="post-head">
  <a class="tag" href="/category/${E(p.cat[0])}/">${E(cname)}</a>
  <h1>${E(p.title)}</h1>
  <p class="meta">Đăng <time datetime="${p._d.iso}">${vnDate(p._d)}</time>${p._m.ymd > p._d.ymd ? ` · cập nhật <time datetime="${p._m.iso}">${vnDate(p._m)}</time>` : ''} · ${p._read} phút đọc</p>
 </header>
 <figure class="hero"><img src="${E(p.image)}" alt="${E(p.imageAlt || p.title)}" width="${sz[0]}" height="${sz[1]}" fetchpriority="high"></figure>
 ${tocHtml}
 <div class="content">${body}</div>
 ${faqHtml}
 ${tags ? `<ul class="tags">${tags}</ul>` : ''}
 ${share}
 ${navPn}
</article>
<section class="wrap related"><h2>Có thể bạn quan tâm</h2><div class="grid">${rel.map(q => card(q)).join('')}</div></section>`;
    const head = `<meta property="article:published_time" content="${p._d.iso}"><meta property="article:modified_time" content="${p._m.iso}"><meta property="article:section" content="${E(cname)}">`;
    write(p.url, layout(p.seotitle || p.title, p.desc, p.url, page, { image: p.image, ld, ogType: 'article', extraHead: head, robots: p._preview ? 'noindex' : undefined }));
  });

  // ---------- danh sách (trang chủ blog, chuyên mục) ----------
  function listing(base, items, title, desc, h1, intro, crumbs = null, home = false) {
    const total = Math.max(1, Math.ceil(items.length / PER_PAGE));
    for (let n = 1; n <= total; n++) {
      const chunk = items.slice((n - 1) * PER_PAGE, n * PER_PAGE);
      const pth = n === 1 ? base : `${base}page/${n}/`, parts = [];
      if (crumbs && n === 1) parts.push(`<div class="wrap">${bcHtml(crumbs)}</div>`);
      if (home && n === 1 && chunk.length) {
        parts.push(`<section class="wrap lead"><h1 class="sr">${E(h1)}</h1>${card(chunk[0], true, true)}<div class="lead-side">${chunk.slice(1, 4).map(q => card(q)).join('')}</div></section>`);
        parts.push(`<section class="wrap intro-band"><p>${intro}</p></section>`);
        parts.push(`<section class="wrap"><h2 class="sec">Bài mới nhất</h2><div class="grid">${chunk.slice(4).map(q => card(q)).join('')}</div></section>`);
        for (const [s, nm] of Object.entries(cats)) {
          const cp = byCat[s] || [];
          if (cp.length >= 3) parts.push(`<section class="wrap"><h2 class="sec"><a href="/category/${s}/">${E(nm)} <span>Xem tất cả →</span></a></h2><div class="grid grid-4">${cp.slice(0, 4).map(q => card(q)).join('')}</div></section>`);
        }
      } else {
        const hh = n === 1 ? h1 : `${h1} - Trang ${n}`;
        parts.push(`<section class="wrap list-head"><h1>${E(hh)}</h1>${n === 1 && intro ? `<p>${intro}</p>` : ''}</section>`);
        parts.push(`<section class="wrap"><div class="grid">${chunk.map((q, k) => card(q, false, n === 1 && k === 0)).join('') || '<p>Chưa có bài viết.</p>'}</div></section>`);
      }
      parts.push(`<div class="wrap">${pager(base, n, total)}</div>`);
      const ld = [{ '@type': 'CollectionPage', url: BASE + pth, name: title, isPartOf: { '@id': BASE + '/#web' } }];
      if (crumbs) ld.push(bcLd(crumbs));
      const prevnext = (n > 1 ? `<link rel="prev" href="${BASE}${n === 2 ? base : `${base}page/${n - 1}/`}">` : '') + (n < total ? `<link rel="next" href="${BASE}${base}page/${n + 1}/">` : '');
      write(pth, layout(n === 1 ? title : `${title} - Trang ${n}`, desc, pth, parts.join(''), { image: chunk.length ? chunk[0].image : CFG.ogImage, ld, extraHead: prevnext, active: base }));
    }
  }
  listing(LIST, posts, CFG.homeTitle, CFG.description, CFG.homeH1, CFG.homeIntro, null, true);
  for (const [s, nm] of Object.entries(cats)) {
    if (!byCat[s] || !byCat[s].length) continue; // chuyên mục chưa có bài thì chưa tạo trang
    listing(`/category/${s}/`, byCat[s], `${nm} - ${CFG.name}`, CAT_DESC[s] || `Tổng hợp bài viết ${nm} mới nhất trên ${CFG.name}.`, nm, E(CAT_DESC[s] || ''), HOME_CRUMBS.concat([[nm, `/category/${s}/`]]));
  }

  // ---------- trang tĩnh ----------
  for (const pg of pages) {
    const crumbs = [['Trang chủ', '/'], [pg.title, pg.url]];
    const h1 = E(pg.h1 || pg.title);
    const head = pg.accent ? `<header class="branch-hero" style="--bc:${pg.accent}"><h1>${h1}</h1><p>${E(pg.lead || '')}</p></header>` : `<header class="post-head"><h1>${h1}</h1></header>`;
    let body = `<article class="post wrap-narrow">${bcHtml(crumbs)}${head}<div class="content">${pg.html}</div></article>`;
    const lc = pg.latestCat;
    if (lc && byCat[lc] && byCat[lc].length) body += `<section class="wrap related"><h2 class="sec"><a href="/category/${lc}/">Bài mới từ ${E(cats[lc] !== undefined ? cats[lc] : lc)} <span>Xem tất cả ${byCat[lc].length} bài →</span></a></h2><div class="grid">${byCat[lc].slice(0, pg.latestCount || 9).map(q => card(q)).join('')}</div></section>`;
    write(pg.url, layout(pg.title, pg.desc, pg.url, body, { image: pg.image || CFG.ogImage, ld: [bcLd(crumbs)], extraHead: pg.head || '', active: pg.url }));
  }

  // tìm kiếm
  write('/tim-kiem/', layout('Tìm kiếm', `Tìm bài viết trên ${CFG.name}.`, '/tim-kiem/',
    '<section class="wrap-narrow list-head"><h1>Tìm kiếm bài viết</h1><form class="search" role="search" action="/tim-kiem/"><input type="search" name="q" placeholder="Nhập từ khoá, ví dụ: quán cafe, mùa hoa…" aria-label="Từ khoá" autofocus><button>Tìm</button></form><div id="results" class="grid" aria-live="polite"></div></section>',
    { robots: 'noindex, follow', active: '/tim-kiem/' }));
  files.set('search.json', JSON.stringify(posts.map(p => ({ t: p.title, u: p.url, i: p.image, c: catName(p), d: vnDate(p._d), s: p.desc, k: p.kw || '' }))));
  OUT.add('search.json');

  // 404
  write('/404.html', layout('Không tìm thấy trang', 'Trang bạn tìm không tồn tại.', '/404.html',
    `<section class="wrap-narrow list-head"><h1>Không tìm thấy trang</h1><p>Trang này đã đổi địa chỉ hoặc không còn. Thử tìm bài khác nhé:</p><form class="search" action="/tim-kiem/"><input type="search" name="q" aria-label="Từ khoá"><button>Tìm</button></form></section><section class="wrap"><h2 class="sec">Bài mới</h2><div class="grid">${posts.slice(0, 6).map(q => card(q)).join('')}</div></section>`,
    { robots: 'noindex' }));

  // ---------- tài nguyên ----------
  files.set(`${ASSETS}/style.css`, CSS);
  files.set(`${ASSETS}/site.js`, JS);

  // ---------- sitemap, RSS, robots ----------
  const vnNow = new Date(now + 7 * 3600e3);
  const today = `${vnNow.getUTCFullYear()}-${pad(vnNow.getUTCMonth() + 1)}-${pad(vnNow.getUTCDate())}T00:00:00+07:00`;
  const nowIso = `${today.slice(0, 10)}T${pad(vnNow.getUTCHours())}:${pad(vnNow.getUTCMinutes())}:${pad(vnNow.getUTCSeconds())}+07:00`;
  let urls = [[BASE + LIST, posts.length ? posts[0]._m.iso : nowIso, null]];
  urls = urls.concat((CFG.extraUrls || []).map(u => [BASE + u, today, null]));
  urls = urls.concat(posts.map(p => [BASE + p.url, p._m.iso, p.image]));
  urls = urls.concat(Object.keys(cats).filter(s => byCat[s] && byCat[s].length).map(s => [BASE + `/category/${s}/`, byCat[s][0]._m.iso, null]));
  urls = urls.concat(pages.map(pg => [BASE + pg.url, parseDate(pg.modified || '2026-12-20').iso, null]));
  const sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">'];
  for (const [loc, lm, img] of urls) sm.push(`<url><loc>${xe(loc)}</loc><lastmod>${lm}</lastmod>${img ? `<image:image><image:loc>${xe(img.startsWith('/') ? BASE + img : img)}</image:loc></image:image>` : ''}</url>`);
  sm.push('</urlset>');
  files.set('sitemap.xml', sm.join('\n'));
  let rss = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${xe(CFG.name)}</title><link>${BASE}/</link><description>${xe(CFG.description)}</description><language>vi</language><atom:link href="${BASE}/feed.xml" rel="self" type="application/rss+xml"/>`;
  for (const p of posts.slice(0, 30)) rss += `<item><title>${xe(p.title)}</title><link>${BASE}${p.url}</link><guid>${BASE}${p.url}</guid><pubDate>${rfc822(p._d)}</pubDate><category>${xe(catName(p))}</category><description>${xe(p.desc)}</description></item>`;
  files.set('feed.xml', rss + '</channel></rss>');
  if (!CFG.keepRobots) files.set('robots.txt', `User-agent: *\nAllow: /\nDisallow: /tim-kiem/\nDisallow: /wp-admin/\n\nSitemap: ${BASE}/sitemap.xml\n`);

  // khối "bài mới" trên trang chủ riêng: thay danh sách giữa hai mốc
  const hl = CFG.homeLatest;
  if (hl && fs.existsSync(path.join(ROOT, hl.file))) {
    const h = read(path.join(ROOT, hl.file));
    let items = '';
    for (const p of posts.slice(0, hl.count || 6)) {
      const sz = imgSize(p.image) || [1200, 630];
      items += `<li><div class="wp-block-latest-posts__featured-image"><a href="${E(p.url)}" aria-label="${E(p.title)}"><img loading="lazy" decoding="async" width="${sz[0]}" height="${sz[1]}" src="${E(p.image)}" alt="${E(p.title)}"></a></div>`
        + `<a class="wp-block-latest-posts__post-title" href="${E(p.url)}">${E(p.title)}</a><time datetime="${p._d.iso}" class="wp-block-latest-posts__post-date">${vnDate(p._d)}</time></li>\n`;
    }
    const m = /(<ul class="wp-block-latest-posts__list[^>]*>)[\s\S]*?(<\/ul>)/.exec(h);
    if (m) files.set(hl.file, h.slice(0, m.index) + m[1] + items + m[2] + h.slice(m.index + m[0].length));
  }

  // ---------- chuyển hướng ----------
  const red = new Map(Object.entries({ '/feed/': '/feed.xml', '/sitemap_index.xml': '/sitemap.xml', '/wp-sitemap.xml': '/sitemap.xml', '/post-sitemap.xml': '/sitemap.xml', '/page-sitemap.xml': '/sitemap.xml', '/category-sitemap.xml': '/sitemap.xml', '/search/': '/tim-kiem/' }));
  const src = path.join(ROOT, '_redirects.src.json');
  if (fs.existsSync(src)) for (let [k, v] of Object.entries(JSON.parse(read(src)))) { if (v.startsWith('/category/') && cats[v.split('/')[2]] === undefined) v = '/'; red.set(k, v); }
  for (const p of posts) { for (const old of p.oldUrls || []) red.set(old, p.url); red.delete(p.url); }
  for (const p of posts) if (p.id) red.set('?p=' + String(p.id), p.url);
  if (CFG.redirectPrefixes) red.set('_prefix', CFG.redirectPrefixes);
  files.set('_redirects.json', JSON.stringify(Object.fromEntries(red)));

  // trang do lần dựng trước (trong nhánh) tạo nhưng nay không còn
  const removed = [];
  const man = path.join(TOOLS, '.generated');
  if (fs.existsSync(man)) for (const rel of read(man).split('\n')) if (rel && !OUT.has(rel) && rel.endsWith('index.html')) removed.push(rel);
  return { files, removed, posts, cfg: CFG, byUrl };
}

module.exports = { build, slugify, stripTags, parseDate, sizeOf, E };

// chạy tay để kiểm tra: node sgblog-gen.js <thư mục nhánh nội dung>  (in ra các file khác với bản đang có)
if (require.main === module) {
  const root = path.resolve(process.argv[2] || '.');
  const t = Date.now(), r = build({ root });
  let diff = 0, same = 0;
  for (const [rel, c] of r.files) { let cur = null; try { cur = fs.readFileSync(path.join(root, rel), 'utf8'); } catch (e) {} if (cur === c) same++; else { diff++; if (diff <= 40) console.log('KHÁC', rel); } }
  console.log(`${r.posts.length} bài, ${r.files.size} tệp, giống ${same}, khác ${diff}, bỏ ${r.removed.length}, ${Date.now() - t} ms`);
}
