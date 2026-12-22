/* Trang chủ Dalat Map: bản đồ và danh sách điểm hoa thật từ /api/mad/points. */
(function () {
  var $ = function (i) { return document.getElementById(i); }, M = window.MADS, all = [], flt = '', route = null, marks = {}, line = null, map, group;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  if (!M || !$('hmMap')) return;
  var params = new URLSearchParams(location.search);
  if (params.get('luu')) flt = 'saved';
  if (window.L) {
    map = L.map('hmMap', { scrollWheelZoom: false, zoomControl: false }).setView([11.94, 108.46], 12);
    L.control.zoom({ position: 'topright' }).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
    group = L.markerClusterGroup({ maxClusterRadius: 38, showCoverageOnHover: false, iconCreateFunction: function (c) {
      var k = c.getAllChildMarkers(), b = k.filter(function (m) { return m.options.bloom; })[0];
      return L.divIcon({ className: '', html: '<div class="mclu" style="--c:' + (b || k[0]).options.color + '">' + c.getChildCount() + '</div>', iconSize: [36, 36] });
    } }).addTo(map);
  }
  var pin = function (l, n) { return L.divIcon({ className: '', html: '<div class="mpin" style="--c:' + esc(l.flower_status.color) + '"><b>' + (n || '✿') + '</b></div>', iconSize: [32, 40], iconAnchor: [16, 38] }); };
  var CH = [['', 'Tất cả điểm hoa', null, function () { return true; }], ['bloom', 'Đang nở', '#e91e63', M.isBloom], ['chua-no', 'Chưa nở', '#81c784'], ['cho-mua-moi', 'Chờ mùa hoa mới', '#a58cc0'], ['cho-cap-nhat', 'Chờ cập nhật', '#9E9E9E'], ['da-tan', 'Đã tàn', '#A1887F'], ['saved', '♡ Đã lưu', null, function (l) { return M.saved().indexOf(l.id) >= 0; }]];
  var test = function (c) { return c[3] || function (l) { return l.map_bucket === c[0]; }; };
  function chips() {
    $('hmChips').innerHTML = CH.map(function (c) {
      var n = all.filter(test(c)).length;
      if (!n && c[0] && c[0] !== 'bloom' && c[0] !== 'saved') return '';
      return '<button type="button" data-f="' + c[0] + '" aria-pressed="' + (flt === c[0]) + '">' + (c[2] ? '<i style="background:' + c[2] + '"></i>' : '') + c[1] + ' <span>' + n + '</span></button>';
    }).join('');
  }
  function current() {
    if (route) return route.map(function (id) { return all.filter(function (l) { return l.id === id; })[0]; }).filter(Boolean);
    var c = CH.filter(function (x) { return x[0] === flt; })[0], a = $('hmArea').value, ws = M.fold($('hmQ').value).split(/\s+/).filter(Boolean);
    return all.filter(test(c)).filter(function (l) {
      if (a !== '' && M.area(l) !== +a) return false;
      var h = M.fold(l.title + ' ' + l.address + ' ' + M.AREAS[M.area(l)]); return ws.every(function (w) { return h.indexOf(w) >= 0; });
    }).sort(function (x, y) { return (M.isBloom(y) - M.isBloom(x)) || (y.tree_count || 0) - (x.tree_count || 0); });
  }
  var name = function (l) { return l.title || l.address || 'Điểm hoa mai anh đào'; };
  var img = function (l, cls) { return l.image ? '<img class="' + cls + '" loading="lazy" alt="" src="' + esc(M.thumb(l.image)) + '" data-full="' + esc(l.image) + '">' : '<span class="' + cls + '"></span>'; };
  var heart = function (l) { var on = M.saved().indexOf(l.id) >= 0; return '<button type="button" class="hrt" data-save="' + l.id + '" aria-pressed="' + on + '" aria-label="' + (on ? 'Bỏ lưu ' : 'Lưu ') + esc(name(l)) + '">' + (on ? '♥' : '♡') + '</button>'; };
  function draw(fit) {
    var L_ = current(); chips();
    $('hmCount').textContent = L_.length + (route ? ' điểm dừng' : ' điểm hoa');
    $('hmList').innerHTML = L_.map(function (l, i) {
      return '<div class="hm-it"><button type="button" class="hm-open" data-open="' + l.id + '">' + img(l, 'hm-th') + '<span><strong>' + (route ? (i + 1) + '. ' : '') + esc(name(l)) + '</strong><small>' + esc(M.AREAS[M.area(l)]) + '</small><em style="--c:' + esc(l.flower_status.color) + '">' + esc(l.flower_status.name) + '</em></span></button>' + heart(l) + '</div>';
    }).join('') || '<p class="hm-empty">' + (flt === 'saved' ? 'Bạn chưa lưu điểm nào. Bấm ♡ ở một điểm hoa để lưu lại.' : flt === 'bloom' ? 'Chưa có điểm nào báo đang nở. Bạn thấy hoa nở thì check-in trên bản đồ giúp nhé.' : 'Không có điểm hoa nào khớp. Thử từ khoá khác hoặc chọn mọi khu vực.') + '</p>';
    $('hmList').scrollTop = 0;
    if (!map) return;
    group.clearLayers(); if (line) { map.removeLayer(line); line = null; }
    marks = {};
    var ms = L_.map(function (l, i) { var m = L.marker([l.coordinate_lat, l.coordinate_long], { icon: pin(l, route ? i + 1 : 0), title: name(l), alt: name(l), color: l.flower_status.color, bloom: M.isBloom(l) }); m.on('click', function () { open(l.id); }); return marks[l.id] = m; });
    if (route) { line = L.layerGroup(ms.concat(L.polyline(L_.map(function (l) { return [l.coordinate_lat, l.coordinate_long]; }), { color: '#b83a6b', weight: 3, dashArray: '2 8' }))).addTo(map); } else group.addLayers(ms);
    if (fit !== false && L_.length) { // lần đầu chỉ ôm vùng Đà Lạt, không kéo xa tới Đạ Nhim
      var near = fit === 'start' ? L_.filter(function (l) { return M.area(l) !== 5; }) : L_;
      map.fitBounds((near.length ? near : L_).map(function (l) { return [l.coordinate_lat, l.coordinate_long]; }), { padding: [44, 44], maxZoom: 15 });
    }
    var r = $('hmRoute'); r.hidden = !route;
    if (route && L_.length > 1) {
      var ll = function (l) { return l.coordinate_lat + ',' + l.coordinate_long; };
      r.innerHTML = '<a class="btn-main" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&origin=' + ll(L_[0]) + '&destination=' + ll(L_[L_.length - 1]) + '&waypoints=' + L_.slice(1, -1).map(ll).join('%7C') + '&travelmode=driving">Chỉ đường bằng Google Maps</a>';
    }
  }
  function open(id) {
    var l = all.filter(function (x) { return x.id === id; })[0], d = $('hmDialog'); if (!l) return;
    var ex = [l.address, l.tree_count ? 'Khoảng ' + l.tree_count + ' cây' : '', l.time_ago ? 'Cập nhật ' + l.time_ago : ''].filter(Boolean);
    d.innerHTML = '<button type="button" class="hd-x" data-close aria-label="Đóng">×</button>' + (l.image ? '<img class="hd-img" alt="' + esc(name(l)) + '" src="' + esc(l.image) + '">' : '') + '<div class="hd-in"><p class="hd-st" style="--c:' + esc(l.flower_status.color) + '">' + esc(l.flower_status.name) + '</p><h2>' + esc(name(l)) + '</h2><p>' + ex.map(esc).join(' · ') + '</p>' + (l.description ? '<p>' + esc(l.description) + '</p>' : '') +
      '<div class="hd-act"><a class="btn-main" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=' + l.coordinate_lat + ',' + l.coordinate_long + '">Chỉ đường</a><a class="btn-line" href="/festivalhoamaianhdao/?diem=' + l.id + '">Check-in trên bản đồ</a>' + heart(l) + '</div></div>';
    d.showModal();
  }
  var go = function () { $('ban-do').scrollIntoView({ behavior: 'smooth' }); };
  function find(q) { route = null; flt = ''; $('hmArea').value = ''; $('hmQ').value = q; draw(); go(); }
  $('hhSearch').addEventListener('submit', function (e) { e.preventDefault(); find(this.q.value); });
  $('hmQ').addEventListener('input', function () { route = null; draw(); });
  $('hmArea').addEventListener('change', function () { route = null; draw(); });
  $('hmAll').addEventListener('click', function () { route = null; flt = ''; $('hmQ').value = ''; $('hmArea').value = ''; draw('start'); });
  $('hmDialog').addEventListener('click', function (e) { if (e.target === this) this.close(); });
  document.addEventListener('error', function (e) { var t = e.target; if (t.dataset && t.dataset.full && t.getAttribute('src') !== t.dataset.full) t.src = t.dataset.full; }, true);
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-q],[data-f],[data-open],[data-save],[data-route],[data-close]'); if (!t) return;
    var s = t.dataset;
    if ('q' in s) find(s.q);
    else if ('f' in s) { route = null; flt = s.f; draw(); }
    else if ('open' in s) { var id = +s.open; if (map && marks[id] && window.innerWidth > 860) map.setView(marks[id].getLatLng(), 15); open(id); }
    else if ('save' in s) { var on = M.toggle(+s.save); document.querySelectorAll('[data-save="' + s.save + '"]').forEach(function (b) { b.setAttribute('aria-pressed', on); b.textContent = on ? '♥' : '♡'; }); window.dmSaved && dmSaved(); if (flt === 'saved') draw(false); else chips(); }
    else if ('route' in s) { route = s.route.split(',').map(Number); draw(); go(); }
    else $('hmDialog').close();
  });
  M.AREAS.forEach(function (a, i) { var o = document.createElement('option'); o.value = i; o.textContent = a; $('hmArea').appendChild(o); });
  fetch('/api/mad/points').then(function (r) { return r.json(); }).then(function (d) {
    all = (d.points || []).map(M.derive);
    var n = all.filter(M.isBloom).length;
    $('hmLive').textContent = n ? 'Hôm nay có ' + n + ' điểm đang nở trên tổng số ' + all.length + ' điểm hoa.' : 'Chưa có điểm nào báo đang nở. ' + all.length + ' điểm hoa đang chờ mùa mới.';
    draw('start'); if (flt === 'saved') go();
  }).catch(function () { $('hmCount').textContent = 'Chưa tải được điểm hoa'; $('hmList').innerHTML = '<p class="hm-empty">Tải lại trang để thử lần nữa, hoặc <a href="/diem-hoa/">xem danh sách điểm hoa</a>.</p>'; });
})();
