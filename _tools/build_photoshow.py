#!/usr/bin/env python3
"""Dựng trang chính Sense Photoshow (sensegroup.vn/photo/): photo/home.vi.html và photo/home.en.html.
photo.js (nhánh main) điền danh sách sự kiện và ảnh vào các chỗ {{...}}. Sửa chữ ở đây rồi chạy: python3 _tools/build_photoshow.py"""
import os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'photo')
V = 2
T = {
 'vi': dict(
  lang='vi', locale='vi_VN', self='https://sensegroup.vn/photo/', other='?lang=en', otherlang='en', othername='English',
  title='Sense Photoshow – Chụp ảnh sự kiện Đà Lạt, khách quét QR có ảnh ngay | Sense Group',
  nav_find='Tìm ảnh', nav_how='Cách hoạt động', nav_contact='Liên hệ', skip='Tới phần tìm ảnh',
  h1='Khách cầm ảnh về khi tiệc còn đang vui',
  lead='Sense Photoshow là dịch vụ chụp ảnh sự kiện ở Đà Lạt của Sense Group. Ảnh vừa chụp được chỉnh rồi đưa lên album, khách quét mã QR để xem và tải, không cần cài ứng dụng.',
  cta1='Tìm ảnh của bạn', cta2='Mời Sense đến sự kiện',
  shutter='Bấm máy', vf='Màn hình LED đang chiếu ảnh mới nhất', live='Ảnh mới nhất', scan='Quét để nhận ảnh', scan2='Mở camera điện thoại và đưa vào mã', before='Ảnh gốc', aft='Đã chỉnh', drag='Kéo để so sánh', ill='Minh hoạ', match='Có bạn trong ảnh', spon='Nhà tài trợ', cap='Đêm gala thật vui! #TenSuKien #SenseGroup', hid='Đã ẩn', album='Album của khách', count='ảnh', sent='Ảnh đã sang điện thoại khách', demo='Thử bấm máy: ảnh lên màn hình LED rồi sang điện thoại khách',
  ev_h='Bạn vừa dự sự kiện nào?', ev_p='Gõ tên sự kiện, không cần dấu. Trong album, chụp một tấm selfie là lọc ra những ảnh có bạn.',
  ev_label='Tên sự kiện', ev_ph='Ví dụ: gala hiệp hội hoa', ev_none='Không có sự kiện nào khớp. Thử gõ ít chữ hơn, hoặc quét lại mã QR ở khu vực chụp ảnh.',
  in_h='Trong sự kiện', in_alt='Bàn điều khiển của Sense Media tại một hội nghị',
  steps=[('Ekip chụp như bình thường','Ảnh từ máy chụp vào thẳng trạm xử lý đặt tại chỗ.'),
         ('Trạm chỉnh và lọc ảnh','Cân sáng, chỉnh màu theo từng máy, mịn da nhẹ, giữ lại ảnh mờ hoặc nhắm mắt để ekip xem. Logo và khung của chương trình được chèn sẵn.'),
         ('Ảnh lên album và màn hình LED','Ảnh mới tự chạy trên màn hình sự kiện, kèm mã QR cho khách quét.'),
         ('Khách lấy ảnh của mình','Quét QR, chụp selfie để lọc ảnh có mình, rồi lưu hoặc chia sẻ. Khách không mất phí.')],
  af_h='Sau sự kiện, chọn ảnh bằng cách thả tim',
  af_p='Chủ tiệc nhận một link riêng, thả tim những tấm muốn lấy và ghi lời nhắn. Ekip nhận đúng danh sách file gốc để chỉnh kỹ, không phải dò từng số ảnh qua tin nhắn.',
  af_try='Thả tim thử vài tấm', af_heart='Chọn ảnh', af_list='Ekip nhận được', af_empty='Chưa có ảnh nào. Chạm trái tim trên ảnh.', af_n='file gốc',
  org_h='Ban tổ chức được gì',
  org=[('Khung ảnh nhà tài trợ','Logo nhà tài trợ đi theo mỗi tấm ảnh khách đăng lên mạng.'),
       ('Câu chia sẻ soạn sẵn','Hashtag và tên chương trình tự kèm theo khi khách bấm chia sẻ.'),
       ('Báo cáo sau sự kiện','Bao nhiêu người mở album, xem, lưu, chia sẻ, và những ảnh được thích nhất.'),
       ('Ẩn ảnh theo yêu cầu','Khách không muốn xuất hiện chỉ cần báo nhân viên Sense, ảnh được ẩn ngay.')],
  faq_h='Hỏi trước khi đặt',
  faq=[('Khách có phải cài ứng dụng không?','Không. Khách quét QR bằng camera điện thoại, album mở ngay trên trình duyệt.'),
       ('Ảnh selfie của khách có bị lưu lại không?','Không. Ảnh selfie được xử lý ngay trên điện thoại của khách. Hệ thống chỉ nhận một dãy số để so với ảnh trong album, không nhận tấm selfie.'),
       ('Album giữ được bao lâu?','Mặc định 7 ngày sau sự kiện. Cần lâu hơn, ban tổ chức báo Sense khi đặt. Ban tổ chức nhận bản lưu qua Google Drive.'),
       ('Sự kiện nào hợp?','Gala, hội nghị, tiệc cưới, year end party, hội thao, đêm nhạc và lễ hội.')],
  ct_h='Sự kiện của bạn vào ngày nào?', ct_p='Gọi hoặc nhắn Zalo ngày, địa điểm và số khách. Sense kiểm tra lịch ekip rồi báo lại cho bạn.',
  call='Gọi 0986 338 656', zalo='Nhắn Zalo',
  foot='Sense Photoshow là dịch vụ của <a href="https://sensegroup.vn/">Sense Group</a> (Giác Quan Đà Lạt), chạy trên hệ thống Sense AI Photo.',
  foot2='Muốn gỡ ảnh có mình? Gửi email tới <a href="mailto:media.sense.dalat@gmail.com">media.sense.dalat@gmail.com</a> kèm tên sự kiện.', privacy='Quyền riêng tư'),
 'en': dict(
  lang='en', locale='en_US', self='https://sensegroup.vn/photo/?lang=en', other='./?lang=vi', otherlang='vi', othername='Tiếng Việt',
  title='Sense Photoshow – Event photography in Da Lat, photos by QR code on the spot | Sense Group',
  nav_find='Find photos', nav_how='How it works', nav_contact='Contact', skip='Skip to photo search',
  h1='Guests take their photos home while the party is still on',
  lead='Sense Photoshow is Sense Group’s event photography service in Da Lat. Photos are edited and added to an album as they are shot. Guests scan a QR code to view and download them, with no app to install.',
  cta1='Find your photos', cta2='Bring Sense to your event',
  shutter='Take a photo', vf='LED screen showing the newest photo', live='Newest photo', scan='Scan for your photos', scan2='Point your phone camera at the code', before='Original', aft='Edited', drag='Drag to compare', ill='Illustration', match='You are in this one', spon='Sponsor', cap='What a gala night! #EventName #SenseGroup', hid='Hidden', album='Guest album', count='photos', sent='Photo sent to the guest’s phone', demo='Try it: a photo goes to the LED screen and the guest’s phone',
  ev_h='Which event were you at?', ev_p='Type the event name, accents optional. In the album, one selfie picks out the photos you are in.',
  ev_label='Event name', ev_ph='For example: gala hiep hoi hoa', ev_none='No event matches. Try fewer words, or scan the QR code at the photo area again.',
  in_h='During the event', in_alt='Sense Media control desk at a conference',
  steps=[('The crew shoots as usual','Photos go from the camera straight to an editing station on site.'),
         ('The station edits and filters','It balances light and colour for each camera, softens skin lightly, and holds back blurry or closed-eye shots for the crew to check. Your logo and frame are already on.'),
         ('Photos reach the album and the LED screen','New photos play on the event screen with a QR code for guests to scan.'),
         ('Guests get their own photos','They scan, take a selfie to filter photos of themselves, then save or share. Guests pay nothing.')],
  af_h='After the event, choose photos with a heart',
  af_p='The host gets a private link, taps a heart on the photos they want and leaves a note. The crew receives the exact list of original files to retouch, so nobody hunts for photo numbers in a chat.',
  af_try='Tap a few hearts', af_heart='Choose photo', af_list='What the crew receives', af_empty='Nothing yet. Tap the heart on a photo.', af_n='original files',
  org_h='What organisers get',
  org=[('Sponsor frames','Sponsor logos travel with every photo guests post online.'),
       ('A ready-made caption','Your hashtag and event name are added when guests share.'),
       ('A report afterwards','How many people opened the album, viewed, saved and shared, and which photos they liked most.'),
       ('Photos hidden on request','A guest who prefers not to appear tells a Sense staff member and the photo is hidden right away.')],
  faq_h='Before you book',
  faq=[('Do guests need an app?','No. They scan the QR code with the phone camera and the album opens in the browser.'),
       ('Is the guest’s selfie stored?','No. The selfie is processed on the guest’s own phone. The system receives only a series of numbers to compare with the album, never the selfie.'),
       ('How long does the album stay up?','7 days after the event by default. Tell Sense when booking if you need longer. Organisers receive a copy through Google Drive.'),
       ('Which events does it suit?','Galas, conferences, weddings, year-end parties, sports days, concerts and festivals.')],
  ct_h='When is your event?', ct_p='Call or message on Zalo with the date, venue and number of guests. Sense checks the crew’s schedule and gets back to you.',
  call='Call +84 986 338 656', zalo='Message on Zalo',
  foot='Sense Photoshow is a service of <a href="https://sensegroup.vn/">Sense Group</a> (Giác Quan Đà Lạt) and runs on the Sense AI Photo system.',
  foot2='Want a photo of you removed? Email <a href="mailto:media.sense.dalat@gmail.com">media.sense.dalat@gmail.com</a> with the event name.', privacy='Privacy'),
}
HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.8-4.7-9.6-9.3C1 7.4 3.3 4.2 6.7 4.2c2.2 0 4 1.200 5.300 3.100 1.300-1.900 3.100-3.100 5.300-3.100 3.400 0 5.700 3.200 4.300 7C19.800 15.800 12 20.500 12 20.500z"/></svg>'
FILES = ['DSC_0412.ARW', 'DSC_0437.ARW', 'DSC_0455.ARW', 'DSC_0468.ARW', 'DSC_0490.ARW', 'DSC_0513.ARW']
def page(t):
    st, og = t['steps'], t['org']
    S = lambda i: '{{S%d}}' % i
    im = lambda i, c='': f'<img{c} src="{S(i)}" alt="" width="600" height="400" loading="lazy" decoding="async">'
    cap = lambda x, n: f'<div class="t-c"><h3><span>{n}</span>{x[0]}</h3><p>{x[1]}</p></div>'
    steps = f'''<ol class="bento">
      <li class="t t1"><div class="t-v"><img src="/home-assets/p-media.jpg" alt="{t['in_alt']}" width="800" height="600" loading="lazy" decoding="async"></div>{cap(st[0], 1)}</li>
      <li class="t t2"><div class="t-v ba" style="--x:50%">{im(4)}{im(4, ' class="raw"')}<span class="tag l">{t['before']}</span><span class="tag r">{t['aft']}</span><i aria-hidden="true"></i><input type="range" min="0" max="100" value="50" aria-label="{t['drag']}"><span class="ill">{t['ill']}</span></div>{cap(st[1], 2)}</li>
      <li class="t t3"><div class="t-v fan">{im(2)}{im(0)}{im(3)}<div class="mini"><img src="assets/qr-photoshow.svg" alt="" width="120" height="120"><b>{t['scan']}</b></div></div>{cap(st[2], 3)}</li>
      <li class="t t4"><div class="t-v face"><div class="grid6">{im(1)}{im(5, ' class="me"')}{im(3)}{im(7, ' class="me"')}{im(2)}{im(6, ' class="me"')}</div><svg class="self" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="37"/><path d="M12 26V14h12M56 14h12v12M68 54v12H56M24 66H12V54"/><path d="M30 34v3M50 34v3M29 48c6 7 16 7 22 0"/></svg><span class="tag ok">{t['match']}</span></div>{cap(st[3], 4)}</li></ol>'''
    vis = [f'<div class="o-v frame">{im(3)}<p><i></i><i></i><i></i>{t["spon"]}</p></div>',
           f'<div class="o-v share">{im(0)}<p>{t["cap"]}</p></div>',
           '<div class="o-v rep"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>',
           f'<div class="o-v hide">{im(1)}{im(2)}{im(4)}<span class="tag">{t["hid"]}</span></div>']
    org = ''.join(f'<li>{v}<h3>{a}</h3><p>{b}</p></li>' for v, (a, b) in zip(vis, og))
    faq = ''.join(f'<details><summary>{a}</summary><p>{b}</p></details>' for a, b in t['faq'])
    picks = ''.join(f'<div class="pk"><img src="{{{{S{i + 2}}}}}" alt="" width="600" height="400" loading="lazy" decoding="async"><button type="button" aria-pressed="{"true" if i in (1,) else "false"}" aria-label="{t["af_heart"]} {i + 1}" data-file="{f}">{HEART}</button></div>' for i, f in enumerate(FILES))
    return f'''<!DOCTYPE html>
<html lang="{t['lang']}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="theme-color" content="#0a1428">
<title>{t['title']}</title>
<meta name="description" content="{{{{DESC}}}}">
<link rel="canonical" href="{t['self']}">
<link rel="alternate" hreflang="vi" href="https://sensegroup.vn/photo/">
<link rel="alternate" hreflang="en" href="https://sensegroup.vn/photo/?lang=en">
<link rel="alternate" hreflang="x-default" href="https://sensegroup.vn/photo/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Sense Photoshow">
<meta property="og:locale" content="{t['locale']}">
<meta property="og:title" content="{t['title']}">
<meta property="og:description" content="{{{{DESC}}}}">
<meta property="og:url" content="{t['self']}">
<meta property="og:image" content="https://sensegroup.vn{{{{OG}}}}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{{{{LD}}}}</script>
<link rel="icon" href="/wp-content/uploads/2026/11/sense-group-logo-vuong.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Montserrat:wght@700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="assets/home.css?v={V}">
</head>
<body>
<a class="skip" href="#anh">{t['skip']}</a>
<header class="bar"><div class="wrap">
    <a class="brand" href="./"><img src="/wp-content/uploads/2026/11/sense-group-logo-vuong.png" alt="" width="40" height="40">Sense Photoshow</a>
    <nav><a href="#anh">{t['nav_find']}</a><a href="#cach">{t['nav_how']}</a><a href="#lien-he">{t['nav_contact']}</a></nav>
    <a class="lang" href="{t['other']}" lang="{t['otherlang']}">{t['othername']}</a>
</div></header>
<div class="hero">
  <div class="beams" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
  <div class="wrap say">
    <h1>{t['h1']}</h1>
    <p>{t['lead']}</p>
    <div class="acts"><a class="b b-g" href="#anh">{t['cta1']}</a><a class="b b-l" href="#lien-he">{t['cta2']}</a></div>
  </div>
  <div class="stage" id="demo" role="group" aria-label="{t['demo']}">
    <div class="led"><img id="vf" src="{{{{S0}}}}" alt="{t['vf']}" width="600" height="400"><span class="flash" id="flash"></span><p><i></i>{t['live']}</p><img class="led-qr" src="assets/qr-photoshow.svg" alt="" width="120" height="120"></div>
    <div class="stand"><b>{t['scan']}</b><img src="assets/qr-photoshow.svg" alt="QR: sensegroup.vn/photo" width="200" height="200"><p>{t['scan2']}</p></div>
    <button class="shot" id="shot" type="button"><span aria-hidden="true"></span>{t['shutter']}</button>
    <div class="phone"><p><b>{t['album']}</b><span><span id="n">2</span> {t['count']}</span></p><div class="roll" id="roll"><img src="{{{{S4}}}}" alt="" width="600" height="400"><img src="{{{{S5}}}}" alt="" width="600" height="400"></div></div>
    <p class="sr" id="say" role="status" data-t="{t['sent']}"></p>
  </div>
</div>
<main>
  <section class="wrap sec" id="anh">
    <div class="find">
      <div><h2>{t['ev_h']}</h2><p>{t['ev_p']}</p></div>
      <form role="search" onsubmit="return false"><label class="sr" for="q">{t['ev_label']}</label><input id="q" type="search" placeholder="{t['ev_ph']}" autocomplete="off" enterkeyhint="search"></form>
    </div>
    <div class="evs" id="evs">
{{{{EVENTS}}}}
    </div>
    <p class="none" id="none" role="status" hidden>{t['ev_none']}</p>
  </section>
  <section class="wrap sec" id="cach"><h2>{t['in_h']}</h2>{steps}</section>
  <section class="after">
    <div class="wrap sec">
      <div class="af-t"><h2>{t['af_h']}</h2><p>{t['af_p']}</p></div>
      <div class="af">
        <div><p class="hint">{t['af_try']}</p><div class="pks" id="pks">{picks}</div></div>
        <div class="recv"><p><b>{t['af_list']}</b><span id="fn" data-t="{t['af_n']}"></span></p><ul id="files" aria-live="polite" data-empty="{t['af_empty']}"></ul></div>
      </div>
    </div>
  </section>
  <section class="wrap sec"><h2>{t['org_h']}</h2><ul class="org">{org}</ul></section>
  <section class="wrap sec two"><h2>{t['faq_h']}</h2><div class="faq">{faq}</div></section>
  <section class="contact" id="lien-he"><div class="beams" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="wrap sec"><h2>{t['ct_h']}</h2><p>{t['ct_p']}</p><div class="acts"><a class="b b-g" href="tel:+84986338656">{t['call']}</a><a class="b b-l" href="https://zalo.me/0986338656" target="_blank" rel="noopener">{t['zalo']}</a></div></div></section>
</main>
<footer class="wrap foot"><p>{t['foot']}</p><p>{t['foot2']} <a href="privacy.html">{t['privacy']}</a></p></footer>
<script type="application/json" id="shots">{{{{SHOTS}}}}</script>
<script src="assets/home.js?v={V}" defer></script>
</body>
</html>
'''
for k, t in T.items():
    open(os.path.join(OUT, f'home.{k}.html'), 'w', encoding='utf-8').write(page(t))
    print('home.' + k)
