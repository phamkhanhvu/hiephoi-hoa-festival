# sensegroup.vn (web tĩnh trên Vibe Host)

Xuất từ WordPress ngày 19/12/2026. server.js (nhánh main) phục vụ nhánh này cho host sensegroup.vn.
- Sửa nội dung: sửa file HTML rồi push nhánh `sensegroup-site`.
- POS: `pos/index.html`; API do sense.js (nhánh main) xử lý, dữ liệu ở PostgreSQL.

## Topmenu dùng chung (từ 26/12/2026)

Mọi trang đều mang một thanh menu giống nhau. Nội dung menu nằm ở một chỗ: `_menu.json`.

Đổi mục, thêm nhánh hay đổi chữ trong menu:

```
sửa _menu.json
python3 _tools/menu.py && python3 _tools/build_home.py && python3 _tools/gen.py .
push nhánh sensegroup-site
```

- `_tools/menu.py` chép CSS, JS của menu ra `/sg-menu/`, ghi `_tools/menu.html` (trang chủ, blog, các trang nhánh và bộ dựng trên máy chủ `sgblog-gen.js` đọc file này), rồi gắn menu vào các trang HTML tĩnh: trang WordPress cũ, `/sense-acoustic-cafe/`, `/sensecafe/`, `/di-da-lat/`. Đoạn gắn nằm giữa `<!--sgm:start-->` và `<!--sgm:end-->`, chạy lại chỉ thay đoạn đó.
- Giao diện menu: `_tools/menu/menu.css`, `_tools/menu/menu.js` (đừng sửa bản trong `/sg-menu/`).
- Trang `/sense-acoustic-cafe/` còn mở ở `acoustic.sensegroup.vn` nên menu của trang này dùng địa chỉ đầy đủ `https://sensegroup.vn/...`.
- Trang mới dựng tay: dán nội dung `_tools/menu.html` ngay sau `<body>`. Nếu trang đặt `overflow-x:hidden` cho cả `html` lẫn `body` thì thanh menu không bám đầu màn hình khi cuộn; thêm `overflow-x:clip` sau đó.
- `/photo/` (Sense AI Photo) có thanh riêng với nút đổi ngôn ngữ, chưa gắn menu chung.
