#!/usr/bin/env python3
"""Bộ dựng blog tĩnh chuẩn SEO dùng chung (thanhphodalat.com, dalatmap.com).

Cách dùng: python3 _tools/gen.py <thư mục gốc của nhánh nội dung>
Đầu vào trong thư mục gốc:
  _site.json        cấu hình site
  _posts/*.json     mỗi bài một file
  _pages/*.json     trang tĩnh (giới thiệu, liên hệ…), tuỳ chọn
  _redirects.src.json  chuyển hướng thêm (đường dẫn cũ -> mới), tuỳ chọn
Đầu ra: toàn bộ HTML, sitemap.xml, feed.xml, robots.txt, search.json, _redirects.json ngay trong thư mục gốc.
"""
import datetime as dt
import glob
import hashlib
import html
import json
import math
import os
import re
import shutil
import sys
import unicodedata

ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else '.')
TOOLS = os.path.dirname(os.path.abspath(__file__))
CFG = json.load(open(os.path.join(ROOT, '_site.json'), encoding='utf-8'))
BASE = 'https://' + CFG['domain']
PER_PAGE = CFG.get('perPage', 12)
LIST = CFG.get('listPath', '/')  # trang danh sách bài (trang chủ blog)
ASSETS = CFG.get('assetDir', 'assets')
TZ = dt.timezone(dt.timedelta(hours=7))
E = lambda s: html.escape(str(s or ''), quote=True)

try:
    from PIL import Image, ImageDraw, ImageFont
except Exception:  # Pillow không bắt buộc
    Image = None


def slugify(s):
    s = unicodedata.normalize('NFD', s.replace('đ', 'd').replace('Đ', 'D'))
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn').lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')[:80]


def parse_date(s):
    d = dt.datetime.fromisoformat(s)
    return d if d.tzinfo else d.replace(tzinfo=TZ)


def vn_date(d):
    return f'{d.day:02d}/{d.month:02d}/{d.year}'


def strip_tags(h):
    return html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', h))).strip()


# ---------- nạp bài ----------
posts = []
for f in sorted(glob.glob(os.path.join(ROOT, '_posts', '*.json'))):
    p = json.load(open(f, encoding='utf-8'))
    if p.get('draft'):
        continue
    p['_d'] = parse_date(p['date'])
    if p['_d'] > dt.datetime.now(TZ) + dt.timedelta(minutes=5):
        continue  # bài hẹn giờ
    p['_m'] = parse_date(p.get('modified') or p['date'])
    if not p.get('slug'):
        p['slug'] = slugify(p['title'])
    if not p.get('url'):
        p['url'] = CFG.get('permalink', '/{y}/{m}/{d}/{slug}/').format(y=f"{p['_d']:%Y}", m=f"{p['_d']:%m}", d=f"{p['_d']:%d}", slug=p['slug'])
    p['cat'] = p.get('cat') or list(next(iter(CFG['cats'].items())))
    posts.append(p)
posts.sort(key=lambda p: p['_d'], reverse=True)
pages = [json.load(open(f, encoding='utf-8')) for f in sorted(glob.glob(os.path.join(ROOT, '_pages', '*.json')))]
cats = CFG['cats']  # slug -> tên
CAT_DESC = CFG.get('catDesc', {})

# ---------- ảnh ----------
SIZE_CACHE = {}


def img_size(url):
    if not url or not url.startswith('/') or Image is None:
        return None
    if url in SIZE_CACHE:
        return SIZE_CACHE[url]
    fp = os.path.join(ROOT, url.lstrip('/').split('?')[0])
    try:
        with Image.open(fp) as im:
            SIZE_CACHE[url] = im.size
    except Exception:
        SIZE_CACHE[url] = None
    return SIZE_CACHE[url]


def font(size, bold=True):
    for f in [os.path.join(TOOLS, 'fonts', 'DejaVuSerif-Bold.ttf' if bold else 'DejaVuSans.ttf'),
              '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']:
        if os.path.exists(f):
            return ImageFont.truetype(f, size)
    return ImageFont.load_default()


def make_cover(p):
    """Ảnh bìa 1200x630 có tiêu đề cho bài chưa có ảnh (dùng cho OG và thẻ bài)."""
    rel = f"/covers/{p['slug']}.jpg"
    fp = os.path.join(ROOT, rel.lstrip('/'))
    if os.path.exists(fp):
        return rel
    if Image is None:
        return None
    os.makedirs(os.path.dirname(fp), exist_ok=True)
    c1, c2 = CFG['coverColors']
    W, H = 1200, 630
    im = Image.new('RGB', (W, H), c1)
    d = ImageDraw.Draw(im)
    a = tuple(int(c1[i:i + 2], 16) for i in (1, 3, 5))
    b = tuple(int(c2[i:i + 2], 16) for i in (1, 3, 5))
    for y in range(H):
        t = y / H
        d.line([(0, y), (W, y)], fill=tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3)))
    seed = int(hashlib.md5(p['slug'].encode()).hexdigest()[:8], 16)
    for i in range(14):  # hoạ tiết đồi thông / cánh hoa nhẹ
        x = (seed >> (i % 24)) % W
        r = 40 + (seed >> (i % 13)) % 140
        d.ellipse([x - r, H - r // 2 - (i * 37) % 200, x + r, H + r], fill=tuple(min(255, v + 14) for v in b))
    f1, f2 = font(60), font(28, False)
    words, lines, cur = p['title'].split(), [], ''
    for w in words:
        t = (cur + ' ' + w).strip()
        if d.textlength(t, font=f1) > W - 160:
            lines.append(cur); cur = w
        else:
            cur = t
    lines.append(cur)
    lines = lines[:5]
    y = (H - len(lines) * 76) // 2 - 10
    for ln in lines:
        d.text((80, y), ln, font=f1, fill='#ffffff')
        y += 76
    d.text((80, 60), cats.get(p['cat'][0], p['cat'][1]).upper(), font=f2, fill='#ffffffcc')
    d.text((80, H - 80), CFG['domain'], font=f2, fill='#ffffff')
    im.save(fp, 'JPEG', quality=86)
    return rel


for p in posts:
    if not p.get('image'):
        p['image'] = make_cover(p)
    p['_text'] = strip_tags(p['html'])
    p['_words'] = len(p['_text'].split())
    p['_read'] = max(1, round(p['_words'] / 220))
    if not p.get('desc'):
        t = p['_text']
        p['desc'] = (t[:155].rsplit(' ', 1)[0] + '…') if len(t) > 158 else t


# ---------- xử lý nội dung bài ----------
def prep_body(p):
    h = p['html']
    toc, seen = [], set()

    def hid(m):
        lvl, attrs, inner = m.group(1), m.group(2) or '', m.group(3)
        txt = strip_tags(inner)
        i = slugify(txt) or 'muc'
        while i in seen:
            i += '-2'
        seen.add(i)
        if lvl == '2':
            toc.append((i, txt))
        attrs = re.sub(r'\s*id="[^"]*"', '', attrs)
        return f'<h{lvl}{attrs} id="{i}">{inner}</h{lvl}>'
    h = re.sub(r'<h([23])(\s[^>]*)?>(.*?)</h\1>', hid, h, flags=re.S | re.I)
    h = re.sub(r'<h1(\s[^>]*)?>(.*?)</h1>', r'<h2>\2</h2>', h, flags=re.S | re.I)  # chỉ một h1 mỗi trang
    n = [0]

    def im(m):
        tag = m.group(0)
        n[0] += 1
        if 'loading=' not in tag:
            tag = tag[:-1].rstrip('/') + ' loading="lazy" decoding="async">'
        src = re.search(r'src="([^"]+)"', tag)
        if src and 'width=' not in tag:
            sz = img_size(src.group(1))
            if sz:
                tag = tag[:-1] + f' width="{sz[0]}" height="{sz[1]}">'
        if re.search(r'alt=""', tag) or 'alt=' not in tag:
            tag = re.sub(r'\salt=""', '', tag)
            tag = tag[:-1] + f' alt="{E(p["title"])} - ảnh {n[0]}">'
        return tag
    h = re.sub(r'<img\b[^>]*>', im, h, flags=re.I)
    h = re.sub(r'<a\s([^>]*href="https?://(?!(?:www\.)?' + re.escape(CFG['domain']) + r')[^"]*"[^>]*)>',
               lambda m: '<a ' + m.group(1) + ('' if 'rel=' in m.group(1) else ' rel="noopener" target="_blank"') + '>', h)
    return h, toc


# ---------- khung trang ----------
CSS = open(os.path.join(TOOLS, 'style.css'), encoding='utf-8').read()
if CFG.get('theme'):
    CSS += '\n:root{' + ';'.join(f'--{k}:{v}' for k, v in CFG['theme'].items()) + '}\n'
if CFG.get('themeCss'):  # lớp giao diện riêng của site, ghi đè style.css
    CSS += '\n' + open(os.path.join(TOOLS, CFG['themeCss']), encoding='utf-8').read()
CSS_HASH = hashlib.md5(CSS.encode()).hexdigest()[:8]
JS = open(os.path.join(TOOLS, 'site.js'), encoding='utf-8').read()
JS_HASH = hashlib.md5(JS.encode()).hexdigest()[:8]


def org_ld():
    return {'@type': 'Organization', '@id': BASE + '/#org', 'name': CFG['publisher'], 'url': CFG.get('publisherUrl', BASE),
            'logo': {'@type': 'ImageObject', 'url': BASE + CFG.get('orgLogo', '/logo.png')}}


def layout(title, desc, path, body, *, image=None, ld=None, og_type='website', robots='index, follow, max-image-preview:large', extra_head='', active=''):
    canon = BASE + path
    img = image and (BASE + image if image.startswith('/') else image)
    def _live(u):  # ẩn mục menu trỏ tới chuyên mục chưa có bài
        m_ = re.match(r'^/category/([^/]+)/$', u)
        return not m_ or bool(by_cat.get(m_.group(1)))
    nav = ''.join(f'<a href="{E(u)}"{" aria-current=page" if u == active else ""}>{E(l)}</a>' for l, u in CFG['nav'] if _live(u))
    lds = [{'@context': 'https://schema.org', '@graph': [org_ld(), {'@type': 'WebSite', '@id': BASE + '/#web', 'url': BASE + '/', 'name': CFG['name'], 'inLanguage': 'vi-VN', 'publisher': {'@id': BASE + '/#org'},
            'potentialAction': {'@type': 'SearchAction', 'target': BASE + '/tim-kiem/?q={q}', 'query-input': 'required name=q'}}] + (ld or [])}]
    foot_cats = ''.join(f'<li><a href="/category/{s}/">{E(n)}</a></li>' for s, n in cats.items() if by_cat.get(s))
    foot_pages = ''.join(f'<li><a href="{E(u)}">{E(l)}</a></li>' for l, u in CFG.get('footLinks', []))
    ga = CFG.get('ga4')
    ga_tag = f'<script async src="https://www.googletagmanager.com/gtag/js?id={ga}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments)}}gtag("js",new Date());gtag("config","{ga}")</script>' if ga else ''
    full_title = title if CFG['name'] in title else f'{title} | {CFG["name"]}'
    return f'''<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{E(full_title)}</title>
<meta name="description" content="{E(desc)}">
<link rel="canonical" href="{E(canon)}">
<meta name="robots" content="{robots}">
<meta property="og:locale" content="vi_VN">
<meta property="og:type" content="{og_type}">
<meta property="og:site_name" content="{E(CFG['name'])}">
<meta property="og:title" content="{E(title)}">
<meta property="og:description" content="{E(desc)}">
<meta property="og:url" content="{E(canon)}">
{f'<meta property="og:image" content="{E(img)}"><meta name="twitter:image" content="{E(img)}">' if img else ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="{CFG['themeColor']}">
<link rel="icon" href="{CFG.get('favicon', '/favicon.svg')}">
<link rel="apple-touch-icon" href="{CFG.get('orgLogo', '/logo.png')}">
<link rel="alternate" type="application/rss+xml" title="{E(CFG['name'])}" href="{BASE}/feed.xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="{CFG.get('fontsHref', 'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;700&family=Lora:wght@600;700&display=swap')}">
<link rel="stylesheet" href="/{ASSETS}/style.css?v={CSS_HASH}">
{extra_head}
<script type="application/ld+json">{json.dumps(lds[0], ensure_ascii=False)}</script>
{ga_tag}
</head>
<body>
<a class="skip" href="#main">Bỏ qua menu</a>
<header class="top">
 <div class="wrap top-in">
  <a class="brand" href="/" aria-label="{E(CFG['name'])} - Trang chủ">{CFG.get('logoImgHtml') or '<img src="/favicon.svg" width="34" height="34" alt="">'}<span>{CFG['logoHtml']}</span></a>
  <button class="menu-btn" aria-label="Mở menu" aria-expanded="false" aria-controls="nav">☰</button>
  <nav id="nav" class="nav" aria-label="Menu chính">{nav}<a class="search-link" href="/tim-kiem/" aria-label="Tìm kiếm">⌕</a></nav>{CFG.get('headExtra', '')}
 </div>
</header>
<main id="main">{body}</main>
<footer class="foot">
 <div class="wrap foot-in">
  <div><p class="foot-brand">{CFG['logoHtml'] or E(CFG['name'])}</p><p>{E(CFG['about'])}</p></div>
  <div><h2>Chuyên mục</h2><ul>{foot_cats}</ul></div>
  <div><h2>Thông tin</h2><ul>{foot_pages}<li><a href="/feed.xml">RSS</a></li><li><a href="/sitemap.xml">Sơ đồ trang</a></li></ul></div>
 </div>
 <p class="wrap copy">© {dt.date.today().year} {E(CFG['name'])} · Thực hiện bởi <a href="{E(CFG.get('publisherUrl', BASE))}">{E(CFG['publisher'])}</a></p>
</footer>
<script src="/{ASSETS}/site.js?v={JS_HASH}" defer></script>
</body>
</html>'''


def card(p, big=False, eager=False):
    sz = img_size(p['image']) or (1200, 630)
    cname = cats.get(p['cat'][0], p['cat'][1])
    return f'''<article class="card{' card-big' if big else ''}">
 <a class="card-img" href="{E(p['url'])}" tabindex="-1" aria-hidden="true"><img src="{E(p['image'])}" alt="{E(p.get('imageAlt') or p['title'])}" width="{sz[0]}" height="{sz[1]}" {'fetchpriority="high"' if eager else 'loading="lazy" decoding="async"'}></a>
 <div class="card-body">
  <a class="tag" href="/category/{E(p['cat'][0])}/">{E(cname)}</a>
  <h{'2' if big else '3'} class="card-title"><a href="{E(p['url'])}">{E(p['title'])}</a></h{'2' if big else '3'}>
  {f'<p class="card-desc">{E(p["desc"])}</p>' if big else ''}
  <p class="meta"><time datetime="{p['_d'].isoformat()}">{vn_date(p['_d'])}</time> · {p['_read']} phút đọc</p>
 </div>
</article>'''


def pager(base, page, total):
    if total <= 1:
        return ''
    u = lambda n: base if n == 1 else f'{base}page/{n}/'
    items = []
    if page > 1:
        items.append(f'<a rel="prev" href="{u(page - 1)}">← Mới hơn</a>')
    for n in range(1, total + 1):
        if n == page:
            items.append(f'<span aria-current="page">{n}</span>')
        elif n in (1, total) or abs(n - page) <= 2:
            items.append(f'<a href="{u(n)}">{n}</a>')
        elif abs(n - page) == 3:
            items.append('<span>…</span>')
    if page < total:
        items.append(f'<a rel="next" href="{u(page + 1)}">Cũ hơn →</a>')
    return '<nav class="pager" aria-label="Phân trang">' + ''.join(items) + '</nav>'


def write(path, content):
    fp = os.path.join(ROOT, path.lstrip('/'))
    if path.endswith('/'):
        fp = os.path.join(fp, 'index.html')
    os.makedirs(os.path.dirname(fp), exist_ok=True)
    with open(fp, 'w', encoding='utf-8') as f:
        f.write(content)
    OUT.add(os.path.relpath(fp, ROOT))


def bc_ld(items):
    return {'@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': BASE + u} for i, (n, u) in enumerate(items)]}


def bc_html(items):
    return '<nav class="crumbs" aria-label="Breadcrumb">' + ' › '.join(f'<a href="{E(u)}">{E(n)}</a>' for n, u in items[:-1]) + f' › <span>{E(items[-1][0])}</span></nav>'


# ---------- dọn đầu ra cũ ----------
MANIFEST = os.path.join(ROOT, '_tools', '.generated')
OUT = set()
old_out = set(open(MANIFEST).read().split('\n')) if os.path.exists(MANIFEST) else set()

HOME_CRUMBS = [('Trang chủ', '/')] + ([(CFG.get('listName', 'Blog'), LIST)] if LIST != '/' else [])
# ---------- trang bài ----------
by_cat = {}
for p in posts:
    by_cat.setdefault(p['cat'][0], []).append(p)
for i, p in enumerate(posts):
    body, toc = prep_body(p)
    cname = cats.get(p['cat'][0], p['cat'][1])
    crumbs = HOME_CRUMBS + [(cname, f"/category/{p['cat'][0]}/"), (p['title'], p['url'])]
    rel = [q for q in by_cat.get(p['cat'][0], []) if q is not p][:4]
    if len(rel) < 4:
        rel += [q for q in posts if q is not p and q not in rel][:4 - len(rel)]
    newer, older = (posts[i - 1] if i > 0 else None), (posts[i + 1] if i + 1 < len(posts) else None)
    sz = img_size(p['image']) or (1200, 630)
    img_abs = BASE + p['image'] if p['image'].startswith('/') else p['image']
    art = {'@type': 'BlogPosting', '@id': BASE + p['url'] + '#article', 'mainEntityOfPage': BASE + p['url'], 'headline': p['title'][:110], 'description': p['desc'],
           'image': {'@type': 'ImageObject', 'url': img_abs, 'width': sz[0], 'height': sz[1]}, 'datePublished': p['_d'].isoformat(), 'dateModified': p['_m'].isoformat(),
           'author': {'@type': 'Organization', 'name': CFG.get('author', CFG['name']), 'url': BASE + '/gioi-thieu/'}, 'publisher': {'@id': BASE + '/#org'},
           'articleSection': cname, 'wordCount': p['_words'], 'inLanguage': 'vi-VN'}
    if p.get('kw'):
        art['keywords'] = p['kw']
    ld = [art, bc_ld(crumbs)]
    faq_html = ''
    if p.get('faq'):
        ld.append({'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': f['q'], 'acceptedAnswer': {'@type': 'Answer', 'text': f['a']}} for f in p['faq']]})
        faq_html = '<section class="faq"><h2 id="hoi-dap">Câu hỏi thường gặp</h2>' + ''.join(f'<details><summary>{E(f["q"])}</summary><p>{E(f["a"])}</p></details>' for f in p['faq']) + '</section>'
        toc.append(('hoi-dap', 'Câu hỏi thường gặp'))
    toc_html = ('<details class="toc" open><summary>Nội dung bài viết</summary><ol>' + ''.join(f'<li><a href="#{i_}">{E(t)}</a></li>' for i_, t in toc) + '</ol></details>') if len(toc) >= 3 else ''
    tags = ''.join(f'<li>#{E(n)}</li>' for s, n in p.get('tags', [])[:12])
    share = f'''<div class="share"><span>Chia sẻ:</span><a rel="noopener" target="_blank" href="https://www.facebook.com/sharer/sharer.php?u={E(BASE + p['url'])}">Facebook</a><a rel="noopener" target="_blank" href="https://zalo.me/share?u={E(BASE + p['url'])}">Zalo</a><button type="button" data-copy="{E(BASE + p['url'])}">Sao chép link</button></div>'''
    nav_pn = '<nav class="pn">' + (f'<a href="{E(newer["url"])}"><small>Bài mới hơn</small>{E(newer["title"])}</a>' if newer else '<span></span>') + (f'<a class="r" href="{E(older["url"])}"><small>Bài cũ hơn</small>{E(older["title"])}</a>' if older else '') + '</nav>'
    page = f'''<article class="post wrap-narrow">
 {bc_html(crumbs)}
 <header class="post-head">
  <a class="tag" href="/category/{E(p['cat'][0])}/">{E(cname)}</a>
  <h1>{E(p['title'])}</h1>
  <p class="meta">Đăng <time datetime="{p['_d'].isoformat()}">{vn_date(p['_d'])}</time>{f' · cập nhật <time datetime="{p["_m"].isoformat()}">{vn_date(p["_m"])}</time>' if p['_m'].date() > p['_d'].date() else ''} · {p['_read']} phút đọc</p>
 </header>
 <figure class="hero"><img src="{E(p['image'])}" alt="{E(p.get('imageAlt') or p['title'])}" width="{sz[0]}" height="{sz[1]}" fetchpriority="high"></figure>
 {toc_html}
 <div class="content">{body}</div>
 {faq_html}
 {f'<ul class="tags">{tags}</ul>' if tags else ''}
 {share}
 {nav_pn}
</article>
<section class="wrap related"><h2>Có thể bạn quan tâm</h2><div class="grid">{''.join(card(q) for q in rel)}</div></section>'''
    head = f'<meta property="article:published_time" content="{p["_d"].isoformat()}"><meta property="article:modified_time" content="{p["_m"].isoformat()}"><meta property="article:section" content="{E(cname)}">'
    write(p['url'], layout(p.get('seotitle') or p['title'], p['desc'], p['url'], page, image=p['image'], ld=ld, og_type='article', extra_head=head))


# ---------- danh sách (trang chủ, chuyên mục) ----------
def listing(base, items, title, desc, h1, intro, crumbs=None, home=False):
    total = max(1, math.ceil(len(items) / PER_PAGE))
    for n in range(1, total + 1):
        chunk = items[(n - 1) * PER_PAGE: n * PER_PAGE]
        path = base if n == 1 else f'{base}page/{n}/'
        parts = []
        if crumbs and n == 1:
            parts.append(f'<div class="wrap">{bc_html(crumbs)}</div>')
        if home and n == 1 and CFG.get('homeTemplate'):  # trang chủ dựng từ khuôn riêng, chỉ chèn bài mới
            t_ = open(os.path.join(TOOLS, CFG['homeTemplate']), encoding='utf-8').read()
            more_ = ''.join(f'<a class="btn-line" href="/category/{s}/">{E(nm)}</a>' for s, nm in list(cats.items())[:2] if by_cat.get(s))
            parts.append(t_.replace('%%POSTS%%', ''.join(card(q) for q in chunk[:6])).replace('%%MORE%%', f'<div class="hd-act">{more_}</div>'))
        elif home and n == 1 and chunk:
            parts.append(f'<section class="wrap lead"><h1 class="sr">{E(h1)}</h1>{card(chunk[0], big=True, eager=True)}<div class="lead-side">{"".join(card(q) for q in chunk[1:4])}</div></section>')
            parts.append(f'<section class="wrap intro-band"><p>{intro}</p></section>')
            rest = chunk[4:]
            parts.append(f'<section class="wrap"><h2 class="sec">Bài mới nhất</h2><div class="grid">{"".join(card(q) for q in rest)}</div></section>')
            for s, nm in cats.items():
                cp = by_cat.get(s, [])
                if len(cp) >= 3:
                    parts.append(f'<section class="wrap"><h2 class="sec"><a href="/category/{s}/">{E(nm)} <span>Xem tất cả →</span></a></h2><div class="grid grid-4">{"".join(card(q) for q in cp[:4])}</div></section>')
        else:
            hh = h1 if n == 1 else f'{h1} - Trang {n}'
            parts.append(f'<section class="wrap list-head"><h1>{E(hh)}</h1>{f"<p>{intro}</p>" if n == 1 and intro else ""}</section>')
            first = n == 1
            parts.append(f'<section class="wrap"><div class="grid">{"".join(card(q, eager=first and k == 0) for k, q in enumerate(chunk)) or "<p>Chưa có bài viết.</p>"}</div></section>')
        if home and n == 1 and CFG.get('homeTemplate') and total == 1 and len(items) > 6:
            parts.append('<section class="wrap"><h2 class="sec">Bài khác</h2><div class="grid">' + ''.join(card(q) for q in chunk[6:]) + '</div></section>')
        parts.append(f'<div class="wrap">{pager(base, n, total)}</div>')
        ld = [{'@type': 'CollectionPage', 'url': BASE + path, 'name': title, 'isPartOf': {'@id': BASE + '/#web'}}]
        if crumbs:
            ld.append(bc_ld(crumbs))
        prevnext = (f'<link rel="prev" href="{BASE}{base if n == 2 else f"{base}page/{n - 1}/"}">' if n > 1 else '') + (f'<link rel="next" href="{BASE}{base}page/{n + 1}/">' if n < total else '')
        tpl_ = home and n == 1 and CFG.get('homeTemplate')
        if tpl_:
            hj_ = open(os.path.join(TOOLS, 'home.js'), encoding='utf-8').read()
            os.makedirs(os.path.join(ROOT, ASSETS), exist_ok=True)
            open(os.path.join(ROOT, ASSETS, 'home.js'), 'w', encoding='utf-8').write(hj_)
            v_ = hashlib.md5(hj_.encode()).hexdigest()[:8]
            prevnext += CFG.get('homeHead', '') + f'<script defer src="/{ASSETS}/home.js?v={v_}"></script>'
        write(path, layout(title if n == 1 else f'{title} - Trang {n}', desc, path, ''.join(parts), image=(CFG.get('ogImage') if tpl_ else None) or (chunk[0]['image'] if chunk else CFG.get('ogImage')), ld=ld, extra_head=prevnext, active=base))


listing(LIST, posts, CFG['homeTitle'], CFG['description'], CFG['homeH1'], CFG['homeIntro'], home=True)
for s, nm in cats.items():
    if not by_cat.get(s):
        continue  # chuyên mục chưa có bài thì chưa tạo trang
    listing(f'/category/{s}/', by_cat.get(s, []), f'{nm} - {CFG["name"]}', CAT_DESC.get(s, f'Tổng hợp bài viết {nm} mới nhất trên {CFG["name"]}.'), nm, E(CAT_DESC.get(s, '')),
            crumbs=HOME_CRUMBS + [(nm, f'/category/{s}/')])

# ---------- trang tĩnh ----------
for pg in pages:
    crumbs = [('Trang chủ', '/'), (pg['title'], pg['url'])]
    h1_ = E(pg.get('h1') or pg['title'])
    head_ = (f'<header class="branch-hero" style="--bc:{pg["accent"]}"><h1>{h1_}</h1><p>{E(pg.get("lead", ""))}</p></header>' if pg.get('accent')
             else f'<header class="post-head"><h1>{h1_}</h1></header>')
    body = f'<article class="post wrap-narrow">{bc_html(crumbs)}{head_}<div class="content">{pg["html"]}</div></article>'
    lc = pg.get('latestCat')  # trang nhánh: kèm bài mới nhất của một chuyên mục
    if lc and by_cat.get(lc):
        body += f'<section class="wrap related"><h2 class="sec"><a href="/category/{lc}/">Bài mới từ {E(cats.get(lc, lc))} <span>Xem tất cả {len(by_cat[lc])} bài →</span></a></h2><div class="grid">{"".join(card(q) for q in by_cat[lc][:pg.get("latestCount", 9)])}</div></section>'
    write(pg['url'], layout(pg['title'], pg['desc'], pg['url'], body, image=pg.get('image') or CFG.get('ogImage'), ld=[bc_ld(crumbs)], extra_head=pg.get('head', ''), active=pg['url']))

# khung trang cho các trang do máy chủ dựng (ví dụ trang từng điểm hoa): cùng đầu, chân, menu với blog
if CFG.get('shellPath'):
    fp_ = os.path.join(ROOT, CFG['shellPath'].lstrip('/'))
    os.makedirs(os.path.dirname(fp_), exist_ok=True)
    open(fp_, 'w', encoding='utf-8').write(layout('%%TITLE%%', '%%DESC%%', '%%PATH%%', '%%BODY%%', image='%%IMAGE%%', extra_head='%%HEAD%%', active=CFG.get('shellActive', '')))

# tìm kiếm
write('/tim-kiem/', layout('Tìm kiếm', f'Tìm bài viết trên {CFG["name"]}.', '/tim-kiem/',
      '<section class="wrap-narrow list-head"><h1>Tìm kiếm bài viết</h1><form class="search" role="search" action="/tim-kiem/"><input type="search" name="q" placeholder="Nhập từ khoá, ví dụ: quán cafe, mùa hoa…" aria-label="Từ khoá" autofocus><button>Tìm</button></form><div id="results" class="grid" aria-live="polite"></div></section>',
      robots='noindex, follow', active='/tim-kiem/'))
with open(os.path.join(ROOT, 'search.json'), 'w', encoding='utf-8') as f:
    json.dump([{'t': p['title'], 'u': p['url'], 'i': p['image'], 'c': cats.get(p['cat'][0], p['cat'][1]), 'd': vn_date(p['_d']), 's': p['desc'], 'k': p.get('kw', '')} for p in posts], f, ensure_ascii=False, separators=(',', ':'))
OUT.add('search.json')

# 404
write('/404.html', layout('Không tìm thấy trang', 'Trang bạn tìm không tồn tại.', '/404.html',
      f'<section class="wrap-narrow list-head"><h1>Không tìm thấy trang</h1><p>Trang này đã đổi địa chỉ hoặc không còn. Thử tìm bài khác nhé:</p><form class="search" action="/tim-kiem/"><input type="search" name="q" aria-label="Từ khoá"><button>Tìm</button></form></section><section class="wrap"><h2 class="sec">Bài mới</h2><div class="grid">{"".join(card(q) for q in posts[:6])}</div></section>',
      robots='noindex'))


# ---------- tài nguyên ----------
os.makedirs(os.path.join(ROOT, ASSETS), exist_ok=True)
open(os.path.join(ROOT, ASSETS, 'style.css'), 'w', encoding='utf-8').write(CSS)
open(os.path.join(ROOT, ASSETS, 'site.js'), 'w', encoding='utf-8').write(JS)

# ---------- sitemap, RSS, robots ----------
def xe(s):
    return html.escape(str(s), quote=False)


urls = [(BASE + LIST, posts[0]['_m'] if posts else dt.datetime.now(TZ), None)]
urls += [(BASE + u_, dt.datetime.now(TZ).replace(hour=0, minute=0, second=0, microsecond=0), None) for u_ in CFG.get('extraUrls', [])]
urls += [(BASE + p['url'], p['_m'], p['image']) for p in posts]
urls += [(BASE + f'/category/{s}/', by_cat[s][0]['_m'], None) for s in cats if by_cat.get(s)]
urls += [(BASE + pg['url'], parse_date(pg.get('modified', '2026-12-20')), None) for pg in pages]
sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">']
for loc, lm, img in urls:
    im = f'<image:image><image:loc>{xe(BASE + img if img.startswith("/") else img)}</image:loc></image:image>' if img else ''
    sm.append(f'<url><loc>{xe(loc)}</loc><lastmod>{lm.isoformat(timespec="seconds")}</lastmod>{im}</url>')
sm.append('</urlset>')
open(os.path.join(ROOT, 'sitemap.xml'), 'w', encoding='utf-8').write('\n'.join(sm))
rss = [f'<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>{xe(CFG["name"])}</title><link>{BASE}/</link><description>{xe(CFG["description"])}</description><language>vi</language><atom:link href="{BASE}/feed.xml" rel="self" type="application/rss+xml"/>']
for p in posts[:30]:
    rss.append(f'<item><title>{xe(p["title"])}</title><link>{BASE}{p["url"]}</link><guid>{BASE}{p["url"]}</guid><pubDate>{p["_d"].strftime("%a, %d %b %Y %H:%M:%S %z")}</pubDate><category>{xe(cats.get(p["cat"][0], p["cat"][1]))}</category><description>{xe(p["desc"])}</description></item>')
rss.append('</channel></rss>')
open(os.path.join(ROOT, 'feed.xml'), 'w', encoding='utf-8').write(''.join(rss))
if not CFG.get('keepRobots'):
    open(os.path.join(ROOT, 'robots.txt'), 'w').write(f'User-agent: *\nAllow: /\nDisallow: /tim-kiem/\nDisallow: /wp-admin/\n\nSitemap: {BASE}/sitemap.xml\n' + ''.join(f'Sitemap: {BASE}{x}\n' for x in CFG.get('extraSitemaps', [])))

# khối "bài mới" trên trang chủ riêng (ví dụ sensegroup.vn): thay danh sách giữa hai mốc
hl = CFG.get('homeLatest')
if hl:
    fp = os.path.join(ROOT, hl['file'])
    h = open(fp, encoding='utf-8').read()
    items = ''
    for p in posts[:hl.get('count', 6)]:
        sz = img_size(p['image']) or (1200, 630)
        items += (f'<li><div class="wp-block-latest-posts__featured-image"><a href="{E(p["url"])}" aria-label="{E(p["title"])}"><img loading="lazy" decoding="async" width="{sz[0]}" height="{sz[1]}" src="{E(p["image"])}" alt="{E(p["title"])}"></a></div>'
                  f'<a class="wp-block-latest-posts__post-title" href="{E(p["url"])}">{E(p["title"])}</a><time datetime="{p["_d"].isoformat()}" class="wp-block-latest-posts__post-date">{vn_date(p["_d"])}</time></li>\n')
    new, n_ = re.subn(r'(<ul class="wp-block-latest-posts__list[^>]*>).*?(</ul>)', lambda m: m.group(1) + items + m.group(2), h, count=1, flags=re.S)
    if n_:
        open(fp, 'w', encoding='utf-8').write(new)

# ---------- chuyển hướng ----------
red = {'/feed/': '/feed.xml', '/sitemap_index.xml': '/sitemap.xml', '/wp-sitemap.xml': '/sitemap.xml', '/post-sitemap.xml': '/sitemap.xml', '/page-sitemap.xml': '/sitemap.xml', '/category-sitemap.xml': '/sitemap.xml', '/search/': '/tim-kiem/'}
src = os.path.join(ROOT, '_redirects.src.json')
if os.path.exists(src):
    for k, v in json.load(open(src, encoding='utf-8')).items():
        if v.startswith('/category/') and v.split('/')[2] not in cats:
            v = '/'
        red[k] = v
for p in posts:
    for old in p.get('oldUrls', []):
        red[old] = p['url']
    red.pop(p['url'], None)
for p in posts:
    if p.get('id'):
        red['?p=' + str(p['id'])] = p['url']
if CFG.get('redirectPrefixes'):
    red['_prefix'] = CFG['redirectPrefixes']
json.dump(red, open(os.path.join(ROOT, '_redirects.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

# xoá trang do lần dựng trước tạo nhưng nay không còn
for rel in old_out - OUT:
    fp = os.path.join(ROOT, rel)
    if rel and os.path.isfile(fp) and rel.endswith('index.html'):
        os.remove(fp)
        try:
            os.removedirs(os.path.dirname(fp))
        except OSError:
            pass
os.makedirs(os.path.dirname(MANIFEST), exist_ok=True)
open(MANIFEST, 'w').write('\n'.join(sorted(OUT)))
print(f'Đã dựng {len(posts)} bài, {len(cats)} chuyên mục, {len(OUT)} tệp.')
