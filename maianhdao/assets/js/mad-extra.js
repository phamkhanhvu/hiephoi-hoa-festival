/* Bản đồ mai anh đào: giao diện kiểu tạp chí (tiêu đề, danh sách, trang chi tiết điểm) và các chức năng thêm:
   check-in tại điểm, "đang nở gần tôi", lộ trình ngắm hoa, mở thẳng một điểm bằng ?diem=ID. */
(function ($) {
  /* Nhúng trong DalatEvent (?embed=1): ẩn nhận diện Dalat Map, giữ nguyên chức năng bản đồ */
  if (/[?&]embed=1\b/.test(location.search)) {
    document.documentElement.className += ' mad-embed';
    var st = document.createElement('style');
    st.textContent = '.mad-embed .art-brand{display:none!important}.mad-embed .art-mast-m,.mad-embed .art-head{justify-content:flex-start!important}';
    document.head.appendChild(st);
  }
  var EN = window.MAD && MAD.EN, T = function (vi, en) { return EN ? en : vi; };
  var BLOOM = { nhieu: 1, vua: 1, it: 1 }, ORDER = { nhieu: 0, vua: 1, it: 2 }, me = null, picked = [], nearOn = false;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var cache = function () { return typeof allRequestsCache !== 'undefined' && allRequestsCache ? allRequestsCache : []; };
  function km(a, b, c, d) { var r = function (x) { return x * Math.PI / 180; }, h = Math.pow(Math.sin(r(c - a) / 2), 2) + Math.cos(r(a)) * Math.cos(r(c)) * Math.pow(Math.sin(r(d - b) / 2), 2); return 12742 * Math.asin(Math.sqrt(h)); }
  function fmt(k) { return k < 1 ? Math.round(k * 1000) + ' m' : k.toFixed(1).replace('.', EN ? '.' : ',') + ' km'; }
  function locate() {
    return new Promise(function (ok, no) {
      if (!navigator.geolocation) return no();
      navigator.geolocation.getCurrentPosition(function (p) { me = { lat: p.coords.latitude, lng: p.coords.longitude }; ok(me); }, no, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
    });
  }
  var noGps = function () { toastr.error(T('Chưa lấy được vị trí. Bật định vị cho trình duyệt rồi thử lại.', 'Could not get your location. Allow location access and try again.')); };
  function reload() { MAD.refresh(); if (typeof onFilter === 'function') onFilter(); }
  var color = function (l) { return l.flower_status ? l.flower_status.color : '#999'; }, sname = function (l) { return l.flower_status ? l.flower_status.name : ''; };

  /* ---------- tiêu đề + công cụ, đặt trên đầu cột danh sách ---------- */
  var $mast = $('<header class="art-mast">').insertAfter('#listDrawer .list-drawer-header');
  var $head = $('<div class="art-head">').appendTo($mast);
  $('<a class="art-brand" href="/"><i aria-hidden="true">✿</i><span>dalat<b>map.</b></span></a>').attr('aria-label', T('Dalat Map - Trang chủ', 'Dalat Map - Home')).appendTo($head);
  $('<a class="art-lang">').attr('href', EN ? '/festivalhoamaianhdao/' : '/en/festivalhoamaianhdao/').text(EN ? 'Tiếng Việt' : 'English').appendTo($head);
  $('<h1 class="art-name">').html(T('Bản đồ <em>mai anh đào</em>', 'Cherry blossom <em>map</em>')).appendTo($head);
  $('<p class="art-sub">').text(T('Bản đồ hoa Đà Lạt, do chính người đi ngắm cập nhật.', 'Da Lat’s blossom map, kept up to date by the people who visit.')).appendTo($head);
  var $live = $('<p class="art-live" aria-live="polite">').appendTo($head);
  var $tools = $('<div class="art-tools">').appendTo($mast);
  var $search = $('.top-bar .search-wapper').first();
  if ($search.length) $('<div class="art-search">').append($search).appendTo($tools);
  var $acts = $('<div class="art-acts">').appendTo($tools);
  var $auto = $('#autoUpdateMapCheckbox').closest('.p-3');
  if ($auto.length) { $('<div class="art-auto">').append($auto.children()).appendTo($tools); $auto.remove(); $('label[for=autoUpdateMapCheckbox]').text(T('Chỉ liệt kê điểm nằm trong khung bản đồ', 'List only the spots inside the map view')); }
  var $key = $('#statisticsElement');
  if ($key.length) $('<div class="art-key">').append($key).appendTo('body');
  var $mm = $('<div class="art-mast-m">').prependTo('.mobile-top-bar');
  $('<a class="art-brand" href="/"><i aria-hidden="true">✿</i><span>dalat<b>map.</b></span></a>').attr('aria-label', T('Dalat Map - Trang chủ', 'Dalat Map - Home')).appendTo($mm);
  var $liveM = $('<span>').appendTo($mm);
  var $pills = $('<div class="art-pills">').appendTo('.mobile-top-bar');

  function buttons($to) {
    $('<button type="button" class="art-btn js-near">').text(T('Đang nở gần tôi', 'In bloom near me')).appendTo($to);
    $('<button type="button" class="art-btn js-route" hidden>').text(T('Lộ trình ngắm hoa', 'Plan a route')).appendTo($to);
    $('<button type="button" class="art-btn ghost js-off" hidden>').text(T('Xem tất cả', 'Show all')).appendTo($to);
  }
  buttons($acts); buttons($pills);
  // điện thoại: ô tìm kiếm và nút "Gần tôi" chung một hàng cho đỡ chiếm bản đồ
  $pills.find('.js-near').remove();
  var $row = $('<div class="art-row">').insertAfter($mm).append($('.mobile-top-bar .search-wapper').first());
  $('<button type="button" class="art-btn js-near">').text(T('Gần tôi', 'Near me')).attr('aria-label', T('Đang nở gần tôi', 'In bloom near me')).appendTo($row);
  $('<button type="button" class="art-btn ghost js-add">').text(T('Gửi điểm hoa mới', 'Submit a new spot')).appendTo($acts);
  $('.submit-btn-wrapper-mobile .mobile-nav-label').text(T('Gửi điểm hoa mới', 'Submit a spot'));
  // lọc theo tình trạng và điểm đã lưu: áp dụng cho cả danh sách lẫn ghim trên bản đồ
  var flt = '', S = window.MADS, FL = [['', T('Tất cả', 'All')], ['bloom', T('Đang nở', 'In bloom'), '#e91e63'], ['chua-no', T('Chưa nở', 'Not yet'), '#81c784'], ['cho-mua-moi', T('Chờ mùa mới', 'Awaiting season'), '#a58cc0'], ['cho-cap-nhat', T('Chờ cập nhật', 'Needs update'), '#9E9E9E'], ['da-tan', T('Đã tàn', 'Faded'), '#A1887F'], ['saved', '♡ ' + T('Đã lưu', 'Saved')]];
  var pass = function (l) { return !flt || (flt === 'saved' ? S.saved().indexOf(l.id) >= 0 : flt === 'bloom' ? S.isBloom(l) : l.map_bucket === flt); };
  var $chips = $('<div class="art-chips" role="group">').attr('aria-label', T('Lọc điểm hoa', 'Filter spots')).appendTo($tools);
  function chips() {
    var all = cache(); $chips.empty();
    FL.forEach(function (f) {
      var keep = flt; flt = f[0]; var n = all.filter(pass).length; flt = keep;
      if (!n && f[0] && f[0] !== 'bloom' && f[0] !== 'saved') return;
      $('<button type="button">').attr({ 'data-f': f[0], 'aria-pressed': flt === f[0] }).append(f[2] ? $('<i>').css('background', f[2]) : '').append(document.createTextNode(f[1] + ' ')).append($('<span>').text(n)).appendTo($chips);
    });
  }
  function pins() { if (typeof allMarkers === 'undefined' || !window.rootMap) return; cache().forEach(function (l) { var m = allMarkers[l.id]; if (!m) return; if (pass(l)) { if (!rootMap.hasLayer(m)) m.addTo(rootMap); } else rootMap.removeLayer(m); }); }
  var upd = window.updateMapMarkers; if (upd) window.updateMapMarkers = function () { upd.apply(this, arguments); pins(); };
  $chips.on('click', 'button', function () { flt = $(this).attr('data-f'); if (nearOn) { nearOn = false; picked = []; sync(); } pins(); window.renderLocationList(cache()); $('#listDrawer .list-drawer-content').scrollTop(0); });
  $(document).on('click', '.hrt', function (e) {
    e.stopPropagation(); var id = +$(this).attr('data-save'), on = S.toggle(id);
    $('.hrt[data-save="' + id + '"]').attr('aria-pressed', on).text(on ? '♥' : '♡');
    if (flt === 'saved') { pins(); window.renderLocationList(cache()); } else chips();
  });
  var heart = function (l) { var on = S.saved().indexOf(+l.id) >= 0; return '<button type="button" class="hrt" data-save="' + (+l.id) + '" aria-pressed="' + on + '" aria-label="' + esc(T('Lưu ', 'Save ') + (l.title || '')) + '">' + (on ? '♥' : '♡') + '</button>'; };
  document.addEventListener('error', function (e) { var t = e.target; if (t.dataset && t.dataset.full && t.getAttribute('src') !== t.dataset.full) t.src = t.dataset.full; }, true);
  $(document).on('click', '.js-add', function () { $('.submit-btn-wrapper button, .submit-btn-wrapper-mobile button').first().trigger('click'); });

  function sync() {
    $('.js-near, .js-add').prop('hidden', nearOn); $('.js-off').prop('hidden', !nearOn); $('.js-route').prop('hidden', !nearOn || picked.length < 2);
  }
  // chú thích: luôn có 4 mức hoa, thêm các tình trạng khác khi bản đồ đang có; điện thoại chỉ hiện mức đang có
  var KEYS = [['nhieu', T('Hoa nhiều', 'Many'), '#e91e63'], ['vua', T('Hoa vừa', 'Some'), '#f48fb1'], ['it', T('Hoa ít', 'Few'), '#fce4ec'], ['chua-no', T('Chưa nở', 'Not yet'), '#81c784'], ['cho-mua-moi', T('Chờ mùa hoa mới', 'Awaiting new season'), '#a58cc0'], ['cho-cap-nhat', T('Chờ cập nhật', 'Needs update'), '#9E9E9E'], ['da-tan', T('Đã tàn', 'Faded'), '#A1887F']];
  function legend(all) {
    var has = {}; all.forEach(function (l) { has[l.map_bucket] = (has[l.map_bucket] || 0) + 1; });
    var svg = $key.find('svg').first(); if (!svg.length) svg = $('#statisticsElementMobile svg').first();
    var g = svg.data('tpl') || svg[0].outerHTML.replace(/#(e91e63|f48fb1|fce4ec|81c784)/gi, 'currentColor');
    function draw($to, only) {
      if (!$to.length) return; $to.empty();
      KEYS.forEach(function (k, i) {
        if (only ? !has[k[0]] : i > 3 && !has[k[0]]) return;
        $('<div class="d-inline-flex align-items-center statistics-legend-item">').css('color', k[2]).append(g).append($('<span class="statistics-label">').text(k[1])).appendTo($to);
      });
      $to.find('svg').data('tpl', g);
    }
    draw($key, false); draw($('#statisticsElementMobile'), true);
  }
  function live() {
    var all = cache(), n = all.filter(function (l) { return BLOOM[l.map_bucket]; }).length;
    if (!all.length) return;
    legend(all);
    $live.empty().append(document.createTextNode(n ? T('Hôm nay có ' + n + ' điểm đang nở.', n + (n > 1 ? ' spots are' : ' spot is') + ' in bloom today.') : T('Chưa có điểm nào báo đang nở.', 'No spot is reported in bloom yet.')))
      .append($('<small>').text(n ? T('Trên tổng số ' + all.length + ' điểm hoa của bản đồ.', 'Out of ' + all.length + ' spots on the map.') : T('Bạn thấy hoa nở ở đâu đó? Check-in tại điểm hoặc gửi điểm hoa mới để mọi người cùng biết.', 'Seen blossom somewhere? Check in at a spot or submit a new one so others know.')));
    $liveM.text(n ? T(n + ' điểm đang nở', n + ' in bloom') : T('Chưa có điểm báo nở', 'None in bloom yet'));
  }

  /* ---------- danh sách điểm hoa ---------- */
  var GROUPS = [['bloom', T('Đang nở', 'In bloom')], ['chua-no', T('Chưa nở', 'Not yet blooming')], ['cho-mua-moi', T('Chờ mùa hoa mới', 'Awaiting the new season')], ['cho-cap-nhat', T('Chờ cập nhật', 'Needs an update')], ['da-tan', T('Đã tàn', 'Faded')]];
  var gkey = function (l) { return BLOOM[l.map_bucket] ? 'bloom' : l.map_bucket; };
  function status(l, note) { return '<p class="art-status" style="--c:' + esc(color(l)) + '"><i></i>' + esc(sname(l)) + (note ? '<em>' + esc(note) + '</em>' : '') + '</p>'; }
  function item(l) {
    var name = sname(l), lat = parseFloat(l.coordinate_lat), lng = parseFloat(l.coordinate_long), ad = l.address || '';
    var note = l._km != null ? T('cách bạn ', '') + fmt(l._km) + T('', ' away') : (l.bloom_status_text && l.bloom_status_text !== name ? l.bloom_status_text : (l.time_ago ? (l.map_bucket === 'cho-cap-nhat' || l.map_bucket === 'cho-mua-moi' ? T('lần cuối ', 'last ') : T('cập nhật ', 'updated ')) + l.time_ago : ''));
    return '<div class="art-row-i"><div class="art-item location-item" role="button" tabindex="0" data-location-id="' + (+l.id) + '"' + (isNaN(lat) || isNaN(lng) ? '' : ' data-location-lat="' + lat + '" data-location-lng="' + lng + '"') + '>' +
      (l.image ? '<img loading="lazy" alt="" src="' + esc(S.thumb(l.image)) + '" data-full="' + esc(l.image) + '">' : '<div class="art-nophoto"></div>') + '<div>' + status(l, note) +
      '<h3 class="art-item-title">' + esc(l.title || T('Điểm hoa mai anh đào', 'Cherry blossom spot')) + '</h3>' +
      (ad ? '<p class="art-line">' + esc(ad.length > 90 ? ad.substring(0, 90) + '…' : ad) + '</p>' : '') +
      (l.tree_count ? '<p class="art-line">' + (+l.tree_count) + T(' cây', +l.tree_count > 1 ? ' trees' : ' tree') + '</p>' : '') + '</div></div>' + heart(l) + '</div>';
  }
  var group = function (t, n) { return '<h2 class="art-group">' + esc(t) + '<span>' + n + T(' điểm', n > 1 ? ' spots' : ' spot') + '</span></h2>'; };
  window.renderLocationList = function (list) {
    var $b = $('#listDrawerBody'), html = '';
    live(); chips();
    list = (list || []).filter(pass);
    if (nearOn && me && !(list && list.length && list[0]._km != null)) { list = nearList(); sync(); } // đang xem "gần tôi": giữ danh sách này khi bản đồ tự làm mới
    if (!list.length && flt) { $b.html('<p class="art-empty">' + esc(flt === 'saved' ? T('Bạn chưa lưu điểm nào. Bấm ♡ ở một điểm hoa để lưu lại.', 'No saved spots yet. Tap ♡ on a spot to save it.') : T('Chưa có điểm nào ở tình trạng này.', 'No spots with this status.')) + '</p>'); return; }
    if (!list || !list.length) { $b.html('<p class="art-empty">' + esc(T('Chưa có điểm hoa nào ở vùng này. Kéo bản đồ sang chỗ khác, hoặc gửi điểm hoa bạn biết.', 'No spots in this area. Move the map, or submit a spot you know.')) + '</p>'); return; }
    if (list[0]._km != null) html = group(T('Gần bạn nhất', 'Nearest to you'), list.length) + list.map(item).join('');
    else {
      var rest = list.slice();
      GROUPS.forEach(function (g) {
        var a = rest.filter(function (l) { return gkey(l) === g[0]; }); rest = rest.filter(function (l) { return gkey(l) !== g[0]; });
        if (g[0] === 'bloom') a.sort(function (x, y) { return ORDER[x.map_bucket] - ORDER[y.map_bucket]; });
        if (a.length) html += group(g[1], a.length) + a.map(item).join('');
      });
      if (rest.length) html += group(T('Khác', 'Other'), rest.length) + rest.map(item).join('');
    }
    $b.html(html);
    if (typeof attachLocationItemHandlers === 'function') attachLocationItemHandlers();
  };
  $('#listDrawerBody').on('keydown', '.location-item', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $(this).trigger('click'); } });

  /* ---------- trang chi tiết một điểm hoa ---------- */
  var OPTS = [[8, T('Hoa nhiều', 'Many flowers'), '#e91e63'], [9, T('Hoa vừa', 'Some flowers'), '#f48fb1'], [10, T('Hoa ít', 'Few flowers'), '#fce4ec'], [11, T('Chưa nở', 'Not yet'), '#81c784'], [12, T('Đã tàn', 'Faded'), '#A1887F']];
  window.showLocationDetailModal = function (loc) {
    var imgs = loc.images || [], facts = [], title = loc.title || T('Điểm hoa mai anh đào', 'Cherry blossom spot');
    if (loc.bloom_from || loc.bloom_to) facts.push([T('Mùa nở', 'Bloom'), (loc.bloom_from || '…') + ' – ' + (loc.bloom_to || '…')]);
    if (loc.tree_count) facts.push([T('Số cây', 'Trees'), +loc.tree_count + T(' cây', '')]);
    if (loc.address) facts.push([T('Địa chỉ', 'Address'), loc.address]);
    if (loc.time_ago) facts.push([T('Cập nhật', 'Updated'), loc.time_ago]);
    if (loc.checkins) facts.push(['Check-in', loc.checkins + T(' lượt', loc.checkins > 1 ? ' check-ins' : ' check-in')]);
    var html = '<div class="modal fade art-modal" tabindex="-1" aria-labelledby="artTitle"><div class="modal-dialog modal-lg"><div class="modal-content">' +
      '<button type="button" class="btn-close art-close" data-bs-dismiss="modal" aria-label="' + T('Đóng', 'Close') + '"></button>' +
      (imgs.length ? '<figure class="art-hero"><img alt="' + esc(title) + '" src="' + esc(imgs[0]) + '" data-i="0"></figure>' : '') +
      '<div class="art-body">' + status(loc, loc.bloom_status_text && loc.bloom_status_text !== sname(loc) ? loc.bloom_status_text : '') +
      '<h2 class="art-title" id="artTitle">' + esc(title) + '</h2>' +
      (loc.description ? '<p class="art-lead" style="overflow-wrap:anywhere">' + esc(loc.description) + '</p>' : '') +
      (facts.length ? '<dl class="art-facts">' + facts.map(function (f) { return '<dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd>'; }).join('') + '</dl>' : '') +
      '<div class="art-ci"></div>' +
      (imgs.length > 1 ? '<div class="art-gallery">' + imgs.slice(1).map(function (s, i) { return '<img loading="lazy" alt="" src="' + esc(s) + '" data-i="' + (i + 1) + '">'; }).join('') + '</div>' : '') +
      '<div class="art-foot">' + (loc.coordinate_lat && loc.coordinate_long ? '<a class="art-btn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(loc.coordinate_lat + ',' + loc.coordinate_long) + '">' + T('Chỉ đường', 'Get directions') + '</a>' : '') +
      '<a class="art-link" href="/diem-hoa/' + (+loc.id) + '/">' + T('Mở trang riêng của điểm này', 'Open this spot’s own page') + '</a>' + heart(loc) + '</div>' +
      '</div></div></div></div>';
    var $m = $(html).appendTo('body');
    $m.on('click', 'img[data-i]', function () { if (typeof openImageCarouselModal === 'function') openImageCarouselModal(imgs, +$(this).data('i')); });
    $m.on('hidden.bs.modal', function () { $m.remove(); });

    var $ci = $m.find('.art-ci');
    $('<h3>').text(T('Bạn đang đứng ở đây?', 'Are you here right now?')).appendTo($ci);
    $('<p>').text(T('Báo tình trạng hoa hôm nay để người đến sau biết trước khi đi. Bạn cần ở trong khoảng 500 m quanh điểm.', 'Report today’s bloom so the next visitor knows before setting out. You need to be within about 500 m.')).appendTo($ci);
    var $open = $('<button type="button" class="art-btn">').text(T('Check-in tại đây', 'Check in here')).appendTo($ci);
    var $form = $('<div hidden>').appendTo($ci), $opts = $('<div class="art-opts" role="radiogroup">').attr('aria-label', T('Tình trạng hoa hôm nay', 'Bloom status today')).appendTo($form);
    OPTS.forEach(function (s) { $('<label>').css('--c', s[2]).append($('<input type="radio" name="mad_st">').val(s[0])).append('<i></i>').append($('<span>').text(s[1])).appendTo($opts); });
    var fid = 'madf' + loc.id;
    $('<label class="d-block small mb-1">').attr('for', fid).text(T('Ảnh, không bắt buộc. Ảnh hiện lên sau khi được duyệt.', 'Photo, optional. It appears after review.')).appendTo($form);
    var $file = $('<input type="file" accept="image/*">').attr('id', fid).appendTo($form);
    var $send = $('<button type="button" class="art-btn d-block">').text(T('Gửi check-in', 'Send check-in')).appendTo($form);
    $open.on('click', function () { $form.prop('hidden', false); $open.remove(); $opts.find('input').first().trigger('focus'); });
    $send.on('click', function () {
      var s = $opts.find('input:checked').val();
      if (!s) return toastr.error(T('Chọn tình trạng hoa hôm nay trước khi gửi.', 'Choose today’s bloom status before sending.'));
      $send.prop('disabled', true);
      locate().then(function (p) {
        var f = $file[0].files[0];
        return (f && MAD.shrink ? MAD.shrink(f) : Promise.resolve(null)).then(function (img) {
          return fetch('/api/mad/checkin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: loc.id, status: +s, lat: p.lat, lng: p.lng, image: img }) }).then(function (r) { return r.json(); });
        });
      }).then(function (j) {
        $send.prop('disabled', false);
        if (!j || !j.success) return toastr.error((j && j.message) || T('Chưa gửi được check-in. Thử lại sau ít phút.', 'The check-in was not sent. Try again in a few minutes.'));
        toastr.success(T('Đã gửi check-in. Tình trạng hoa của điểm này đã được cập nhật.', 'Check-in sent. This spot’s bloom status is updated.'));
        var inst = window.bootstrap && bootstrap.Modal.getInstance($m[0]); if (inst) inst.hide(); else $m.modal('hide');
        reload();
      }, function (e) { $send.prop('disabled', false); if (e === undefined || (e && e.code)) noGps(); else toastr.error(T('Chưa gửi được check-in. Thử lại sau ít phút.', 'The check-in was not sent. Try again in a few minutes.')); });
    });
    if (window.bootstrap) new bootstrap.Modal($m[0]).show(); else $m.modal('show');
  };

  /* ---------- đang nở gần tôi + lộ trình ---------- */
  function nearList() { // điểm đang nở gần nhất; chưa có điểm nào nở thì lấy mọi điểm gần nhất
    var all = cache().map(function (l) { return $.extend({}, l, { _km: km(me.lat, me.lng, l.coordinate_lat, l.coordinate_long) }); }).sort(function (a, b) { return a._km - b._km; });
    var bloom = all.filter(function (l) { return BLOOM[l.map_bucket]; });
    picked = bloom.slice(0, 5);
    return (bloom.length ? bloom : all).slice(0, 30);
  }
  $(document).on('click', '.js-near', function () {
    locate().then(function (p) {
      nearOn = true;
      var list = nearList();
      if (!picked.length) toastr.info(T('Chưa có điểm nào báo đang nở. Danh sách là các điểm gần bạn nhất.', 'No spot is reported in bloom yet. The list shows the spots nearest to you.'));
      $('#autoUpdateMapCheckbox').prop('checked', false);
      if (!$('#listDrawer').hasClass('active')) { if ($(window).width() >= 768) $('#listDrawer').addClass('active'); else $('#listDrawerToggleMobile').trigger('click'); }
      if (window.rootMap) rootMap.setView([p.lat, p.lng], 14);
      window.renderLocationList(list);
      $('#listDrawer .list-drawer-content, #listDrawerBody').scrollTop(0);
      sync();
    }, noGps);
  });
  $(document).on('click', '.js-route', function () { // đi lần lượt từ điểm gần nhất, tối đa 5 điểm đang nở
    if (!me || !picked.length) return;
    var rest = picked.slice(), cur = me, order = [];
    while (rest.length) { rest.sort(function (a, b) { return km(cur.lat, cur.lng, a.coordinate_lat, a.coordinate_long) - km(cur.lat, cur.lng, b.coordinate_lat, b.coordinate_long); }); var n = rest.shift(); order.push(n); cur = { lat: n.coordinate_lat, lng: n.coordinate_long }; }
    var ll = function (l) { return l.coordinate_lat + ',' + l.coordinate_long; }, last = order.pop();
    window.open('https://www.google.com/maps/dir/?api=1&origin=' + me.lat + ',' + me.lng + '&destination=' + ll(last) + (order.length ? '&waypoints=' + order.map(ll).join('%7C') : '') + '&travelmode=driving', '_blank', 'noopener');
  });
  $(document).on('click', '.js-off', function () { nearOn = false; picked = []; sync(); if (typeof onFilter === 'function') onFilter(); });

  /* ---------- khung trang ---------- */
  var drawer = document.getElementById('listDrawer'); // trên máy tính cột danh sách luôn mở
  function frame() { if (drawer && window.matchMedia('(min-width:768px)').matches) drawer.classList.add('active'); }
  frame(); $(window).on('resize', frame);
  sync();

  if (new URLSearchParams(location.search).get('gui')) setTimeout(function () { $('.js-add').first().trigger('click'); }, 600); // từ nút "Gửi điểm hoa" ở trang chủ

  /* ---------- mở thẳng một điểm: /festivalhoamaianhdao/?diem=95 ---------- */
  var want = parseInt(new URLSearchParams(location.search).get('diem'), 10), tries = 0;
  var timer = setInterval(function () {
    var list = cache();
    if (!list.length && ++tries < 60) return;
    clearInterval(timer); live();
    var l = want && list.filter(function (x) { return x.id === want; })[0];
    if (!l) return;
    if (window.rootMap) rootMap.setView([l.coordinate_lat, l.coordinate_long], 17);
    window.showLocationDetailModal(l);
  }, 250);
})(jQuery);
