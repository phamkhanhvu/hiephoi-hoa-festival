#!/usr/bin/env python3
"""Dựng tuyến tham quan HTX Vườn Nhà theo từng chặng (kiểu web làng hoa):
- trang mở đầu  /htx-vuon-nha-da-lat/tham-quan/            (lời chào + sơ đồ tuyến)
- 10 trang chặng /htx-vuon-nha-da-lat/tham-quan/chang-N/
- tour.css, tour.js (thanh thuyết minh, chuyển chặng không tải lại trang)
Chạy: python3 tools-nongsan/build_tour.py <thư mục gốc của site nongsan>
Lời thuyết minh chỉ dùng thông tin HTX và báo chí đã công bố (xem NGUON ở cuối)."""
import sys, os, re, json, html

ROOT = sys.argv[1] if len(sys.argv) > 1 else 'nongsan'
TOOLS = os.path.dirname(os.path.abspath(__file__))
BASE = '/htx-vuon-nha-da-lat/tham-quan/'
OUT = os.path.join(ROOT, 'htx-vuon-nha-da-lat', 'tham-quan')
VER = '3'
ZONES = {'vuon': 'Nhà vườn', 'xuong': 'Nhà xưởng', 'quay': 'Quầy đặc sản'}
HOT = 'https://vuonnhadalat.com/upload/images/'

WELCOME = """Xin chào anh chị. Mời anh chị bước vào tuyến tham quan Hợp tác xã Vườn Nhà Đà Lạt, tại Xuân Thành, phường Xuân Trường – Đà Lạt.
Hợp tác xã thành lập năm 2019 và tự gọi mình là “mảnh vườn chung”: nơi người nông dân yên tâm trồng, còn người ở phố yên tâm ăn.
Tuyến có mười chặng, đi theo đúng đường của một bó rau. Bốn chặng đầu ở nhà vườn, nơi rau mọc. Năm chặng tiếp theo ở nhà xưởng, nơi rau được sơ chế, sấy và đóng gói. Chặng cuối là quầy đặc sản.
Ở mỗi chặng, anh chị nghe thuyết minh, rồi bấm Chặng tiếp để đi tiếp. Trong vườn, mời anh chị đi theo lối đi. Vào xưởng, mời anh chị làm theo hướng dẫn của nhân viên.
Mình bắt đầu với chặng một: khu canh tác và nhà kính."""

STOPS = [
 dict(z='vuon', t='Khu canh tác và nhà kính',
  lead='Đi giữa các luống rau và hệ thống nhà kính của hợp tác xã.',
  thu='Bước vào một nhà kính và so không khí bên trong với bên ngoài.',
  say="""Chặng một. Khu canh tác và nhà kính.
Anh chị đang đứng giữa vườn của Vườn Nhà. Hợp tác xã có ba mươi nghìn mét vuông diện tích vườn.
Nhiều luống rau nằm dưới mái che. Nhà kính giúp cây tránh mưa dập, bớt sâu bệnh, và người trồng chủ động được nước tưới.
Vườn Nhà chọn cách làm thuận tự nhiên, gói trong ba ý: canh tác an toàn, có trách nhiệm, ưu tiên sinh học. Sâu bệnh được kiểm soát trước hết bằng thiên địch, tức là những côn trùng có ích. Việc tưới được điều khiển từ xa, để lượng nước đều và vừa đủ.
Rau ăn lá ở đây trồng theo hướng hữu cơ. Rau củ và quả trồng theo tiêu chuẩn VietGAP.
Mời anh chị sang chặng hai, để nhận mặt những loại rau củ đang vào mùa."""),
 dict(z='vuon', t='Rau củ, trái cây theo mùa',
  lead='Nhận mặt từng loại đang vào vụ, trong đó có những giống ít thấy ngoài chợ.',
  thu='Đoán tên ba loại rau củ quanh mình trước khi hỏi người dẫn.',
  img=(HOT + 'dich-vu-1.jpg', 'Nông sản Đà Lạt của Vườn Nhà'),
  say="""Chặng hai. Rau củ, trái cây theo mùa.
Mỗi mùa, vườn có những loại khác nhau. Vườn Nhà được nhiều người biết vì hay trồng giống lạ.
Có ớt trái cây Sweet Palermo, vị ngọt, ăn sống được. Có cà rốt cọng tím, cải cầu vồng, lơ san hô và cải xoăn.
Nổi tiếng nhất là bí sợi mì. Quả bí này nấu chín thì ruột tơi ra thành từng sợi, trông như sợi mì. Năm 2018, chị Vân, giám đốc hợp tác xã, trồng thử trên khoảng năm trăm mét vuông. Từ năm 2022, bí sợi mì được trồng đều mỗi tháng.
Giống mới nào cũng đi theo cách đó: trồng thử trên diện tích nhỏ, theo dõi từ lúc cây lớn đến khi thu hoạch, rồi mới tính chuyện trồng nhiều.
Anh chị thử đoán tên các loại quanh mình, rồi mời sang chặng ba, xem rau được chăm và hái thế nào."""),
 dict(z='vuon', t='Chăm sóc và thu hoạch',
  lead='Lúc rau rời luống để về xưởng.',
  thu='Nếu được người làm vườn mời, tự tay cắt một cây rau.',
  say="""Chặng ba. Chăm sóc và thu hoạch.
Đây là lúc rau rời luống. Anh chị hãy xem người làm vườn chăm cây và thu hoạch. Mỗi cây rau được cắt và xếp nhẹ tay, vì rau đã dập từ ngoài luống thì về tới xưởng không cứu được.
Rau ở Vườn Nhà được nuôi bằng đất sạch, nước sạch, theo một quy trình khép kín từ khâu chọn giống đến lúc thu hoạch.
Rau thu hoạch xong được đưa về nhà xưởng, nơi anh chị sẽ ghé ở nửa sau của tuyến.
Nếu được người làm vườn mời, anh chị hãy thử tự tay cắt một cây rau. Sau đó mời anh chị sang chặng bốn, trò chuyện với người nông dân."""),
 dict(z='vuon', t='Trò chuyện với người nông dân',
  lead='Hỏi thẳng người trồng về nghề làm rau.',
  thu='Hỏi người trồng một câu về nghề, ví dụ loại nào khó trồng nhất.',
  say="""Chặng bốn. Trò chuyện với người nông dân.
Vườn Nhà không làm một mình. Hơn hai trăm hộ nông dân đang liên kết với hợp tác xã, trên gần ba mươi héc-ta trồng theo VietGAP.
Hợp tác xã đưa giống, vật tư, hướng dẫn kỹ thuật, rồi thu mua nông sản ngay tại vườn. Người trồng yên tâm về đầu ra, để dồn sức cho việc trồng cho tốt.
Đây là lúc để anh chị hỏi thẳng người trồng: loại nào khó trồng nhất, một ngày ở vườn bắt đầu từ mấy giờ.
Phần nhà vườn kết thúc ở đây. Nếu anh chị chỉ dạo vườn, mời đi thẳng tới quầy đặc sản ở chặng mười. Còn nếu đi trọn tuyến, mời anh chị theo sọt rau về nhà xưởng, bắt đầu với chặng năm."""),
 dict(z='xuong', t='Tiếp nhận nông sản',
  lead='Nơi rau củ từ vườn và các hộ liên kết về tới xưởng sau khi thu hoạch.',
  thu='Để ý xem rau từ vườn về xưởng được xếp và ghi nhận ra sao.',
  say="""Chặng năm. Tiếp nhận nông sản.
Mời anh chị vào nhà xưởng. Đây là khu chế biến thực phẩm, nên mình làm theo hướng dẫn của nhân viên về trang phục và vệ sinh.
Rau củ từ vườn của hợp tác xã và từ các hộ liên kết được đưa về đây sau khi thu hoạch. Mọi công đoạn trong xưởng bắt đầu từ cửa nhận hàng này.
Từ đây, nông sản lần lượt đi qua bốn bước nữa: phân loại và sơ chế, sấy thăng hoa, đóng gói, rồi kiểm soát chất lượng. Anh chị sẽ đi theo đúng thứ tự đó.
Mời anh chị sang chặng sáu: phân loại và sơ chế."""),
 dict(z='xuong', t='Phân loại và sơ chế',
  lead='Từng mẻ rau củ được phân loại và làm sạch trước khi đi tiếp.',
  thu='So cách phân loại, làm sạch ở đây với cách rửa rau ở nhà.',
  img=('/img/vndl-so-che.jpg', 'Sơ chế rau củ tại HTX Vườn Nhà Đà Lạt'),
  say="""Chặng sáu. Phân loại và sơ chế.
Ở đây, từng mẻ rau củ được phân loại và làm sạch trước khi đi tiếp. Có phần sẽ ra thị trường ở dạng tươi, có phần đi vào chế biến.
Vườn Nhà vận hành theo mô hình kinh tế tuần hoàn. Phụ phẩm nông nghiệp được tận dụng lại, để bảo vệ đất và giữ sinh kế bền vững cho người nông dân.
Quy trình sơ chế và đóng gói của hợp tác xã là quy trình khép kín, đạt chứng nhận ISO 9001:2015.
Một phần rau củ ở đây sẽ không ra chợ ở dạng tươi. Mời anh chị sang chặng bảy, nơi thú vị nhất của xưởng: sấy thăng hoa."""),
 dict(z='xuong', t='Sấy thăng hoa',
  lead='Xem rau củ, trái cây được sấy mà vẫn giữ hình dáng, màu sắc và hương vị.',
  thu='Nếu được mời nếm, so một miếng quả sấy thăng hoa với quả tươi cùng loại.',
  img=(HOT + 'dich-vu-2.jpg', 'Tham quan xưởng sấy thăng hoa tại Vườn Nhà'),
  say="""Chặng bảy. Sấy thăng hoa.
Đây là công nghệ chế biến chủ lực của Vườn Nhà.
Sấy thông thường dùng hơi nóng để nước bốc đi, nên quả teo lại và sậm màu. Sấy thăng hoa làm ngược lại. Quả được cấp đông thật sâu, rồi đưa vào môi trường chân không. Ở đó, nước đá trong quả biến thẳng thành hơi mà không tan thành nước.
Nhờ không qua hơi nóng, quả giữ được hình dáng, màu sắc và hương vị. Theo hợp tác xã, cách sấy này giữ được gần chín mươi chín phần trăm dưỡng chất của rau củ.
Vườn Nhà đi từ nhỏ mà lên. Năm 2020, hợp tác xã bắt đầu với một chiếc máy sấy nhỏ, mỗi mẻ năm mươi ký. Sau đó mới xây xưởng và đầu tư sấy thăng hoa.
Dâu tây, sầu riêng, ớt Palermo, sữa chua khô và bột rau củ của Vườn Nhà đều đi qua công đoạn này.
Sấy xong, sản phẩm rất giòn và dễ hút ẩm, nên phải đóng gói ngay. Mời anh chị sang chặng tám."""),
 dict(z='xuong', t='Đóng gói thành phẩm',
  lead='Sản phẩm được đóng gói và dán nhãn trước khi rời xưởng.',
  thu='Đọc nhãn một sản phẩm: tìm dấu OCOP và mã QR.',
  img=('/img/vndl-hop.jpg', 'Thùng rau củ quả HTX Vườn Nhà Đà Lạt'),
  say="""Chặng tám. Đóng gói thành phẩm.
Hàng tươi và hàng sấy đều kết thúc ở khâu này. Xưởng có máy hút chân không, máy đóng gói và máy ràng dây tự động.
Anh chị nhìn lên nhãn sẽ thấy vài dấu chứng nhận. Hợp tác xã có mười hai sản phẩm đạt OCOP từ ba sao trở lên. Một số sản phẩm chủ lực còn mang nhãn hiệu chứng nhận “Đà Lạt, kết tinh kỳ diệu từ đất lành” của tỉnh Lâm Đồng.
Trên nhãn còn một ô vuông nhỏ, đó là mã QR. Mời anh chị lấy điện thoại ra và sang chặng chín."""),
 dict(z='xuong', t='Kiểm soát chất lượng và truy xuất nguồn gốc',
  lead='Mỗi sản phẩm mang một mã QR để tra nhật ký canh tác.',
  thu='Mở máy ảnh điện thoại và quét mã QR trên một gói rau.',
  img=('/img/vndl-cai-2.jpg', 'Túi rau đóng gói có nhãn mã QR'),
  say="""Chặng chín. Kiểm soát chất lượng và truy xuất nguồn gốc.
Mỗi sản phẩm của Vườn Nhà mang một mã QR. Anh chị mở máy ảnh trên điện thoại và quét thử một gói rau.
Màn hình sẽ hiện nhật ký canh tác của chính gói rau đó, từ khâu chọn giống cho tới lúc đến tay người dùng. Người mua không cần tin lời quảng cáo, vì có thể tự mình kiểm chứng.
Đây cũng là công đoạn cuối trong xưởng: kiểm soát chất lượng trước khi sản phẩm rời đi.
Vậy là anh chị đã đi hết đường của một bó rau, từ luống tới hộp. Mời anh chị sang chặng mười, cũng là chặng cuối: quầy đặc sản."""),
 dict(z='quay', t='Mua sắm đặc sản',
  lead='Điểm cuối của tuyến, nơi nếm lại những gì vừa xem.',
  thu='Nếm thử trước khi chọn quà, và hỏi nhân viên loại nào đang vào mùa.',
  img=('/img/vndl-quay.jpg', 'Quầy rau củ đóng gói Vườn Nhà Đà Lạt'),
  say="""Chặng mười. Quầy đặc sản.
Những gì anh chị vừa thấy ngoài vườn và trong xưởng, giờ nằm trên kệ. Có rau củ tươi theo mùa, trà thảo mộc, bột rau củ và trái cây sấy thăng hoa. Có hồng treo gió, hồng sấy và chuối Laba sấy dẻo.
Nếu cần quà cho người thân hay đối tác, anh chị có thể chọn giỏ quà và hộp quà đặc sản của hợp tác xã.
Về nhà muốn mua lại, anh chị vào website của hợp tác xã, hoặc gian hàng Vườn Nhà trên các sàn thương mại điện tử.
Cảm ơn anh chị đã đi cùng một bó rau, từ luống đến hộp quà. Mong rằng thứ anh chị mang về không chỉ là túi quà, mà còn là hình ảnh những người trồng rau anh chị vừa gặp.
Hẹn gặp lại anh chị vào một mùa khác của vườn."""),
]
N = len(STOPS)
e = html.escape
url = lambda k: BASE if k == 0 else f'{BASE}chang-{k}/'
audio = lambda k: f'{BASE}audio/' + ('loi-chao' if k == 0 else f'chang-{k}') + '.mp3'

HEAD = """<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="https://nongsanxuantruongdalat.com{path}">
<meta property="og:type" content="website">
<meta property="og:title" content="{ogt}">
<meta property="og:description" content="{desc}">
<meta property="og:image" content="https://nongsanxuantruongdalat.com/img/vndl-so-che.jpg">
<meta property="og:url" content="https://nongsanxuantruongdalat.com{path}">
<meta name="theme-color" content="#1d3a2a">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%231d3a2a'/%3E%3Cpath d='M32 14c10 6 14 16 10 26-3 7-10 10-10 10s-7-3-10-10c-4-10 0-20 10-26z' fill='%23a7c957'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=Fraunces:opsz,wght@9..144,500;9..144,700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/site.css">
<link rel="stylesheet" href="{base}tour.css?v={ver}">
</head>
"""
HEADER = """<header id="hd" class="solid">
  <div class="wrap nav">
    <a class="brand" href="/" aria-label="Nông sản Xuân Trường – Đà Lạt">
      <img src="/img/logo-icon.jpg" alt="" class="logo-ic">
      <span>Nông sản Xuân Trường<small>Đà Lạt · Lâm Đồng</small></span>
    </a>
    <button class="burger" id="bg" aria-label="Mở menu" aria-expanded="false" aria-controls="mn">☰</button>
    <ul class="menu" id="mn">
{items}
    </ul>
  </div>
</header>
"""
FOOT = """<footer>
  <div class="wrap">
    <div class="foot">
      <div><h4>Nông sản Xuân Trường – Đà Lạt</h4><p>Cổng thông tin giới thiệu nông sản, cơ sở sản xuất và du lịch trải nghiệm nông nghiệp trên địa bàn phường Xuân Trường – Đà Lạt, tỉnh Lâm Đồng.</p></div>
      <div><h4>Danh mục</h4><ul><li><a href="/">Trang chủ</a></li><li><a href="/#nong-san">Nông sản</a></li><li><a href="/#co-so">Cơ sở tiêu biểu</a></li><li><a href="/htx-vuon-nha-da-lat/">HTX Vườn Nhà Đà Lạt</a></li><li><a href="/htx-vuon-nha-da-lat/tham-quan/">Tuyến tham quan Vườn Nhà</a></li></ul></div>
      <div><h4>Liên hệ</h4><ul><li>Đang cập nhật</li></ul></div>
    </div>
    <div class="copy">© 2026 nongsanxuantruongdalat.com</div>
  </div>
</footer>
"""
SCRIPT = f'<script src="{BASE}tour.js?v={VER}" defer></script>\n'


def figure(img):
    if not img: return ''
    src, alt = img
    hot = ' referrerpolicy="no-referrer" onerror="this.closest(\'figure\').remove()"' if src.startswith('http') else ''
    return f'<figure><img src="{e(src)}" alt="{e(alt)}" loading="lazy"{hot}></figure>'


def stop_page(k):
    S = STOPS[k - 1]; prev = k - 1; nxt = k + 1 if k < N else None
    paras = S['say'].split('\n')[1:]
    cur = ' aria-current="step"'
    dots = ''.join('<li><a href="%s" data-tour-start class="z-%s"%s aria-label="Chặng %d: %s">%d</a></li>' % (url(i), STOPS[i - 1]['z'], cur if i == k else '', i, e(STOPS[i - 1]['t']), i) for i in range(1, N + 1))
    items = f'      <li><a href="{BASE}">Sơ đồ tuyến</a></li>\n      <li><a href="{BASE}#dat-lich">Đặt lịch</a></li>\n      <li><a href="/htx-vuon-nha-da-lat/">← HTX Vườn Nhà</a></li>'
    prev_t = 'Lời chào' if prev == 0 else STOPS[prev - 1]['t']
    prev_l = 'Mở đầu' if prev == 0 else 'Chặng %d' % prev
    nav = '<a class="ch-prev" href="%s" data-tour-start><small>%s</small>%s</a>' % (url(prev), prev_l, e(prev_t))
    if nxt: nav += '<a class="ch-next" href="%s" data-tour-start><small>Chặng %d</small>%s</a>' % (url(nxt), nxt, e(STOPS[nxt - 1]['t']))
    else: nav += '<a class="ch-next" href="%s#dat-lich"><small>Hết tuyến</small>Đặt lịch tham quan</a>' % BASE
    body = f"""<body class="chang">
{HEADER.format(items=items)}
<main data-z="{S['z']}">
<section class="ch-hero">
  <div class="wrap ch-wrap">
    <div class="crumb"><a href="/">Trang chủ</a> › <a href="/htx-vuon-nha-da-lat/">HTX Vườn Nhà Đà Lạt</a> › <a href="{BASE}">Tuyến tham quan</a> › Chặng {k}</div>
    <ol class="ch-dots" aria-label="Mười chặng của tuyến">{dots}</ol>
    <p class="ch-zone"><span></span>{ZONES[S['z']]}, chặng {k} trên {N}</p>
    <h1>{e(S['t'])}</h1>
    <p class="sec-lead">{e(S['lead'])}</p>
  </div>
</section>
<section class="ch-body">
  <div class="wrap ch-wrap ch-grid">
    <div class="ch-say">
      <h2>Lời thuyết minh</h2>
      {''.join('<p>' + e(p) + '</p>' for p in paras)}
    </div>
    <aside class="ch-side">
      {figure(S.get('img'))}
      <div class="ch-try"><h2>Nên thử ở chặng này</h2><p>{e(S['thu'])}</p></div>
    </aside>
  </div>
  <nav class="wrap ch-wrap ch-nav" aria-label="Chuyển chặng">{nav}</nav>
</section>
</main>
{FOOT}{SCRIPT}</body>
</html>
"""
    title = f'Chặng {k}: {S["t"]} | Tuyến tham quan HTX Vườn Nhà Đà Lạt'
    desc = f'Chặng {k} trên {N} của tuyến tham quan HTX Vườn Nhà Đà Lạt: {S["lead"]} Có lời thuyết minh để nghe và đọc tại chỗ.'
    return HEAD.format(title=e(title), desc=e(desc), path=url(k), ogt=e(title), base=BASE, ver=VER) + body


CSS_EXTRA = r"""
/* ---------- nghe thuyết minh: lời chào trên trang mở đầu ---------- */
.tq-hero .btns .btn.sec{margin:0}
.welcome{padding:3.2rem 0 0}
.welcome-box{border-top:1px solid var(--rule);border-bottom:1px solid var(--rule);padding:2rem 0;display:grid;grid-template-columns:minmax(0,18rem) minmax(0,44rem);gap:2.5rem;justify-content:space-between}
.welcome h2{font-size:clamp(1.5rem,3vw,2rem);color:var(--tea)}
.welcome .btn{margin-top:1.1rem}
.welcome p{max-width:44rem}.welcome p+p{margin-top:.7rem}
.stop .listen{display:inline-block;margin-top:.7rem;color:var(--tea2);font-weight:600;text-underline-offset:3px}

/* ---------- trang từng chặng ---------- */
.ch-wrap{width:min(1000px,92vw)}
main[data-z=vuon]{--c:var(--vuon)}main[data-z=xuong]{--c:var(--xuong)}main[data-z=quay]{--c:var(--quay)}
.ch-hero{padding:7.2rem 0 2.4rem;background:linear-gradient(160deg,#e7eee1,#faf7f0 62%)}
.ch-dots{list-style:none;display:flex;flex-wrap:wrap;gap:.45rem;margin:0 0 1.6rem}
.ch-dots a{display:grid;place-items:center;width:2.2rem;height:2.2rem;border-radius:50%;text-decoration:none;font:700 .95rem 'Fraunces',Georgia,serif;color:var(--tea);border:2px solid var(--zc);background:transparent}
.ch-dots a.z-vuon{--zc:var(--vuon)}.ch-dots a.z-xuong{--zc:var(--xuong)}.ch-dots a.z-quay{--zc:var(--quay)}
.ch-dots a[aria-current]{background:var(--zc);color:#fff;transform:scale(1.18)}
.ch-zone{font-weight:600;color:var(--tea2);display:flex;align-items:center;gap:.55rem}
.ch-zone span{width:.8rem;height:.8rem;border-radius:50%;background:var(--c);flex:none}
.ch-hero h1{font-size:clamp(2.2rem,5.2vw,3.8rem);color:var(--tea);margin-top:.5rem;max-width:16ch}
.ch-hero .sec-lead{margin-top:1rem}
.ch-body{padding:2.6rem 0 4rem}
.ch-grid{display:grid;grid-template-columns:minmax(0,38rem) minmax(0,320px);gap:3rem;justify-content:space-between;align-items:start}
.ch-say h2,.ch-try h2{font:700 1rem 'Be Vietnam Pro',system-ui,sans-serif;color:var(--tea2);margin-bottom:.8rem}
.ch-say p{font-size:1.12rem;line-height:1.75}.ch-say p+p{margin-top:1rem}
.ch-side figure{border-radius:18px;overflow:hidden;aspect-ratio:4/3;background:#e6e9df;margin-bottom:1.4rem}
.ch-side figure img{width:100%;height:100%;object-fit:cover;display:block}
.ch-try{border-left:4px solid var(--c);padding:.2rem 0 .2rem 1.1rem}
.ch-nav{display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-top:3rem;border-top:1px solid var(--rule);padding-top:1.6rem}
.ch-nav a{text-decoration:none;color:var(--tea);font:700 1.2rem/1.25 'Fraunces',Georgia,serif}
.ch-nav small{display:block;font:500 .85rem 'Be Vietnam Pro',system-ui,sans-serif;color:var(--muted);margin-bottom:.2rem}
.ch-next{text-align:right}
.ch-nav a:hover{color:var(--kaki)}

/* ---------- thanh thuyết minh (cố định ở đáy) ---------- */
body.has-tour{padding-bottom:88px}
.tour{position:fixed;left:0;right:0;bottom:0;z-index:30;background:var(--tea);color:#fff;box-shadow:0 -10px 26px rgba(15,30,22,.22)}
.tour-in{width:min(1160px,92vw);margin:0 auto;padding:12px 0;display:flex;align-items:center;gap:14px}
.tour button,.tour a{font-family:'Be Vietnam Pro',system-ui,sans-serif}
.tour-play{flex:none;width:52px;height:52px;border-radius:50%;border:0;background:var(--leaf);cursor:pointer;display:grid;place-items:center}
.tour-play .ic{width:0;height:0;border-left:16px solid var(--tea);border-top:10px solid transparent;border-bottom:10px solid transparent;margin-left:4px}
.tour.on .tour-play .ic{width:16px;height:18px;border:0;margin:0;background:linear-gradient(90deg,var(--tea) 0 35%,transparent 35% 65%,var(--tea) 65%)}
.tour-meta{flex:1;min-width:0}
.tour-k{font-size:.78rem;color:#c9d6cc}
.tour-t{font:700 1.1rem/1.25 'Fraunces',Georgia,serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tour-bar{height:4px;background:rgba(255,255,255,.18);border-radius:4px;margin-top:8px;cursor:pointer}
.tour-bar span{display:block;height:100%;width:0;background:var(--leaf);border-radius:4px}
.tour-time{font-size:.82rem;color:#c9d6cc;font-variant-numeric:tabular-nums;white-space:nowrap}
.tour-rate{font-size:.85rem;color:#fff;background:none;border:1px solid rgba(255,255,255,.3);border-radius:99px;padding:7px 12px;cursor:pointer}
.tour-nav{display:flex;gap:8px;align-items:center}
.tour-nav a{text-decoration:none;font-size:.9rem;border-radius:99px;padding:9px 14px;white-space:nowrap;color:#fff}
.tour-nav .tp{border:1px solid rgba(255,255,255,.3)}
.tour-nav .tn{background:var(--kaki);font-weight:600;padding:9px 16px}
.tour.noaudio .tour-play,.tour.noaudio .tour-bar,.tour.noaudio .tour-time,.tour.noaudio .tour-rate{display:none}
.tour :focus-visible{outline:3px solid var(--leaf);outline-offset:3px}

@media (max-width:860px){
  .welcome-box{grid-template-columns:1fr;gap:1.2rem}
  .ch-hero{padding:6rem 0 1.8rem}
  .ch-dots{gap:.3rem}
  .ch-dots a{width:1.8rem;height:1.8rem;font-size:.8rem}
  .ch-grid{grid-template-columns:1fr;gap:2rem}
  .ch-side{display:contents}
  .ch-side figure{order:-1;margin-bottom:0}
  .ch-try{order:2}
  .ch-body{padding-top:1.6rem}
  .ch-side figure{aspect-ratio:16/10}
  .ch-nav a{font-size:1.05rem}
  body.has-tour{padding-bottom:124px}
  .tour-in{flex-wrap:wrap;gap:8px 10px;padding:10px 0}
  .tour-play{width:46px;height:46px}
  .tour-meta{flex:1 1 calc(100% - 60px)}
  .tour-t{font-size:1rem}
  .tour-time{order:2}.tour-rate{order:3;padding:6px 10px}
  .tour-nav{order:5;margin-left:auto}
  .tour-nav .tn span{display:none}
  .tour.noaudio .tour-in{flex-wrap:nowrap}
  .tour.noaudio .tour-meta{flex:1 1 auto}
  body.has-tour:has(.tour.noaudio){padding-bottom:84px}
}
"""

JS = r"""/* Tuyến tham quan có thuyết minh: chuyển chặng không tải lại trang, để giọng đọc phát ngay trong cú chạm của khách (kể cả iPhone). */
(function(){
var BASE=%(base)s, TITLES=%(titles)s, V='?v=%(ver)s', N=TITLES.length-1;
function idxOf(u){var p=new URL(u,location.href).pathname;if(p===BASE||p===BASE+'index.html')return 0;var m=p.match(/\/tham-quan\/chang-(\d+)\/?(index\.html)?$/);return m&&+m[1]>=1&&+m[1]<=N?+m[1]:-1}
function href(k){return k===0?BASE:BASE+'chang-'+k+'/'}
function src(k){return BASE+'audio/'+(k===0?'loi-chao':'chang-'+k)+'.mp3'+V}
var A=new Audio();A.preload='metadata';
var bar=null,i=-1,rates=[1,1.25,0.85],ri=0;
function fmt(t){t=Math.max(0,Math.floor(t||0));return Math.floor(t/60)+':'+('0'+t%%60).slice(-2)}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function build(k){
 i=k;var lab=k===0?'Mở đầu':'Chặng '+k+'/'+N;
 if(!bar){bar=document.createElement('aside');bar.setAttribute('aria-label','Thuyết minh tuyến tham quan');}
 bar.className='tour';
 bar.innerHTML='<div class="tour-in">'+
  '<button class="tour-play" type="button" aria-label="Phát thuyết minh"><span class="ic"></span></button>'+
  '<div class="tour-meta"><p class="tour-k">'+lab+'</p><p class="tour-t">'+esc(TITLES[k])+'</p><div class="tour-bar"><span></span></div></div>'+
  '<span class="tour-time">0:00</span>'+
  '<button class="tour-rate" type="button" aria-label="Tốc độ đọc">'+String(rates[ri]).replace('.',',')+'×</button>'+
  '<nav class="tour-nav" aria-label="Chuyển chặng">'+(k>0?'<a href="'+href(k-1)+'" class="tp" aria-label="Chặng trước: '+esc(TITLES[k-1])+'">‹</a>':'')+
  (k<N?'<a href="'+href(k+1)+'" class="tn">Chặng tiếp<span>: '+esc(TITLES[k+1])+'</span> ›</a>':'<a href="'+BASE+'#dat-lich" class="tn" data-end>Đặt lịch ›</a>')+'</nav></div>';
 if(!bar.parentNode)document.body.appendChild(bar);
 document.body.classList.add('has-tour');
 bar.querySelector('.tour-play').onclick=function(){A.paused?A.play().catch(function(){}):A.pause()};
 bar.querySelector('.tour-bar').onclick=function(e){var r=this.getBoundingClientRect();if(A.duration)A.currentTime=(e.clientX-r.left)/r.width*A.duration};
 var rb=bar.querySelector('.tour-rate');rb.onclick=function(){ri=(ri+1)%%rates.length;A.playbackRate=rates[ri];rb.textContent=String(rates[ri]).replace('.',',')+'×'};
 bar.querySelectorAll('.tour-nav a').forEach(function(l){if(!l.hasAttribute('data-end'))l.addEventListener('click',go)});
 var u=src(k);if(A.getAttribute('src')!==u)A.src=u;A.playbackRate=rates[ri];ui();time();
}
function ui(){if(!bar)return;bar.classList.toggle('on',!A.paused);bar.querySelector('.tour-play').setAttribute('aria-label',A.paused?'Phát thuyết minh':'Tạm dừng')}
function time(){if(!bar)return;bar.querySelector('.tour-bar span').style.width=(A.duration?A.currentTime/A.duration*100:0)+'%%';bar.querySelector('.tour-time').textContent=fmt(A.currentTime)+' / '+fmt(A.duration)}
A.onplay=A.onpause=A.onended=ui;A.ontimeupdate=A.onloadedmetadata=time;
A.onerror=function(){if(bar)bar.classList.add('noaudio');lab()};          // chưa có file giọng đọc: thanh chỉ còn nút chuyển chặng
A.onloadeddata=function(){if(bar)bar.classList.remove('noaudio');lab()};
// chưa có giọng đọc thì các nút ghi “Đọc thuyết minh”, có rồi thì “Nghe thuyết minh”
function lab(){var no=bar&&bar.classList.contains('noaudio');document.querySelectorAll('[data-tour-start]').forEach(function(l){var t=l.firstChild;if(t&&t.nodeType===3&&/^(Nghe|Đọc) thuyết minh/.test(t.nodeValue))t.nodeValue=t.nodeValue.replace(/^(Nghe|Đọc)/,no?'Đọc':'Nghe')})}
function runInline(d){d.querySelectorAll('script:not([src])').forEach(function(s){try{(new Function(s.textContent))()}catch(e){}})}
function load(u,push){
 return fetch(u).then(function(r){if(!r.ok)throw 0;return r.text()}).then(function(h){
  var d=new DOMParser().parseFromString(h,'text/html');
  document.title=d.title;document.body.className=d.body.className;
  [].slice.call(document.body.childNodes).forEach(function(n){if(n!==bar&&!(n.tagName==='SCRIPT'&&n.src))document.body.removeChild(n)});
  [].slice.call(d.body.childNodes).forEach(function(n){if(n.tagName==='SCRIPT')return;document.body.insertBefore(document.importNode(n,true),bar)});
  document.body.classList.add('has-tour');
  runInline(d);hook();
  if(push)history.pushState({tour:1},'',u);
  var hs=new URL(u,location.href).hash,t=hs&&document.querySelector(hs);if(t)t.scrollIntoView();else window.scrollTo(0,0);
 });
}
function go(e){
 var u=e.currentTarget.getAttribute('href'),k=idxOf(u);
 if(k<0||e.metaKey||e.ctrlKey||e.shiftKey)return;
 e.preventDefault();
 build(k);A.currentTime=0;A.play().catch(function(){});
 load(u,true).catch(function(){location.href=u});
}
function hook(){
 document.querySelectorAll('[data-tour-start]').forEach(function(l){if(l.__t)return;l.__t=1;l.addEventListener('click',go)});
 lab();
 var mn=document.getElementById('mn'),bg=document.getElementById('bg');
 if(mn&&bg&&!bg.__t){bg.__t=1;bg.onclick=function(){bg.setAttribute('aria-expanded',mn.classList.toggle('open'))};mn.querySelectorAll('a').forEach(function(a){a.addEventListener('click',function(){mn.classList.remove('open');bg.setAttribute('aria-expanded','false')})})}
}
window.addEventListener('popstate',function(){var k=idxOf(location.href);if(k<0){location.reload();return}A.pause();build(k);load(location.href,false).catch(function(){location.reload()})});
var k0=idxOf(location.href);hook();
if(k0<0)return;
history.replaceState({tour:1},'',location.href);
build(k0);
})();
"""


def main():
    os.makedirs(OUT, exist_ok=True)
    idx = os.path.join(OUT, 'index.html')
    h = open(idx, encoding='utf-8').read()
    # 1) tách CSS của trang mở đầu ra tour.css (chỉ làm một lần)
    css_path = os.path.join(OUT, 'tour.css')
    m = re.search(r'<style>\n(.*?)</style>\n', h, flags=re.S)
    if m:
        base_css = m.group(1)
        h = h.replace(m.group(0), f'<link rel="stylesheet" href="{BASE}tour.css?v={VER}">\n')
        open(os.path.join(TOOLS, 'tour_base.css'), 'w', encoding='utf-8').write(base_css)
    base_css = open(os.path.join(TOOLS, 'tour_base.css'), encoding='utf-8').read()
    open(css_path, 'w', encoding='utf-8').write(base_css + CSS_EXTRA)
    h = re.sub(r'tour\.css\?v=\w+', f'tour.css?v={VER}', h)
    # 2) nút bắt đầu nghe + khối lời chào + liên kết nghe ở từng điểm
    if 'data-tour-start' not in h:
        a = '<a class="btn pri" href="tel:0976016666">Gọi đặt lịch 0976 016 666</a>\n          <a class="btn sec" href="#tuyen">Xem 10 điểm dừng</a>'
        assert a in h
        h = h.replace(a, f'<a class="btn pri" href="{url(1)}" data-tour-start>Nghe thuyết minh từ chặng 1</a>\n          <a class="btn sec" href="tel:0976016666">Gọi đặt lịch 0976 016 666</a>')
        a = '<section class="ways" aria-labelledby="waysH">'
        assert a in h
        wel = WELCOME.split('\n')
        h = h.replace(a, f"""<section class="welcome" id="loi-chao" aria-labelledby="welH">
  <div class="wrap">
    <div class="welcome-box">
      <div><h2 id="welH">Lời chào</h2><a class="btn pri" href="{url(1)}" data-tour-start>Vào chặng 1</a></div>
      <div>{''.join('<p>' + e(p) + '</p>' for p in wel)}</div>
    </div>
  </div>
</section>

""" + a)
        for k in range(1, N + 1):
            a = f'<li class="stop" id="d{k}"'
            i = h.index(a); j = h.index('</div>', h.index('<div class="tx">', i))
            h = h[:j] + f'<a class="listen" href="{url(k)}" data-tour-start>Nghe thuyết minh chặng {k}</a>' + h[j:]
        h = h.replace('<li><a href="#tuyen">10 điểm dừng</a></li>', '<li><a href="#loi-chao">Lời chào</a></li>\n      <li><a href="#tuyen">10 chặng</a></li>')
        a = 'Sơ đồ cho biết thứ tự tham quan, không phải bản đồ mặt bằng. Bấm vào số để xem điểm đó.'
        assert a in h
        h = h.replace(a, 'Sơ đồ cho biết thứ tự tham quan, không phải bản đồ mặt bằng. Bấm vào số để xem chặng đó.')
        h = h.replace('</body>', SCRIPT + '</body>')
    h = re.sub(r'tour\.js\?v=\w+', f'tour.js?v={VER}', h)
    open(idx, 'w', encoding='utf-8').write(h)
    # 3) trang từng chặng + tour.js
    for k in range(1, N + 1):
        d = os.path.join(OUT, f'chang-{k}'); os.makedirs(d, exist_ok=True)
        open(os.path.join(d, 'index.html'), 'w', encoding='utf-8').write(stop_page(k))
    titles = ['Lời chào'] + [s['t'] for s in STOPS]
    open(os.path.join(OUT, 'tour.js'), 'w', encoding='utf-8').write(JS % dict(base=json.dumps(BASE), titles=json.dumps(titles, ensure_ascii=False), ver=VER))
    # 4) lời đọc từng chặng, để tạo giọng đọc
    os.makedirs(os.path.join(OUT, 'audio'), exist_ok=True)
    script = [dict(file='loi-chao.mp3', title='Lời chào', text=WELCOME)] + [dict(file=f'chang-{k}.mp3', title=s['t'], text=s['say']) for k, s in enumerate(STOPS, 1)]
    json.dump(script, open(os.path.join(TOOLS, 'tour_script.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('Đã dựng', N, 'chặng;', sum(len(x['text']) for x in script), 'ký tự lời đọc;', [len(x['text']) for x in script])


main()
