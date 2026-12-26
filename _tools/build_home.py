#!/usr/bin/env python3
"""Dựng trang chủ sensegroup.vn (index.html) từ _tools/home/home.css, home.js và dữ liệu trong file này.
Chạy:  python3 _tools/build_home.py
Khối bài mới (<ul class="wp-block-latest-posts__list ...>) được giữ lại từ index.html hiện có;
gen.py và máy chủ (sgblog-gen.js) sẽ thay nội dung khối này mỗi khi có bài mới."""
import html, json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
T = os.path.join(ROOT, '_tools', 'home')
E = lambda s: html.escape(s, quote=True)
A = '/home-assets/'
TEL1, TEL1T = '+84986338656', '0986 338 656'
TEL2, TEL2T = '+84912097502', '0912 097 502'
ARROW = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M4 14 14 4M6 4h8v8" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'

# id, nhãn nút, màu trên nền tối, màu chữ khi nút được chọn, màu trên nền sáng
NEEDS = [
    ('event', 'Tổ chức sự kiện', '#F26A21', '#0A1428', '#F26A21'),
    ('media', 'Quay phim, chụp ảnh', '#E60012', '#FFFFFF', '#E60012'),
    ('brand', 'Thương hiệu, marketing', '#118847', '#FFFFFF', '#118847'),
    ('tech', 'Website, ứng dụng', '#0047AB', '#FFFFFF', '#0047AB'),
    ('interior', 'Nội thất, không gian', '#FFFFFF', '#0A1428', '#0A1428'),
    ('cafe', 'Cà phê nhạc sống', '#22B14C', '#0A1428', '#22B14C'),
]
PANES = {
    'event': dict(tag='Sense Event', h='Một đầu mối lo trọn chương trình',
        lead='Ý tưởng, kịch bản, địa điểm, thiết bị, nhân sự và vận hành tại chỗ cho sự kiện ở Đà Lạt.',
        rows=[('Hội nghị, MICE, gala, year end party', '/to-chuc-su-kien-mice-tai-da-lat/'),
              ('Team building, hội thao', '/to-chuc-team-building-tai-da-lat/'),
              ('Tiệc cưới và destination wedding', '/to-chuc-tiec-cuoi-ngoai-troi-tai-da-lat-chon-venue-ung-pho-thoi-tiet/'),
              ('Âm thanh, ánh sáng, sân khấu', '/am-thanh-anh-sang-san-khau-cho-su-kien-tai-da-lat/')],
        cta='Gửi yêu cầu tổ chức sự kiện', tel=(TEL1, TEL1T), page=('/sense-event/', 'Xem trang Sense Event'),
        img=('g-hoi-nghi.jpg', 1400, 934, 'Hội nghị khách hàng do Sense tổ chức tại Đà Lạt')),
    'media': dict(tag='Sense Media', h='Ekip và thiết bị ở ngay Đà Lạt',
        lead='Quen bối cảnh, thời tiết và thủ tục quay tại địa phương. Nhận từ TVC, phim sự kiện đến livestream và phim cưới.',
        rows=[('Quay phim TVC quảng cáo', '/khao-sat-boi-canh-truoc-khi-quay-tvc-quang-cao-tai-da-lat/'),
              ('Quay phim, chụp ảnh sự kiện', '/dich-vu-quay-phim-highlight-su-kien-tuyet-chieu-luu-giu-khoanh-khac-nang-tam-thuong-hieu-doanh-nghiep-2/'),
              ('Livestream sự kiện nhiều máy quay', '/dich-vu-livestream-su-kien-tai-da-lat-tron-goi-2026-chuan-4k-duong-truyen-on-dinh/'),
              ('Phim cưới, ảnh cưới', '/quay-phim-cuoi-tai-da-lat/')],
        cta='Gửi yêu cầu quay phim, chụp ảnh', tel=(TEL1, TEL1T), page=('/sense-media/', 'Xem trang Sense Media'),
        img=('p-media.jpg', 800, 600, 'Bàn điều khiển livestream của Sense Media tại một hội nghị')),
    'brand': dict(tag='Sense Agency', h='Chiến lược, thiết kế và nội dung thương hiệu',
        lead='Sense Group là đối tác truyền thông chính thức của Festival Hoa Đà Lạt lần thứ XI. Cùng đội ngũ đó làm thương hiệu và quảng cáo cho doanh nghiệp tại Đà Lạt.',
        rows=[('Quảng cáo Facebook Ads', '/chay-quang-cao-facebook-ads-tai-da-lat-toi-uu-ngan-sach/'),
              ('Chăm sóc khách qua Zalo OA', '/marketing-qua-zalo-oa-tai-da-lat/'),
              ('Google Business Profile', '/marketing-google-business-profile-tai-da-lat/'),
              ('Tất cả bài về marketing', '/category/dich-vu-cung-cap/')],
        cta='Gửi yêu cầu thương hiệu, marketing', tel=(TEL1, TEL1T), page=None,
        img=('p-brand.jpg', 1400, 788, 'Hồ Xuân Hương mùa Festival Hoa Đà Lạt')),
    'tech': dict(tag='Sense Tech', h='Website, ứng dụng và chuyển đổi số',
        lead='Những sản phẩm Sense tự xây và đang vận hành. Bấm vào để dùng thử trước khi đặt làm.',
        rows=[('DalatEvent: cổng thông tin sự kiện Đà Lạt bằng tiếng Việt, Anh và Hàn', 'https://dalatevent.com'),
              ('DalatMap: bản đồ số mùa mai anh đào', '/ban-do-so-dalatmap-ruc-do-thoi-diem-vang-san-mai-anh-dao-dep-nhat-2026/'),
              ('Tìm ảnh sự kiện bằng một tấm selfie', '/photo/')],
        cta='Gửi yêu cầu website, ứng dụng', tel=(TEL1, TEL1T), page=None,
        img=('p-tech.jpg', 1400, 797, 'Giao diện bản đồ số DalatMap mùa mai anh đào')),
    'interior': dict(tag='Sense Interior', h='Thiết kế không gian và nội thất',
        lead='Bạn đang chuẩn bị làm nhà, quán hay không gian kinh doanh? Gửi mặt bằng và nhu cầu, chúng tôi trao đổi phương án phù hợp.',
        rows=[('Thiết kế, thi công sự kiện, showroom, booth', '/thiet-ke-thi-cong-su-kien-showroom-booth-chuyen-nghiep-tai-da-lat-sense-dalat-2/'),
              ('6 ý tưởng phòng ngủ nhỏ cho căn hộ Việt', '/6-y-tuong-phong-ngu-nho-thong-minh-cho-can-ho-viet/')],
        cta='Gửi mặt bằng và nhu cầu', tel=(TEL2, TEL2T), page=('/sense-interior/', 'Xem trang Sense Interior'),
        img=('p-interior.jpg', 1200, 1200, 'Không gian Sense Acoustic Cafe tại 304 Hai Bà Trưng, Đà Lạt')),
    'cafe': dict(tag='Sense Acoustic Cafe', h='Nhạc sống mỗi tối ở 304 Hai Bà Trưng',
        lead='Quán mở cửa 17:00 đến 23:00. Nhạc sống 20:00 đến 22:00, cả bảy ngày trong tuần.',
        rows=[('Thực đơn, lịch nhạc và đặt bàn', '/sense-acoustic-cafe/'),
              ('Ban nhạc acoustic cho sự kiện, tiệc', '/cung-cap-ban-nhac-acoustic-da-lat-chuyen-nghiep-cho-su-kien-party-sense-dalat/'),
              ('Sense Dream Land: không gian trải nghiệm, giải trí', '/sense-dream-land/')],
        cta='Soạn tin đặt bàn', tel=(TEL2, TEL2T), page=('/sense-acoustic-cafe/', 'Xem trang quán'),
        img=('p-cafe.jpg', 1400, 813, 'Ca sĩ hát tại Sense Acoustic Cafe')),
}
GAL = [  # lớp, ảnh, alt, chú thích, màu chấm, liên kết
    ('big', 'g-hoi-nghi.jpg', 'Tổ chức hội nghị khách hàng tại Đà Lạt', 'Hội nghị khách hàng', '#118847', '/to-chuc-hoi-nghi-khach-hang-2026-tai-da-lat-quy-trinh-8-buoc-chuyen-nghiep/'),
    ('', 'g-hoi-thao.jpg', 'Tổ chức hội thao doanh nghiệp tại Đà Lạt', 'Hội thao doanh nghiệp', '#F26A21', '/dich-vu-to-chuc-hoi-thao-doanh-nghiep-sport-day-tron-goi-chuyen-nghiep-tai-da-lat/'),
    ('', 'g-workshop.jpg', 'Tổ chức workshop, talkshow tại Đà Lạt', 'Workshop, talkshow', '#0047AB', '/to-chuc-workshop-talkshow-tai-da-lat-chon-khong-gian-setup-hau-can/'),
    ('', 'g-yep.jpg', 'Tổ chức year end party tại Đà Lạt', 'Year end party', '#E60012', '/dich-vu-to-chuc-year-end-party-yep-tai-da-lat-chuyen-nghiep-sang-tao-sense-media-event-2/'),
    ('', 'g-am-nhac.jpg', 'Nhạc công biểu diễn tại sự kiện ở Đà Lạt', 'Âm nhạc sự kiện', '#22B14C', '/dich-vu-cung-cap-ban-nhac-nhac-cong-su-kien-chuyen-nghiep-tai-da-lat/'),
    ('', 'g-dong-tho.jpg', 'Tổ chức lễ động thổ, khởi công tại Đà Lạt', 'Động thổ, khởi công', '#F26A21', '/dich-vu-to-chuc-le-dong-tho-khoi-cong-tron-goi-tai-da-lat-thi-cong-nhanh-dung-tien-do/'),
    ('', 'g-key-moment.jpg', 'Khoảnh khắc key moment trên sân khấu sự kiện', 'Key moment sân khấu', '#0047AB', '/vai-tro-cua-key-moment-trong-su-kien-va-bi-quyet-sang-tao-khoanh-khac-doc-dao/'),
    ('wide', 'g-team-building.jpg', 'Hoạt động team building doanh nghiệp tại Đà Lạt', 'Team building', '#118847', '/to-chuc-team-building-tai-da-lat/'),
]
PROJ = [  # nhãn, thời gian, tên, mô tả, nền, chữ, hình góc, liên kết, chữ liên kết
    ('Sự kiện', '10.2025, Đà Lạt', 'JCI Vietnam NATCON 2025', 'Truyền thông và sự kiện cho kỳ đại hội thường niên lớn nhất của JCI Việt Nam.', '#0A1428', '#FFFFFF', '#E60012',
     '/sense-media-event-dong-hanh-cung-thanh-cong-natcon-2025-dich-vu-livestream-su-kien-chuyen-nghiep-tai-da-lat/', 'Đọc bài về dự án'),
    ('Lễ hội', '2025, Lâm Đồng', 'The Sunrise Legacy 2025', 'Lễ hội khinh khí cầu quốc tế đầu tiên tại Lâm Đồng.', '#F26A21', '#0A1428', '#0A1428',
     '/sense-media-event-tu-hao-dong-hanh-cung-sieu-su-kien-quoc-te-the-sunrise-legacy-2025-binh-minh-di-san/', 'Đọc bài về dự án'),
    ('Biểu diễn', 'Đà Lạt', 'Madame Show – Những đường chim bay', 'Show thực cảnh kể 130 năm lịch sử Đà Lạt.', '#0047AB', '#FFFFFF', '#22B14C', None, None),
    ('Gala', '12.2024, Đà Lạt', 'Gala Triển lãm hoa tươi nghệ thuật lần 4', 'Hơn 500 đại biểu chuỗi giá trị ngành hoa trong và ngoài nước.', '#118847', '#FFFFFF', '#F26A21', None, None),
    ('Cộng đồng', '2025, Lâm Đồng', 'Hành trang số an toàn – School Tour', 'Workshop cho Gen Z cùng Phòng PA05, Công an tỉnh Lâm Đồng.', '#F3F5F2', '#0A1428', '#0047AB', None, None),
    ('Visual LED', '2024, Đà Lạt', '“Nhịp điệu những sắc hoa”', '64 file visual LED cho Ngày hội Thanh thiếu nhi Đà Lạt.', '#E60012', '#FFFFFF', '#0A1428', None, None),
]
LOGOS = [('cholimex', 'Cholimex'), ('manwah', 'Manwah'), ('tuong-an', 'Tường An'), ('dalattourist', 'Dalattourist'), ('prudential', 'Prudential'),
         ('rohto', 'Rohto'), ('ttk', 'TTK'), ('colline', 'Colline'), ('ngoc-duy', 'Ngọc Duy Group')]
AWARDS = [('2025', '#118847', 'Giấy khen của Giám đốc Công an tỉnh Lâm Đồng'), ('2024', '#F26A21', 'Bằng khen Doanh nhân tiêu biểu tỉnh Lâm Đồng 2023'),
          ('2023', '#E60012', 'Kỷ niệm chương “Vì thế hệ trẻ” của Trung ương Đoàn TNCS Hồ Chí Minh'),
          ('2023', '#0047AB', 'Giải Nhì Techfest Lâm Đồng 2023, khởi nghiệp đổi mới sáng tạo'), ('2021', '#118847', 'Doanh nhân trẻ khởi nghiệp xuất sắc Việt Nam 2021')]
MOSAIC = [('#118847', '100% 0 0 0'), ('#F26A21', '50%'), ('#FFFFFF', '0 100% 0 0'), ('#0047AB', '0'), ('#E60012', '0 0 100% 0'), ('#22B14C', '0 0 0 100%'),
          ('#0047AB', '50% 50% 0 0'), ('#F26A21', '100% 0 0 0'), ('#FFFFFF', '0'), ('#118847', '0 100% 0 0'), ('#E60012', '50%'), ('#22B14C', '0 0 100% 0'),
          ('#F26A21', '0 0 0 100%'), ('#0047AB', '100% 0 0 0'), ('#118847', '0'), ('#FFFFFF', '50%')]

TITLE = 'Sense Group – Agency sáng tạo, sự kiện và công nghệ tại Đà Lạt'
DESC = ('Sense Group (Công ty TNHH Giác Quan Đà Lạt) – agency sáng tạo tại Đà Lạt từ 2017: thương hiệu, tổ chức sự kiện, sản xuất video, '
        'website và chuyển đổi số, thiết kế không gian. Đối tác truyền thông Festival Hoa Đà Lạt 2026.')
MAPS = 'https://www.google.com/maps/search/?api=1&query=' + 'Sense+Group+304+Hai+B%C3%A0+Tr%C6%B0ng+%C4%90%C3%A0+L%E1%BA%A1t'


def latest_ul():
    """Giữ nguyên khối bài mới đang có (do gen.py hoặc máy chủ điền)."""
    fp = os.path.join(ROOT, 'index.html')
    if os.path.exists(fp):
        m = re.search(r'<ul class="wp-block-latest-posts__list[^>]*>(.*?)</ul>', open(fp, encoding='utf-8').read(), re.S)
        if m:
            return m.group(1).strip()
    return ''


def build():
    css = open(os.path.join(T, 'home.css'), encoding='utf-8').read()
    js = open(os.path.join(T, 'home.js'), encoding='utf-8').read()
    o = []
    w = o.append
    ld = {'@context': 'https://schema.org', '@graph': [
        {'@type': ['Organization', 'LocalBusiness'], '@id': 'https://sensegroup.vn/#org', 'name': 'Sense Group', 'legalName': 'Công ty TNHH Giác Quan Đà Lạt',
         'url': 'https://sensegroup.vn/', 'logo': 'https://sensegroup.vn/wp-content/uploads/2026/11/sense-group-logo-vuong.png',
         'image': 'https://sensegroup.vn' + A + 'g-hoi-nghi.jpg', 'telephone': TEL1, 'email': 'sensegroup79@gmail.com', 'foundingDate': '2017',
         'address': {'@type': 'PostalAddress', 'streetAddress': '304 Hai Bà Trưng, Phường 6', 'addressLocality': 'Đà Lạt', 'addressRegion': 'Lâm Đồng', 'addressCountry': 'VN'},
         'sameAs': ['https://facebook.com/congtysensedalat']},
        {'@type': 'WebSite', '@id': 'https://sensegroup.vn/#web', 'url': 'https://sensegroup.vn/', 'name': 'Sense Group', 'inLanguage': 'vi-VN', 'publisher': {'@id': 'https://sensegroup.vn/#org'}}]}
    w(f'''<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{E(TITLE)}</title>
<meta name="description" content="{E(DESC)}">
<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="canonical" href="https://sensegroup.vn/">
<meta name="google-site-verification" content="DcB06SSnbgkE3gfRczl1Rj7MMo4JxId7BUJCqzAWFKA">
<meta name="theme-color" content="#0A1428">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Sense Group">
<meta property="og:locale" content="vi_VN">
<meta property="og:url" content="https://sensegroup.vn/">
<meta property="og:title" content="{E(TITLE)}">
<meta property="og:description" content="{E(DESC)}">
<meta property="og:image" content="https://sensegroup.vn{A}g-hoi-nghi.jpg">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/wp-content/uploads/2026/11/sense-group-icon.png" sizes="192x192">
<link rel="apple-touch-icon" href="/wp-content/uploads/2026/11/sense-group-icon.png">
<link rel="alternate" type="application/rss+xml" title="Blog Sense Group" href="/feed.xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:ital,wght@0,600;0,700;0,800;0,900;1,800;1,900&amp;family=Inter:wght@400;500;600&amp;display=swap">
<script>window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments)}}
gtag('consent','default',{{"ad_personalization":"denied","ad_storage":"denied","ad_user_data":"denied","analytics_storage":"denied","functionality_storage":"denied","security_storage":"denied","personalization_storage":"denied","region":["AT","BE","BG","CH","CY","CZ","DE","DK","EE","ES","FI","FR","GB","GR","HR","HU","IE","IS","IT","LI","LT","LU","LV","MT","NL","NO","PL","PT","RO","SE","SI","SK"],"wait_for_update":500}});
gtag('js',new Date());gtag('config','GT-WPFLBBVB');</script>
<script async src="https://www.googletagmanager.com/gtag/js?id=GT-WPFLBBVB"></script>
<style>
{css}</style>
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False, separators=(',', ':'))}</script>
</head>
<body>
<a class="skip" href="#noi-dung">Bỏ qua đến nội dung</a>
<header class="hd" id="hd">
<div class="wrap hd-in">
<a class="logo" href="#top" aria-label="Sense Group, về đầu trang"><img src="/wp-content/uploads/2026/11/sense-group-logo-vuong.png" width="46" height="46" alt=""><span>Sense Group<small>Giác Quan Đà Lạt</small></span></a>
<nav class="nav" id="nav" aria-label="Menu chính">
<a href="#dich-vu">Dịch vụ</a><a href="#du-an">Dự án</a><a href="#khach-hang">Khách hàng</a><a href="/blog/">Blog</a><a href="/di-da-lat/">Cẩm nang du lịch</a><a href="/photo/">Tìm ảnh sự kiện</a>
</nav>
<a class="hd-tel" href="tel:{TEL1}" data-place="dau-trang">{TEL1T}</a>
<a class="btn btn-green hd-cta" href="#lien-he" data-brief="" data-place="dau-trang">Gửi yêu cầu</a>
<button class="burger" id="burger" type="button" aria-expanded="false" aria-controls="nav" aria-label="Mở menu"><span></span></button>
</div>
</header>
<main id="noi-dung">
''')
    # ----- mở đầu -----
    w('<section class="hero" id="top">\n<div class="wrap hero-in">\n<div class="hero-txt">\n'
      '<p class="hero-kick">Agency sáng tạo và tổ chức sự kiện tại Đà Lạt, từ 2017</p>\n'
      '<h1>Bắt đầu từ<br><em class="c-green2">giác</em> <em class="c-orange">quan.</em></h1>\n'
      '<p class="hero-lead">Chúng tôi biến ý tưởng thành trải nghiệm người ta nhìn thấy, nghe thấy, chạm vào và nhớ mãi.<span> Thương hiệu, sự kiện, nội dung, công nghệ và không gian, từ một đội ngũ ở Đà Lạt.</span></p>\n'
      '<div class="pick" role="group" aria-labelledby="pick-l">\n<p class="pick-l" id="pick-l">Bạn đang cần gì?</p>\n<div class="pick-grid">\n')
    for nid, label, cdark, tsel, clight in NEEDS:
        w(f'<button type="button" class="chip" data-need="{nid}" aria-pressed="false" style="--c:{cdark};--t:{tsel}"><i></i>{E(label)}</button>\n')
    w(f'</div>\n<p class="pick-alt">Chưa rõ mình cần gì? Gọi <a href="tel:{TEL1}" data-place="mo-dau">{TEL1T}</a> để được tư vấn.</p>\n</div>\n</div>\n'
      '<div class="hero-art" aria-hidden="true">\n<div class="mosaic">')
    for c, r in MOSAIC:
        w(f'<span style="background:{c};border-radius:{r}"></span>')
    w('</div>\n<div class="spin"><svg width="128" height="128" viewBox="0 0 132 132"><defs><path id="sxc" d="M66 66m-48 0a48 48 0 1 1 96 0a48 48 0 1 1-96 0"></path></defs>'
      '<text fill="#FFFFFF" font-family="Montserrat, sans-serif" font-size="11.5" font-weight="700" letter-spacing="3.2"><textPath href="#sxc">STARTING FROM THE SENSE · STARTING FROM THE SENSE · </textPath></text></svg></div>\n'
      '</div>\n</div>\n</section>\n')
    # ----- việc bạn cần -----
    w('<section class="sec svc" id="dich-vu">\n<div class="wrap">\n<div class="sec-head"><h2>Sáu việc,<br><em class="c-green">một đầu mối.</em></h2>'
      '<p>Mỗi dự án được ghép đúng người, đúng nghề. Chọn việc bạn cần để xem Sense làm gì và đã làm gì.</p></div>\n'
      '<div class="tabs" role="tablist" aria-label="Việc bạn cần">\n')
    for nid, label, cdark, tsel, clight in NEEDS:
        tl = '#0A1428' if clight in ('#F26A21', '#22B14C') else '#FFFFFF'
        w(f'<button type="button" class="tab" role="tab" id="tab-{nid}" aria-controls="pane-{nid}" aria-selected="false" data-need="{nid}" style="--c:{clight};--t:{tl}"><i></i>{E(label)}</button>\n')
    w('</div>\n<div class="panes">\n')
    for nid, label, cdark, tsel, clight in NEEDS:
        P = PANES[nid]
        w(f'<div class="pane" role="tabpanel" id="pane-{nid}" aria-labelledby="tab-{nid}" data-need="{nid}" style="--c:{clight}">\n<div class="pane-txt">\n'
          f'<p class="pane-tag">{E(P["tag"])}</p>\n<h3>{E(P["h"])}</h3>\n<p class="pane-lead">{E(P["lead"])}</p>\n<ul class="rows">\n')
        for t, u in P['rows']:
            ext = ' rel="noopener"' if u.startswith('http') else ''
            w(f'<li><a href="{E(u)}"{ext} data-ev="dich-vu" data-item="{nid}"><span>{E(t)}</span>{ARROW}</a></li>\n')
        w(f'</ul>\n<div class="pane-act">\n<a class="btn btn-navy" href="#lien-he" data-brief="{nid}" data-place="dich-vu">{E(P["cta"])}</a>\n'
          f'<a class="btn btn-line" href="tel:{P["tel"][0]}" data-place="dich-vu-{nid}">Gọi {P["tel"][1]}</a>\n')
        if P['page']:
            w(f'<a class="more" href="{P["page"][0]}">{E(P["page"][1])}</a>\n')
        f, iw, ih, alt = P['img']
        w(f'</div>\n</div>\n<figure class="pane-img"><img src="{A}{f}" width="{iw}" height="{ih}" alt="{E(alt)}" loading="lazy" decoding="async"></figure>\n</div>\n')
    w('</div>\n</div>\n</section>\n')
    # ----- câu triết lý -----
    w('<section class="credo">\n<div class="wrap"><p>Một thương hiệu không chỉ để <b class="c-green">nhìn</b>. Nó cần được <b class="c-orange">nghe</b>, được <b class="c-red">chạm</b>, '
      'được <b class="c-blue">trải nghiệm</b> và được <b class="u">nhớ</b>.</p></div>\n</section>\n')
    # ----- khoảnh khắc -----
    w('<section class="sec" id="khoanh-khac">\n<div class="wrap">\n<div class="sec-head"><h2>Khoảnh khắc<br><em class="c-orange">sự kiện.</em></h2>'
      '<p>Hội nghị, hội thao, workshop, gala, YEP, lễ khởi công. Bấm vào từng ảnh để xem Sense tổ chức loại sự kiện đó thế nào.</p></div>\n<div class="gal">\n')
    for cls, f, alt, cap, dot, u in GAL:
        w(f'<a class="ph{" " + cls if cls else ""}" href="{u}" data-ev="khoanh-khac" data-item="{E(cap)}"><img src="{A}{f}" alt="{E(alt)}" loading="lazy" decoding="async">'
          f'<span class="cap"><i style="background:{dot}"></i>{E(cap)}</span><span class="go">Xem cách tổ chức</span></a>\n')
    w('</div>\n</div>\n</section>\n')
    # ----- dự án -----
    w('<section class="sec" id="du-an" style="padding-top:0">\n<div class="wrap">\n<div class="sec-head"><h2>Việc chúng tôi<br><em class="c-red">đã làm.</em></h2>'
      '<p>Sự kiện, lễ hội, biểu diễn và chương trình cộng đồng Sense đã thực hiện.</p></div>\n<div class="proj-grid">\n'
      '<a class="pc pc-feat" href="https://dalatevent.com" rel="noopener" data-ev="du-an" data-item="festival-hoa" style="--bg:#22B14C;--fg:#0A1428;--sh:#0A1428">'
      '<span class="k">Dự án nổi bật</span><span class="d">19 đến 31.12.2026</span><h3>Festival Hoa Đà Lạt lần thứ XI</h3>'
      '<p>Đối tác truyền thông chính thức. Sense Group vận hành DalatEvent, cổng thông tin sự kiện Đà Lạt bằng tiếng Việt, Anh và Hàn.</p><span class="lnk">Mở dalatevent.com</span></a>\n')
    for k, dd, name, desc, bg, fg, sh, u, ut in PROJ:
        st = f'style="--bg:{bg};--fg:{fg};--sh:{sh}"'
        inner = f'<span class="k">{E(k)}</span><span class="d">{E(dd)}</span><h3>{E(name)}</h3><p>{E(desc)}</p>'
        if u:
            w(f'<a class="pc" href="{u}" data-ev="du-an" data-item="{E(name)}" {st}>{inner}<span class="lnk">{E(ut)}</span></a>\n')
        else:
            w(f'<article class="pc" {st}>{inner}</article>\n')
    w('<div class="pc pc-you"><h3>Ô này để dành cho dự án của bạn.</h3><p>Kể sơ việc bạn cần để bắt đầu trao đổi với Sense.</p>'
      '<a class="btn btn-navy" href="#lien-he" data-brief="" data-place="du-an">Gửi yêu cầu</a></div>\n</div>\n</div>\n</section>\n')
    # ----- khách hàng -----
    w('<section class="cli" id="khach-hang">\n<div class="wrap">\n<div class="sec-head"><h2>Đồng hành cùng</h2>'
      '<p>Doanh nghiệp, cơ quan và địa phương: UBND tỉnh Lâm Đồng, thành phố Đà Lạt, TIPC Lâm Đồng, Hội Doanh nhân trẻ Lâm Đồng, Hiệp hội Hoa Đà Lạt…</p></div>\n<ul class="logos">\n')
    for f, n in LOGOS:
        w(f'<li><img src="{A}logo-{f}.png" alt="{E(n)}" loading="lazy" decoding="async"></li>\n')
    w('</ul>\n</div>\n</section>\n')
    # ----- tiện ích -----
    w('<section class="util">\n<div class="wrap util-grid">\n'
      '<a class="ut" href="/photo/" data-ev="tien-ich" data-item="tim-anh" style="--bg:#0047AB;--sh:#22B14C"><h3>Vừa dự một sự kiện ở Đà Lạt?</h3>'
      '<p>Gõ tên sự kiện bạn đã đến. Một tấm selfie là đủ để lọc ra những ảnh có bạn và tải về bản gốc.</p><span class="btn btn-white">Tìm ảnh của tôi</span></a>\n'
      '<a class="ut" href="/di-da-lat/" data-ev="tien-ich" data-item="cam-nang" style="--bg:#118847;--sh:#F26A21"><h3>Sắp đi Đà Lạt?</h3>'
      '<p>Cẩm nang du lịch Đà Lạt với 501 địa điểm và hướng dẫn tham quan.</p><span class="btn btn-white">Mở cẩm nang</span></a>\n</div>\n</section>\n')
    # ----- blog -----
    w('<section class="sec" id="tin-tuc">\n<div class="wrap">\n<div class="sec-head"><h2>Blog &amp;<br><em class="c-blue">tin tức.</em></h2>'
      '<p>Kinh nghiệm tổ chức sự kiện, truyền thông và làm thương hiệu tại Đà Lạt từ đội ngũ Sense Group. <a href="/blog/">Xem tất cả bài viết</a></p></div>\n'
      '<ul class="wp-block-latest-posts__list is-grid columns-3 has-dates sx-blog">\n' + latest_ul() + '\n</ul>\n</div>\n</section>\n')
    # ----- người sáng lập, ghi nhận -----
    w('<section class="who">\n<div class="wrap who-grid">\n'
      '<figure class="who-ph"><img src="/wp-content/uploads/2026/11/pham-hoang-khanh-vu-founder-sense-group.jpg" width="850" height="1134" alt="Phạm Hoàng Khánh Vũ, Founder &amp; CEO Sense Group" loading="lazy" decoding="async"></figure>\n'
      '<div class="who-q"><blockquote>“Make Da Lat worth living.”</blockquote>'
      '<p>Làm cho Đà Lạt đáng sống hơn. Mỗi sự kiện, mỗi thương hiệu, mỗi không gian chúng tôi tạo ra đều quay về câu hỏi đó.</p>'
      '<p class="who-n"><b>Phạm Hoàng Khánh Vũ</b>Founder &amp; CEO, Phó Chủ tịch Hội Doanh nhân trẻ tỉnh Lâm Đồng, Chủ nhiệm CLB Đầu tư Khởi nghiệp Lâm Đồng</p></div>\n'
      '<div class="who-aw"><h2>Được ghi nhận</h2><ol>\n')
    for y, c, t in AWARDS:
        w(f'<li><b style="--c:{c}">{y}</b><span>{E(t)}</span></li>\n')
    w('</ol></div>\n</div>\n</section>\n')
    # ----- liên hệ -----
    w('<section class="ct" id="lien-he">\n<div class="wrap ct-grid">\n<div class="ct-head">\n<h2>Cùng tạo<br>điều đáng <em class="c-green2">nhớ.</em></h2>\n'
      '<p>Kể cho chúng tôi nghe về dự án của bạn: một sự kiện, một thương hiệu mới, một không gian hay một ứng dụng.</p>\n</div>\n<ul class="chan">\n'
      f'<li><a href="tel:{TEL1}" data-place="lien-he"><b>{TEL1T}</b><span>Sự kiện, quay phim, thương hiệu, website</span></a></li>\n'
      f'<li><a href="tel:{TEL2}" data-place="lien-he"><b>{TEL2T}</b><span>Nội thất, Sense Acoustic Cafe, Dream Land</span></a></li>\n'
      '<li><a href="https://zalo.me/0986338656" target="_blank" rel="noopener" data-place="lien-he"><b>Zalo</b><span>Nhắn tin tới 0986 338 656</span></a></li>\n'
      '<li><a href="https://m.me/congtysensedalat" target="_blank" rel="noopener" data-place="lien-he"><b>Messenger</b><span>facebook.com/congtysensedalat</span></a></li>\n'
      '<li><a href="mailto:sensegroup79@gmail.com" data-place="lien-he"><b>Email</b><span>sensegroup79@gmail.com</span></a></li>\n'
      f'<li><a href="{MAPS}" target="_blank" rel="noopener" data-ev="ban-do"><b>Văn phòng</b><span>304 Hai Bà Trưng, Phường 6, Đà Lạt, Lâm Đồng</span></a></li>\n'
      '</ul>\n'
      '<form class="brief" id="brief" novalidate>\n<h3>Soạn nhanh yêu cầu</h3>\n'
      '<p class="brief-sub">Chọn vài ô, trang sẽ viết sẵn tin nhắn để bạn gửi qua Zalo hoặc email.</p>\n'
      f'<p class="nojs-note">Gọi {TEL1T} hoặc gửi email tới sensegroup79@gmail.com để trao đổi dự án.</p>\n'
      '<fieldset><legend>Bạn cần</legend><div class="opts">\n')
    for nid, label, cdark, tsel, clight in NEEDS:
        w(f'<label class="opt"><input type="radio" name="need" value="{nid}"><span>{E(label)}</span></label>\n')
    w('</div></fieldset>\n<fieldset id="f-when"></fieldset>\n<fieldset id="f-size" hidden></fieldset>\n'
      '<label class="fld"><span>Ghi chú thêm (không bắt buộc)</span><textarea id="b-note" rows="2" maxlength="600"></textarea></label>\n'
      '<div class="two"><label class="fld"><span>Tên của bạn</span><input type="text" id="b-name" autocomplete="name" maxlength="60"></label>'
      '<label class="fld"><span>Số điện thoại</span><input type="tel" id="b-phone" inputmode="tel" autocomplete="tel" maxlength="20"></label></div>\n'
      '<div class="prev"><p class="prev-l">Nội dung sẽ gửi</p><p id="b-prev" aria-live="polite"></p></div>\n'
      '<div class="brief-act"><button type="button" class="btn btn-green" id="b-zalo">Gửi qua Zalo</button>'
      '<button type="button" class="btn btn-line" id="b-mail">Gửi email</button><button type="button" class="btn btn-line" id="b-copy">Chép nội dung</button></div>\n'
      '<p class="brief-status" id="b-status" role="status"></p>\n'
      '<p class="brief-fine">Tin nhắn đi thẳng tới Zalo hoặc email của Sense. Trang này không lưu thông tin của bạn.</p>\n</form>\n</div>\n</section>\n</main>\n')
    # ----- chân trang -----
    w('<footer class="ft">\n<div class="wrap">\n<div class="ft-grid">\n'
      '<div><img class="ft-logo" src="/wp-content/uploads/2026/11/sense-group-logo.png" width="785" height="233" alt="Sense Group, Starting from the sense" loading="lazy"><p class="ft-co">Công ty TNHH Giác Quan Đà Lạt</p></div>\n'
      '<div><h4>Hệ sinh thái</h4><ul><li><a href="/sense-event/">Sense Event</a></li><li><a href="/sense-media/">Sense Media</a></li><li><a href="/sense-interior/">Sense Interior</a></li>'
      '<li><a href="/sense-acoustic-cafe/">Sense Acoustic Cafe</a></li><li><a href="/sense-dream-land/">Sense Dream Land</a></li></ul></div>\n'
      '<div><h4>Khám phá</h4><ul><li><a href="/blog/">Blog</a></li><li><a href="/di-da-lat/">Cẩm nang du lịch Đà Lạt</a></li><li><a href="/photo/">Tìm ảnh sự kiện</a></li>'
      '<li><a href="https://dalatevent.com" rel="noopener">DalatEvent</a></li><li><a href="/tuyen-dung/">Tuyển dụng</a></li></ul></div>\n'
      f'<div><h4>Liên hệ</h4><ul><li>304 Hai Bà Trưng, Phường 6, Đà Lạt</li><li><a href="tel:{TEL1}" data-place="chan-trang">{TEL1T}</a></li><li><a href="tel:{TEL2}" data-place="chan-trang">{TEL2T}</a></li>'
      '<li><a href="mailto:sensegroup79@gmail.com" data-place="chan-trang">sensegroup79@gmail.com</a></li><li><a href="https://facebook.com/congtysensedalat" rel="noopener">Facebook</a></li></ul></div>\n'
      '</div>\n<div class="ft-bar"></div>\n<div class="ft-bot"><span>© 2026 Sense Group</span><span>Starting from the sense</span></div>\n</div>\n</footer>\n'
      f'<div class="mbar" id="mbar"><a href="tel:{TEL1}" data-place="thanh-duoi">Gọi</a><a href="https://zalo.me/0986338656" target="_blank" rel="noopener" data-place="thanh-duoi">Zalo</a>'
      '<a class="pri" href="#lien-he" data-brief="" data-place="thanh-duoi">Gửi yêu cầu</a></div>\n'
      f'<script>\n{js}</script>\n'
      '<script defer src="https://stats.wp.com/e-202651.js"></script>\n'
      '<script>_stq=window._stq||[];_stq.push(["view",{"v":"ext","blog":"215984052","post":"2822","tz":"7","srv":"sensegroup.vn","j":"1:13.7.2"}]);_stq.push(["clickTrackerInit","215984052","2822"]);</script>\n'
      '</body>\n</html>\n')
    out = ''.join(o)
    open(os.path.join(ROOT, 'index.html'), 'w', encoding='utf-8').write(out)
    print('index.html', len(out) // 1024, 'KB;', out.count('<li><div class="wp-block-latest-posts__featured-image">'), 'bài mới')


if __name__ == '__main__':
    build()
