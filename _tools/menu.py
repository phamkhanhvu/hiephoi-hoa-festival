#!/usr/bin/env python3
"""Topmenu dùng chung của sensegroup.vn. Một nguồn duy nhất: _menu.json (mục, nhóm, đường dẫn).

Chạy:  python3 _tools/menu.py            (rồi: python3 _tools/build_home.py && python3 _tools/gen.py .)

Việc làm:
  1. Chép _tools/menu/menu.css, menu.js ra /sg-menu/ (bản các trang gọi).
  2. Ghi _tools/menu.html: đoạn HTML của thanh menu. Trang chủ (build_home.py), blog và các trang nhánh (gen.py,
     và sgblog-gen.js trên máy chủ) đọc file này làm phần đầu trang.
  3. Gắn thẳng đoạn đó vào các trang HTML tĩnh không qua bộ dựng: trang WordPress cũ, trang Sense Acoustic Cafe,
     /sensecafe/, cẩm nang du lịch /di-da-lat/. Đoạn gắn nằm giữa <!--sgm:start--> và <!--sgm:end-->,
     chạy lại bao nhiêu lần cũng chỉ thay đoạn đó.
"""
import glob
import hashlib
import html
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, '_tools')
SITE = 'https://sensegroup.vn'
START, END = '<!--sgm:start-->', '<!--sgm:end-->'
FONTS = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500&amp;family=Montserrat:wght@700;800&amp;display=swap'
CARET = '<svg viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M1.5 3.5 5 7l3.5-3.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
OUT = '<svg viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2 8 8 2M3.5 2H8v4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
E = lambda s: html.escape(str(s), quote=True)
read = lambda p: open(p, encoding='utf-8').read()


def write(p, s):
    old = read(p) if os.path.exists(p) else None
    if old != s:
        os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, 'w', encoding='utf-8').write(s)
    return old != s


def assets():
    """Chép CSS, JS ra /sg-menu/ và trả về mã phiên bản (đổi khi nội dung đổi, để trình duyệt tải bản mới)."""
    css, js = read(os.path.join(TOOLS, 'menu', 'menu.css')), read(os.path.join(TOOLS, 'menu', 'menu.js'))
    write(os.path.join(ROOT, 'sg-menu', 'menu.css'), css)
    write(os.path.join(ROOT, 'sg-menu', 'menu.js'), js)
    return hashlib.md5((css + js).encode()).hexdigest()[:8]


def render(ver, base='', here='', fonts=False):
    """base: '' cho trang nằm trên sensegroup.vn; 'https://sensegroup.vn' cho trang còn được mở ở tên miền khác.
    here: đường dẫn coi là trang đang xem (khi địa chỉ thật không nói lên điều đó). fonts: trang chưa nạp Inter, Montserrat."""
    M = json.load(open(os.path.join(ROOT, '_menu.json'), encoding='utf-8'))
    url = lambda u: base + u if u.startswith('/') else u
    o = [START]
    if fonts:
        o.append(f'<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="{FONTS}">')
    o.append(f'<link rel="stylesheet" href="{base}/sg-menu/menu.css?v={ver}">')
    o.append('<header class="sgm" id="sgm"' + (f' data-here="{E(here)}"' if here else '') + '>')
    o.append('<div class="sgm-in">')
    lg = M['logo']
    o.append(f'<a class="sgm-logo" href="{url("/")}" aria-label="{E(lg["name"])}, về trang chủ"><img src="{url(lg["img"])}" width="46" height="46" alt=""><span>{E(lg["name"])}<small>{E(lg["sub"])}</small></span></a>')
    o.append('<nav class="sgm-nav" id="sgm-nav" aria-label="Menu chính">')
    o.append('<ul class="sgm-list">')
    for n, it in enumerate(M['items'], 1):
        if not it.get('sub'):
            o.append(f'<li class="sgm-item"><a class="sgm-top" href="{E(url(it["u"]))}">{E(it["label"])}</a></li>')
            continue
        cls = 'sgm-panel' + (' sgm-wide' if it.get('wide') else '') + (' sgm-right' if it.get('right') else '')
        o.append(f'<li class="sgm-item sgm-has"><button class="sgm-top" type="button" aria-expanded="false" aria-controls="sgm-p{n}">{E(it["label"])}{CARET}</button>')
        o.append(f'<div class="{cls}" id="sgm-p{n}"><ul>')
        for s in it['sub']:
            ext = not s['u'].startswith('/')
            attr = (' target="_blank" rel="noopener"' if ext else '') + (' data-prefix' if s.get('prefix') else '')
            desc = f'<small>{E(s["d"])}</small>' if s.get('d') else ''
            o.append(f'<li><a href="{E(url(s["u"]))}"{attr}>{E(s["t"])}{OUT if ext else ""}{desc}</a></li>')
        o.append('</ul></div></li>')
    tel, telt = M['tel']
    o.append(f'<li class="sgm-m"><a href="tel:{tel}" data-place="menu">Gọi {telt}</a></li>')
    o.append('</ul>')
    o.append('</nav>')
    o.append(f'<a class="sgm-tel" href="tel:{tel}" data-place="dau-trang">{telt}</a>')
    o.append(f'<a class="sgm-cta" href="{E(url(M["cta"][1]))}" data-brief="" data-place="dau-trang">{E(M["cta"][0])}</a>')
    o.append('<button class="sgm-burger" type="button" aria-expanded="false" aria-controls="sgm-nav" aria-label="Mở menu"><span></span></button>')
    o.append('</div>')
    o.append('</header>')
    o.append(f'<script src="{base}/sg-menu/menu.js?v={ver}" defer></script>')
    o.append(END)
    return '\n'.join(o)


RE_BLOCK = re.compile(re.escape(START) + r'.*?' + re.escape(END), re.S)


def put(path, frag, first):
    """Gắn frag vào file: đã có đoạn menu thì thay đoạn đó; chưa có thì gọi first(text, frag) để gắn lần đầu.
    Trả về True nếu file đổi, False nếu giữ nguyên, None nếu không tìm ra chỗ gắn."""
    t = read(path)
    new = RE_BLOCK.sub(lambda m: frag, t, count=1) if START in t else first(t, frag)
    return None if new is None else write(path, new)


RE_WP = re.compile(r'<header id="site-header" class="site-header">.*?</header>', re.S)


def replace_wp_header(t, frag):
    return RE_WP.sub(lambda m: frag, t, count=1) if RE_WP.search(t) else None


def before(marker):
    def f(t, frag):
        i = t.find(marker)
        return None if i < 0 else t[:i] + frag + '\n' + t[i:]
    return f


def is_wp(p):
    t = read(p)
    return 'id="site-header"' in t or (START in t and 'wp-theme-hello-biz' in t)


def main():
    ver = assets()
    n = {'đổi': 0, 'giữ': 0}
    miss = []

    def run(paths, frag, first):
        for p in paths:
            r = put(p, frag, first)
            if r is None:
                miss.append(os.path.relpath(p, ROOT))
            else:
                n['đổi' if r else 'giữ'] += 1

    # 1. đoạn dùng cho trang chủ, blog, trang nhánh (các trang này đã nạp sẵn phông Inter, Montserrat)
    write(os.path.join(TOOLS, 'menu.html'), render(ver) + '\n')

    # 2. trang WordPress cũ: thay phần đầu trang của giao diện cũ
    cafe = os.path.join(ROOT, 'sense-acoustic-cafe', 'index.html')
    guide = os.path.join(ROOT, 'di-da-lat') + os.sep
    wp = [p for p in glob.glob(os.path.join(ROOT, '**', 'index.html'), recursive=True) if p != cafe and not p.startswith(guide) and is_wp(p)]
    run(sorted(wp), render(ver, fonts=True), replace_wp_header)

    # 3. trang Sense Acoustic Cafe: còn mở ở acoustic.sensegroup.vn nên mọi đường dẫn trong menu là địa chỉ đầy đủ
    run([cafe], render(ver, base=SITE, here='/sense-acoustic-cafe/'), replace_wp_header)
    if 'header:not(.sx-hdr),' in read(cafe):  # CSS riêng của trang quán ẩn mọi <header> khác thanh của quán: phải chừa .sgm ra
        miss.append('sense-acoustic-cafe/index.html: sửa "header:not(.sx-hdr)" thành "header:not(.sx-hdr):not(.sgm)"')

    # 4. /sensecafe/ và cẩm nang du lịch: thêm menu chung lên trên, giữ thanh riêng của trang ngay bên dưới
    run([os.path.join(ROOT, 'sensecafe', 'index.html')], render(ver, fonts=True), before('<header class="hdr">'))
    run(sorted(glob.glob(os.path.join(guide, '**', 'index.html'), recursive=True)), render(ver, fonts=True), before('<header class="site-header">'))

    print(f'menu v={ver}: {n["đổi"]} trang đổi, {n["giữ"]} trang giữ nguyên' + (f'; KHÔNG gắn được: {miss}' if miss else ''))
    return 1 if miss else 0


if __name__ == '__main__':
    sys.exit(main())
