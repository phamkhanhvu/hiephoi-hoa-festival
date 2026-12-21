/* Chức năng thêm cho bản đồ mai anh đào: check-in tại điểm, "đang nở gần tôi", lộ trình, mở thẳng một điểm bằng ?diem=ID. */
(function ($) {
  var EN = window.MAD && MAD.EN, T = function (vi, en) { return EN ? en : vi; };
  var BLOOM = { nhieu: 1, vua: 1, it: 1 }, me = null;
  $('<style>').text(
    '.mad-box{margin-top:14px;padding:12px;border-radius:12px;background:#fff5f9;border:1px solid #f8bbd0}.mad-meta{font-size:13px;color:#777;margin-bottom:8px}' +
    '.mad-btn{background:#e91e63;color:#fff;border:0;border-radius:999px;padding:8px 16px;font-weight:600}.mad-btn:disabled{opacity:.6}' +
    '.mad-opts{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.mad-opts label{border:1px solid #f48fb1;border-radius:999px;padding:5px 12px;cursor:pointer;background:#fff;font-size:14px}.mad-opts input{display:none}.mad-opts input:checked+span{font-weight:700;color:#c2185b}.mad-opts label:has(input:checked){background:#fce4ec;border-color:#e91e63}' +
    '.mad-pills{position:fixed;left:50%;transform:translateX(-50%);bottom:18px;z-index:1000;display:flex;gap:8px;flex-wrap:wrap;justify-content:center;width:max-content;max-width:94vw}' +
    '.mad-pill{background:#fff;border:1px solid #f48fb1;color:#c2185b;border-radius:999px;padding:8px 14px;font-weight:600;font-size:14px;box-shadow:0 4px 14px rgba(0,0,0,.15)}.mad-pill.on{background:#e91e63;color:#fff;border-color:#e91e63}' +
    '@media(max-width:767px){.mad-pills{bottom:84px}}'
  ).appendTo('head');
  function km(a, b, c, d) { var r = function (x) { return x * Math.PI / 180; }, h = Math.pow(Math.sin(r(c - a) / 2), 2) + Math.cos(r(a)) * Math.cos(r(c)) * Math.pow(Math.sin(r(d - b) / 2), 2); return 12742 * Math.asin(Math.sqrt(h)); }
  function fmt(k) { return k < 1 ? Math.round(k * 1000) + ' m' : k.toFixed(1).replace('.', EN ? '.' : ',') + ' km'; }
  function locate() {
    return new Promise(function (ok, no) {
      if (!navigator.geolocation) return no();
      navigator.geolocation.getCurrentPosition(function (p) { me = { lat: p.coords.latitude, lng: p.coords.longitude }; ok(me); }, no, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
    });
  }
  var noGps = function () { toastr.error(T('Chưa lấy được vị trí. Bạn bật định vị cho trình duyệt rồi thử lại nhé.', 'Could not get your location. Please allow location access and try again.')); };
  function reload() { MAD.refresh(); if (typeof onFilter === 'function') onFilter(); }

  // ----- check-in trong hộp chi tiết điểm -----
  var orig = window.showLocationDetailModal;
  if (typeof orig === 'function') window.showLocationDetailModal = function (loc) {
    orig.apply(this, arguments);
    var $m = $('body > .modal').last(), st = [[8, T('Hoa nhiều', 'Many flowers')], [9, T('Hoa vừa', 'Some flowers')], [10, T('Hoa ít', 'Few flowers')], [11, T('Chưa nở', 'Not yet')], [12, T('Đã tàn', 'Faded')]];
    var $box = $('<div class="mad-box">'), $meta = $('<div class="mad-meta">').appendTo($box);
    $meta.text((loc.checkins ? loc.checkins + T(' lượt check-in · ', ' check-ins · ') : '') + T('cập nhật ', 'updated ') + (loc.time_ago || ''));
    var $open = $('<button type="button" class="mad-btn">').text(T('📍 Tôi đang ở đây: cập nhật tình trạng hoa', '📍 I am here: update bloom status')).appendTo($box);
    $('<a class="ms-2 small">').attr('href', '/diem-hoa/' + loc.id + '/').text(T('Trang riêng của điểm này', 'Page for this spot')).appendTo($box);
    var $form = $('<div hidden>').appendTo($box), $opts = $('<div class="mad-opts">').appendTo($form);
    st.forEach(function (s) { $('<label>').append($('<input type="radio" name="mad_st">').val(s[0])).append($('<span>').text(s[1])).appendTo($opts); });
    var $file = $('<input type="file" accept="image/*" class="form-control form-control-sm mb-2">').appendTo($form);
    $('<div class="small text-muted mb-2">').text(T('Ảnh không bắt buộc, sẽ hiện sau khi được duyệt. Bạn cần đứng gần điểm hoa (khoảng 500 m).', 'Photo is optional and appears after review. You need to be within about 500 m of the spot.')).appendTo($form);
    var $send = $('<button type="button" class="mad-btn">').text(T('Gửi check-in', 'Send check-in')).appendTo($form);
    $open.on('click', function () { $form.prop('hidden', false); $open.hide(); });
    $send.on('click', function () {
      var s = $opts.find('input:checked').val();
      if (!s) return toastr.error(T('Bạn chọn tình trạng hoa hôm nay nhé.', 'Please choose the bloom status.'));
      $send.prop('disabled', true);
      locate().then(function (p) {
        var f = $file[0].files[0];
        return (f && MAD.shrink ? MAD.shrink(f) : Promise.resolve(null)).then(function (img) {
          return fetch('/api/mad/checkin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: loc.id, status: +s, lat: p.lat, lng: p.lng, image: img }) }).then(function (r) { return r.json(); });
        });
      }).then(function (j) {
        $send.prop('disabled', false);
        if (!j || !j.success) return toastr.error((j && j.message) || T('Không gửi được, vui lòng thử lại.', 'Could not send. Please try again.'));
        toastr.success(T('Cảm ơn bạn! Tình trạng hoa đã được cập nhật.', 'Thank you! The bloom status has been updated.'));
        var inst = window.bootstrap && bootstrap.Modal.getInstance($m[0]); if (inst) inst.hide(); else $m.modal('hide');
        reload();
      }, function (e) { $send.prop('disabled', false); if (e === undefined || (e && e.code)) noGps(); else toastr.error(T('Không gửi được, vui lòng thử lại.', 'Could not send. Please try again.')); });
    });
    var $hr = $m.find('.modal-body hr').first(); if ($hr.length) $hr.before($box); else $m.find('.modal-body').append($box);
  };

  // ----- đang nở gần tôi + lộ trình -----
  var $pills = $('<div class="mad-pills">').appendTo('body');
  var $near = $('<button type="button" class="mad-pill">').text(T('🌸 Đang nở gần tôi', '🌸 Blooming near me')).appendTo($pills);
  var $route = $('<button type="button" class="mad-pill" hidden>').text(T('🧭 Lộ trình ngắm hoa', '🧭 Flower route')).appendTo($pills);
  var $off = $('<button type="button" class="mad-pill" hidden>').text('✕').attr('aria-label', T('Tắt', 'Close')).appendTo($pills);
  var picked = [];
  $near.on('click', function () {
    locate().then(function (p) {
      var all = (typeof allRequestsCache !== 'undefined' ? allRequestsCache : []).map(function (l) { return $.extend({}, l, { _km: km(p.lat, p.lng, l.coordinate_lat, l.coordinate_long) }); });
      var bloom = all.filter(function (l) { return BLOOM[l.map_bucket]; }), list = (bloom.length ? bloom : all).sort(function (a, b) { return a._km - b._km; });
      if (!bloom.length) toastr.info(T('Hiện chưa có điểm nào được báo đang nở. Dưới đây là các điểm gần bạn nhất.', 'No spot is reported blooming right now. Showing the spots nearest to you.'));
      picked = bloom.slice(0, 5);
      list = list.slice(0, 30).map(function (l) { return $.extend({}, l, { bloom_status_text: fmt(l._km) + ' · ' + (l.bloom_status_text || l.flower_status.name) }); });
      $('#autoUpdateMapCheckbox').prop('checked', false);
      if (typeof renderLocationList === 'function') renderLocationList(list);
      if (!$('#listDrawer').hasClass('active')) { if ($(window).width() >= 768) $('#listDrawer').addClass('active'); else $('#listDrawerToggleMobile').trigger('click'); }
      if (window.rootMap) rootMap.setView([p.lat, p.lng], 14);
      $near.addClass('on'); $off.prop('hidden', false); $route.prop('hidden', picked.length < 2);
    }, noGps);
  });
  $route.on('click', function () { // đi lần lượt từ điểm gần nhất, tối đa 5 điểm đang nở
    if (!me || !picked.length) return;
    var rest = picked.slice(), cur = me, order = [];
    while (rest.length) { rest.sort(function (a, b) { return km(cur.lat, cur.lng, a.coordinate_lat, a.coordinate_long) - km(cur.lat, cur.lng, b.coordinate_lat, b.coordinate_long); }); var n = rest.shift(); order.push(n); cur = { lat: n.coordinate_lat, lng: n.coordinate_long }; }
    var ll = function (l) { return l.coordinate_lat + ',' + l.coordinate_long; }, last = order.pop();
    window.open('https://www.google.com/maps/dir/?api=1&origin=' + me.lat + ',' + me.lng + '&destination=' + ll(last) + (order.length ? '&waypoints=' + order.map(ll).join('%7C') : '') + '&travelmode=driving', '_blank', 'noopener');
  });
  $off.on('click', function () { $near.removeClass('on'); $off.prop('hidden', true); $route.prop('hidden', true); picked = []; if (typeof onFilter === 'function') onFilter(); });

  // ----- mở thẳng một điểm: /festivalhoamaianhdao/?diem=95 -----
  var want = parseInt(new URLSearchParams(location.search).get('diem'), 10), tries = 0;
  if (want) var timer = setInterval(function () {
    var list = typeof allRequestsCache !== 'undefined' ? allRequestsCache : [];
    if (!list.length && ++tries < 60) return;
    clearInterval(timer);
    var l = list.filter(function (x) { return x.id === want; })[0];
    if (!l) return;
    if (window.rootMap) rootMap.setView([l.coordinate_lat, l.coordinate_long], 17);
    window.showLocationDetailModal(l);
  }, 250);
})(jQuery);
