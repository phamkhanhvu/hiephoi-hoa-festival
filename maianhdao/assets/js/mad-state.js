/* Tình trạng của một điểm hoa: dùng chung cho trang chủ và trang bản đồ (máy chủ có bản tương ứng trong maianhdao.js). */
(function () {
  var EN = document.documentElement.lang === 'en';
  var ST = {
    8: { name: EN ? 'Many flowers' : 'Hoa nhiều', slug: 'nhieu', color: '#e91e63' },
    9: { name: EN ? 'Some flowers' : 'Hoa vừa', slug: 'vua', color: '#f48fb1' },
    10: { name: EN ? 'Few flowers' : 'Hoa ít', slug: 'it', color: '#fce4ec' }
  };
  var FADED = { name: EN ? 'Faded' : 'Đã tàn', slug: 'da-tan', color: '#A1887F' };
  var NOTYET = { name: EN ? 'Not yet blooming' : 'Chưa nở', slug: 'chua-no', color: '#81c784' };
  var STALE = { name: EN ? 'Needs update' : 'Chờ cập nhật', slug: 'cho-cap-nhat', color: '#9E9E9E' }; // lâu chưa ai báo tình trạng
  var WAIT = { name: EN ? 'Awaiting the new season' : 'Chờ mùa hoa mới', slug: 'cho-mua-moi', color: '#a58cc0' }; // thông tin còn từ mùa trước
  function seasonStart() { var n = new Date(); return new Date(n.getMonth() >= 9 ? n.getFullYear() : n.getFullYear() - 1, 9, 1).getTime(); } // mùa hoa tính từ 1/10
  ST[11] = NOTYET; // quản trị đặt tay "Chưa nở" (đầu mùa)
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dmy(s) { if (!s) return null; var a = String(s).split('-'); return a[2] + '/' + a[1] + '/' + a[0]; }
  function day(s) { return s ? new Date(s + 'T00:00:00') : null; }
  function ago(d) {
    var s = Math.max(0, (Date.now() - d.getTime()) / 1000), u = [[31536000, 'năm', 'year'], [2592000, 'tháng', 'month'], [86400, 'ngày', 'day'], [3600, 'giờ', 'hour'], [60, 'phút', 'minute']];
    for (var i = 0; i < u.length; i++) { var n = Math.floor(s / u[i][0]); if (n >= 1) return EN ? n + ' ' + u[i][2] + (n > 1 ? 's' : '') + ' ago' : n + ' ' + u[i][1] + ' trước'; }
    return EN ? 'just now' : 'vừa xong';
  }
  function derive(p) {
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var st = ST[p.status_id] || ST[8], eff = st, bf = day(p.bloom_from), bt = day(p.bloom_to), text = null, days = null, bcolor = null, bname = null;
    var old = new Date(p.checked_at || p.created_at).getTime() < seasonStart() && p.status_id !== 11;
    if (old && !(bt && bt >= today) && !(bf && bf > today)) { eff = WAIT; }
    else if (bt && bt < today) { eff = FADED; text = bname = FADED.name; days = 0; bcolor = FADED.color; }
    else if (bf && bf > today) { eff = NOTYET; text = bname = NOTYET.name; bcolor = NOTYET.color; }
    else if (p.status_id !== 11 && !bt && Date.now() - new Date(p.checked_at || p.created_at).getTime() > 45 * 864e5) { eff = STALE; }
    else if (bt) { days = Math.round((bt - today) / 864e5); text = days === 0 ? (EN ? 'Last day' : 'Ngày cuối') : (EN ? days + ' days left' : 'Còn ' + days + ' ngày'); bname = st.name; bcolor = st.color; }
    var c = new Date(p.created_at), imgs = p.images || [];
    return {
      id: p.id, title: p.title, description: p.description, address: p.address, coordinate_lat: p.lat, coordinate_long: p.lng, tree_count: p.tree_count,
      flower_status_id: p.status_id, flower_status: { id: null, name: eff.name, slug: eff.slug, color: eff.color, icon: null }, status: 'approved',
      bloom_from: dmy(p.bloom_from), bloom_to: dmy(p.bloom_to), bloom_status_text: text, bloom_days: days, bloom_status_color: bcolor, bloom_status_name: bname,
      created_at: p.created_at, created_at_formatted: pad(c.getHours()) + ':' + pad(c.getMinutes()) + ' ' + pad(c.getDate()) + '/' + pad(c.getMonth() + 1) + '/' + c.getFullYear(),
      time_ago: ago(new Date(p.checked_at || p.created_at)), image: imgs[0] || null, images: imgs, map_bucket: eff.slug, checkins: p.checkins || 0, checked_at: p.checked_at || null
    };
  }
  var AREAS = EN ? ['Town centre', 'Trieu Viet Vuong – Tuyen Lam', 'Hung Vuong – Trai Mat', 'Cau Dat', 'Valley of Love – Thai Phien', 'Lac Duong – Da Nhim'] : ['Trung tâm Đà Lạt', 'Triệu Việt Vương – Tuyền Lâm', 'Hùng Vương – Trại Mát', 'Cầu Đất', 'Thung lũng Tình yêu – Thái Phiên', 'Lạc Dương – Đạ Nhim'];
  function area(l) { // chia khu vực theo toạ độ
    var y = +l.coordinate_lat, x = +l.coordinate_long;
    if (y >= 12) return 5; if (y >= 11.965) return 4; if (x >= 108.53) return 3; if (x >= 108.465) return 2; if (y < 11.9345 && x < 108.442) return 1; return 0;
  }
  // điểm đã lưu nằm trong trình duyệt của từng người
  function saved() { try { return JSON.parse(localStorage.getItem('mad.saved') || '[]'); } catch (e) { return []; } }
  function toggle(id) { var a = saved(), i = a.indexOf(id); if (i < 0) a.push(id); else a.splice(i, 1); try { localStorage.setItem('mad.saved', JSON.stringify(a)); } catch (e) {} return i < 0; }
  // ảnh nhỏ cho danh sách; ảnh do người dùng gửi thì dùng ảnh gốc
  function thumb(u) { var m = /^\/maianhdao\/img\/([\w-]+\.jpg)$/.exec(u || ''); return m ? '/maianhdao/img/t/' + m[1] : u; }
  function fold(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd'); }
  window.MADS = { derive: derive, AREAS: AREAS, area: area, saved: saved, toggle: toggle, thumb: thumb, fold: fold, isBloom: function (l) { return l.map_bucket === 'nhieu' || l.map_bucket === 'vua' || l.map_bucket === 'it'; } };
})();
