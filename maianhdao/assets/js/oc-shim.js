/* Thay cho framework.js của October CMS: bản đồ mai anh đào chạy tĩnh, dữ liệu lấy từ /api/mad/. */
(function ($) {
  var EN = document.documentElement.lang === 'en';
  var BOUNDS = { minlat: 11.8183, minlon: 108.2806, maxlat: 12.0716, maxlon: 108.6053 };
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
  var cache = null;
  window.MAD = { EN: EN, shrink: null, refresh: function () { cache = null; } };
  function points() { if (!cache) cache = $.getJSON('/api/mad/points').then(function (d) { return (d.points || []).map(derive); }); return cache; }
  function shrink(file) {
    return createImageBitmap(file).then(function (bm) {
      var k = Math.min(1, 1600 / Math.max(bm.width, bm.height)), c = document.createElement('canvas');
      c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k); c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.8);
    }).catch(function () { return null; });
  }
  window.MAD.shrink = shrink;
  function submit(form) {
    var d = $.Deferred(), body = {}, files = [], fail = { success: false, message: EN ? 'Could not send. Please try again.' : 'Không gửi được, vui lòng thử lại.' };
    $(form).serializeArray().forEach(function (x) { body[x.name] = x.value; });
    $(form).find('input[type=file]').each(function () { for (var i = 0; i < this.files.length; i++) files.push(this.files[i]); });
    Promise.all(files.slice(0, 6).map(shrink)).then(function (imgs) {
      body.images = imgs.filter(Boolean);
      return fetch('/api/mad/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    }).then(function (r) { return r.json(); }).then(function (j) { d.resolve(j); }, function () { d.resolve(fail); });
    return d.promise();
  }
  function handle(h, o) {
    var data = o.data || {};
    switch (h) {
      case 'AppHelper::onGetOsmBounds': return $.Deferred().resolve({ success: true, bounds: BOUNDS }).promise();
      case 'AppHelper::onFilter': return points().then(function (L) {
        var ids = (data.mainFilter && data.mainFilter.flower_status) || [], res = {};
        if (ids.length) L = L.filter(function (l) { return ids.indexOf(l.flower_status_id) !== -1; });
        L.forEach(function (l) { (res[l.map_bucket] = res[l.map_bucket] || { type: 'FeatureCollection', features: [] }).features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [l.coordinate_long, l.coordinate_lat] }, properties: { id: l.id, flower_status: l.flower_status } }); });
        return { success: true, results: res, locations: L };
      });
      case 'AppHelper::onGetFestivalPoints': return $.getJSON('/maianhdao/festival.json');
      case 'AppHelper::onSearchOsmPoi': return $.Deferred().resolve({ success: false, results: [] }).promise(); // trang tự chuyển sang Nominatim
      case 'AppHelper::onGetNearestAddress': return $.getJSON('https://nominatim.openstreetmap.org/reverse', { format: 'json', lat: data.lat, lon: data.lng, zoom: 18, 'accept-language': EN ? 'en' : 'vi' }).then(function (j) { return { success: !!(j && j.display_name), address: j && j.display_name }; }, function () { return $.Deferred().resolve({ success: false }).promise(); });
      case 'AppHelper::onShowSubmitForm': return $.get('/maianhdao/form-' + (EN ? 'en' : 'vi') + '.html', null, null, 'html').then(function (html) { return { 'submit-form': html }; });
      case 'AppHelper::onSubmitLocation': return submit(o.form);
      case 'onSwitchLocale': location.href = data.locale === 'en' ? '/en/festivalhoamaianhdao/' : '/festivalhoamaianhdao/'; return $.Deferred().promise();
    }
    return $.Deferred().reject({ status: 404 }).promise();
  }
  $.request = function (h, o) {
    o = o || {};
    var ctx = { handler: h, options: o };
    return handle(h, o).then(function (d) {
      $.each(o.update || {}, function (partial, sel) { if (d && d[partial] != null) { $(sel).html(d[partial]).trigger('ajaxUpdate', [ctx, d, 'success', null]); } });
      if (o.update && !$.isEmptyObject(o.update)) $(window).trigger('ajaxUpdateComplete', [ctx, d, 'success', null]);
      if (o.success) o.success.call(o.el || window, d, 'success', null);
      if (o.complete) o.complete.call(o.el || window, d, 'success', null);
      return d;
    }, function (x) {
      if (o.error) o.error.call(o.el || window, x, 'error', ''); else if (window.toastr) toastr.error(EN ? 'Something went wrong.' : 'Có lỗi xảy ra, vui lòng thử lại.');
      if (o.complete) o.complete.call(o.el || window, x, 'error', null);
    });
  };
  $.fn.request = function (h, o) { o = o || {}; if (this.is('form')) o.form = this[0]; o.el = this[0]; return $.request(h, o); };
  function obj(s) { try { return (new Function('return {' + (s || '') + '}'))(); } catch (e) { return {}; } }
  function fromEl(el) {
    var $e = $(el), code = $e.attr('data-request-success'), o = { el: el, data: obj($e.attr('data-request-data')), update: obj($e.attr('data-request-update')) };
    if (code) o.success = function (data) { (new Function('data', code)).call(el, data); };
    return o;
  }
  $(document).on('click', '[data-request]:not(form)', function (e) { e.preventDefault(); $.request($(this).attr('data-request'), fromEl(this)); });
  $(document).on('submit', 'form[data-request]', function (e) {
    if (e.isDefaultPrevented()) return; e.preventDefault();
    var f = this, $b = $(f).find('[type=submit]'); if ($(f).data('busy')) return; $(f).data('busy', 1); $b.prop('disabled', true);
    var o = fromEl(f); o.form = f; o.complete = function () { $(f).data('busy', 0); $b.prop('disabled', false); };
    $.request($(f).attr('data-request'), o);
  });
})(jQuery);
