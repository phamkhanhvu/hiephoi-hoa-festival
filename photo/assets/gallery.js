// Album cho khách: quét QR → xem ảnh → lưu, chia sẻ, tìm ảnh có mình. Tự cập nhật khi có ảnh mới.
const app = document.getElementById('app');
// Gốc của ứng dụng (…/photo/), tính từ vị trí file này để đường dẫn đẹp /photo/<ten-su-kien> vẫn tải đúng dữ liệu.
const ROOT = new URL('../', import.meta.url).href;
const q = new URLSearchParams(location.search);
let code = (q.get('e') || '').toLowerCase();   // đường dẫn cũ: ?e=<mã>
let slug = (q.get('s') || '').toLowerCase();   // dự phòng: ?s=<ten-su-kien>
if (!code && !slug) {
  const here = location.href.split(/[?#]/)[0];
  const rel = here.startsWith(ROOT) ? decodeURIComponent(here.slice(ROOT.length)).replace(/\/+$/, '').toLowerCase() : '';
  if (rel && rel !== 'index.html') slug = rel;
}
const okCode = /^[a-z0-9]{8}$/.test(code), okSlug = /^[a-z0-9][a-z0-9-]{0,60}$/.test(slug);
const src = okCode ? `${ROOT}data/e/${code}/album.json` : `${ROOT}data/s/${slug}.json`;
let base = `${ROOT}data/e/${code}/`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PAGE = 60;

let album = null;      // dữ liệu album
let all = [];          // mọi ảnh, mới nhất trước
let photos = [];       // ảnh đang hiển thị (tất cả, hoặc chỉ ảnh có khách khi đã tìm bằng selfie)
let mine = null;       // Set mã ảnh có khách, hoặc null
let pending = [];      // ảnh mới chưa chèn (khi khách đang cuộn xem)
let shown = 0;
let viewing = -1;
let ready = { id: null, file: null };
// Link chọn ảnh (gửi riêng cho chủ tiệc): /photo/<ten-su-kien>#chon=<khoá>. Khoá nằm sau dấu # nên không theo khi khách chia sẻ album.
const pickKey = (/[#&]chon=([a-f0-9]{20})/.exec(location.hash) || [])[1] || '';
const P = { on: false, ids: new Set(), only: false, note: '', sent: 0, upd: 0, add: new Set(), del: new Set(), timer: 0, busy: false, err: false };

function fmtDate(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}
/** Ảnh lớn: nằm trên hosting, hoặc mở thẳng từ Google Drive với ảnh liên kết. */
const fullUrl = (p) => (p.gid ? `https://lh3.googleusercontent.com/d/${p.gid}=w2400` : `${base}f/${p.id}.jpg`);
const saveUrl = (p) => (p.gid ? `https://drive.usercontent.google.com/download?id=${p.gid}&export=download` : `${base}f/${p.id}.jpg`);
function sorted(list) {
  return list.map(([id, w, h, shot, gid]) => ({ id, w, h, shot, gid })).sort((a, b) => b.shot - a.shot || (a.id < b.id ? 1 : -1));
}
async function load() {
  const r = await fetch(src, { cache: 'no-cache' });
  if (!r.ok) throw new Error(String(r.status));
  const j = await r.json();
  if (j.code) { code = j.code; base = `${ROOT}data/e/${code}/`; }
  return j;
}
function toast(msg, ms = 3500) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
const albumLink = () => location.href.split('#')[0];

// Banner giới thiệu app DalatEvent (cùng nội dung với trang dalatevent.com/app). iPhone mở thẳng App Store, máy khác mở trang giới thiệu.
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const APP_LINK = IOS ? 'https://apps.apple.com/app/apple-store/id6838873847?pt=129863953&ct=sense_photo&mt=8' : 'https://dalatevent.com/app/';
const promoTop = () => `<a class="promo" href="${APP_LINK}" target="_blank" rel="noopener" data-app>
    <img src="${ROOT}assets/promo/dalatevent-icon.png" alt="" width="44" height="44">
    <span class="promo-t"><b>DalatEvent</b><span>Sự kiện, địa điểm, lịch trình Đà Lạt trong một ứng dụng. Miễn phí trên App Store.</span></span>
    <span class="promo-cta">${IOS ? 'Tải ngay' : 'Xem app'}</span></a>`;
// ---------- đếm lượt xem, lưu, chia sẻ (gộp lại rồi gửi, phục vụ báo cáo sau sự kiện) ----------
const T = { n: {}, p: {} };
const vid = (() => {
  try {
    let v = localStorage.getItem('sp.v');
    if (!v) { v = Math.random().toString(36).slice(2, 12); localStorage.setItem('sp.v', v); }
    return v;
  } catch (e) { return ''; }
})();
function track(kind, id) {
  T.n[kind] = (T.n[kind] || 0) + 1;
  const i = { view: 0, save: 1, share: 2 }[kind];
  if (id && i !== undefined) (T.p[id] || (T.p[id] = [0, 0, 0]))[i]++;
}
function flush() {
  if (!/^[a-z0-9]{8}$/.test(code) || !Object.keys(T.n).length) return;
  const body = JSON.stringify({ e: code, v: vid, n: T.n, p: T.p }), url = `${ROOT}api/index.php?a=hit`;
  T.n = {}; T.p = {};
  if (!(navigator.sendBeacon && navigator.sendBeacon(url, body))) fetch(url, { method: 'POST', body, keepalive: true }).catch(() => {});
}
setInterval(flush, 20000);
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => document.hidden && flush());

function message(title, text) {
  app.innerHTML = `<section class="empty solo"><h1>${esc(title)}</h1><div class="rule" aria-hidden="true"></div><p>${esc(text)}</p></section>
    <footer class="album-foot"><div class="sign" aria-hidden="true"></div><p>Ảnh sự kiện do <a href="https://www.sensegroup.vn">Sense Group</a> thực hiện.</p></footer>`;
}
const EXPIRED = ['Album này đã hết hạn lưu', 'Ảnh của sự kiện đã được gỡ khỏi trang. Bạn liên hệ Sense Group nếu cần nhận lại ảnh.'];

function render() {
  document.title = `${album.name} | Ảnh sự kiện`;
  const date = fmtDate(album.date);
  app.innerHTML = `
    <header class="album-head">
      <div class="invite">
        ${album.logo ? `<img class="logo" src="${base}logo.png?v=${album.logo}" alt="">` : ''}
        <h1>${esc(album.name)}</h1>
        <div class="rule" aria-hidden="true"></div>
        <p class="meta">${date ? `<span>${date.replace(/\//g, '.')}</span>` : ''}<span id="count"></span></p>
        <p class="hint">${P.on ? 'Bấm trái tim ở những ảnh bạn muốn lấy, rồi bấm "Gửi cho ekip". Lựa chọn được lưu ngay, bạn có thể chọn dần.' : 'Chạm vào ảnh để xem lớn, lưu về máy hoặc chia sẻ. Ảnh mới sẽ tự hiện lên.'}</p>
        <div class="head-acts">${album.faces ? '<button class="btn primary" id="find">Tìm ảnh có tôi</button>' : ''}<button class="btn" id="dlall">Tải toàn bộ ảnh</button></div>
      </div>
    </header>
    <div class="mine-bar" id="mine" hidden><span id="mine-text"></span><button class="btn small" id="mine-dl">Tải các ảnh này</button><button class="btn small" id="mine-off">Xem tất cả ảnh</button></div>
    <section class="grid" id="grid" aria-label="Ảnh sự kiện"></section>
    <div id="more"></div>
    ${album.promo !== false ? promoTop() : ''}
    <footer class="album-foot">
      <div class="sign" aria-hidden="true"></div>
      <p>Ảnh sự kiện do <a href="https://www.sensegroup.vn">Sense Group</a> thực hiện.</p>
      <p>Bạn muốn gỡ ảnh có mình? Báo nhân viên Sense tại sự kiện, ảnh sẽ được ẩn ngay.</p>
      <p><a href="${ROOT}privacy.html">Chính sách quyền riêng tư</a></p>
    </footer>`;
  shown = 0;
  document.getElementById('grid').addEventListener('click', (e) => {
    const h = e.target.closest('[data-heart]');
    if (h) return togglePick(h.dataset.heart);
    const b = e.target.closest('button[data-id]');
    if (b) openViewer(photos.findIndex((p) => p.id === b.dataset.id));
  });
  if (album.faces) document.getElementById('find').addEventListener('click', openFind);
  app.querySelectorAll('[data-app]').forEach((a) => a.addEventListener('click', () => { track('app'); flush(); }));
  document.getElementById('mine-off').addEventListener('click', () => setMine(null));
  document.getElementById('dlall').addEventListener('click', downloadAll);
  document.getElementById('mine-dl').addEventListener('click', () => zipPhotos(photos, document.getElementById('mine-dl'), `${album.slug || code}-anh-cua-toi.zip`));
  new IntersectionObserver((en) => en[0].isIntersecting && showMore(), { rootMargin: '600px' }).observe(document.getElementById('more'));
  paintMine();
  paintPick();
  showMore();
  updateCount();
}
function tile(p, fresh) {
  if (P.on) {
    const on = P.ids.has(p.id);
    return `<div class="pk${fresh ? ' fresh' : ''}" style="--ar:${(p.w / p.h || 1.5).toFixed(3)}"><button data-id="${p.id}" aria-label="Xem ảnh"><img src="${base}t/${p.id}.jpg" alt="" loading="lazy" decoding="async"></button><button class="hrt" data-heart="${p.id}" aria-pressed="${on}" aria-label="Chọn ảnh này">${HEART}</button></div>`;
  }
  return `<button data-id="${p.id}"${fresh ? ' class="fresh"' : ''} style="--ar:${(p.w / p.h || 1.5).toFixed(3)}" aria-label="Xem ảnh"><img src="${base}t/${p.id}.jpg" alt="" loading="lazy" decoding="async"></button>`;
}
function showMore() {
  if (!album || shown >= photos.length) return;
  const next = photos.slice(shown, shown + PAGE);
  document.getElementById('grid').insertAdjacentHTML('beforeend', next.map((p) => tile(p)).join(''));
  shown += next.length;
}
function updateCount() {
  const el = document.getElementById('count');
  if (!el) return;
  el.textContent = all.length ? `${all.length} ảnh` : 'Chưa có ảnh nào';
  if (!all.length && !document.getElementById('wait')) {
    document.getElementById('grid').insertAdjacentHTML('afterend', '<p class="empty muted" id="wait">Ảnh đang được chụp và xử lý. Bạn cứ để trang này mở, ảnh sẽ tự hiện lên.</p>');
  } else if (all.length) {
    const w = document.getElementById('wait');
    if (w) w.remove();
  }
}

// ---------- cập nhật ảnh mới ----------
function insertPending() {
  if (!pending.length) return;
  photos = pending.concat(photos);
  document.getElementById('grid').insertAdjacentHTML('afterbegin', pending.map((p) => tile(p, true)).join(''));
  shown += pending.length;
  pending = [];
  const pill = document.getElementById('pill');
  if (pill) pill.remove();
}
function showPill() {
  let pill = document.getElementById('pill');
  if (!pill) {
    pill = document.createElement('button');
    pill.id = 'pill';
    pill.className = 'new-pill';
    pill.addEventListener('click', () => { window.scrollTo({ top: 0, behavior: 'smooth' }); insertPending(); });
    document.body.appendChild(pill);
  }
  pill.textContent = `Xem ${pending.length} ảnh mới`;
}
function redraw() {
  const keepShown = Math.max(shown, PAGE);
  photos = P.only ? all.filter((p) => P.ids.has(p.id)) : mine ? all.filter((p) => mine.has(p.id)) : all;
  pending = [];
  const pill = document.getElementById('pill');
  if (pill) pill.remove();
  if (viewing >= 0) closeViewer();
  render();
  while (shown < Math.min(keepShown, photos.length)) showMore();
}
async function refresh() {
  if (document.hidden || !album || album.expired) return;
  let next;
  try { next = await load(); } catch (e) { return; }
  if (next.updated === album.updated) return;
  if (next.expired) { album = next; return message(...EXPIRED); }
  const list = sorted(next.photos), keep = new Set(list.map((p) => p.id));
  const have = new Set(all.map((p) => p.id));
  const removed = all.some((p) => !keep.has(p.id));
  const changed = ['logo', 'name', 'date', 'faces', 'share'].some((k) => next[k] !== album[k]) || (next.promo !== false) !== (album.promo !== false);
  const fresh = list.filter((p) => !have.has(p.id));
  album = next;
  all = list;
  if (removed || changed) return redraw();   // có ảnh bị ẩn/xoá hoặc đổi thông tin: vẽ lại cho chắc
  updateCount();
  if (!fresh.length || mine || P.only) return;         // đang lọc "ảnh có tôi" thì không chèn ảnh lạ vào
  pending = fresh.concat(pending).sort((a, b) => b.shot - a.shot);
  if (window.scrollY < 200 && viewing < 0) insertPending(); else showPill();
}

// ---------- xem ảnh lớn ----------
function openViewer(i) {
  if (i < 0) return;
  viewing = i;
  let v = document.getElementById('viewer');
  if (!v) {
    v = document.createElement('div');
    v.id = 'viewer';
    v.className = 'viewer';
    v.setAttribute('role', 'dialog');
    v.setAttribute('aria-label', 'Xem ảnh');
    v.innerHTML = `<div class="stage"><img id="vimg" alt="Ảnh sự kiện"></div>
      <button class="nav prev" aria-label="Ảnh trước">‹</button><button class="nav next" aria-label="Ảnh sau">›</button>
      <button class="x" aria-label="Đóng">✕</button>
      <div class="bar"><span class="count" id="vcount"></span>${P.on ? '<button class="btn hv" id="vheart" aria-pressed="false"></button>' : '<button class="btn" id="vshare">Chia sẻ</button>'}<button class="btn primary" id="vsave">Lưu ảnh</button></div>`;
    document.body.appendChild(v);
    v.querySelector('.x').addEventListener('click', closeViewer);
    v.querySelector('.prev').addEventListener('click', () => step(-1));
    v.querySelector('.next').addEventListener('click', () => step(1));
    v.querySelector('#vsave').addEventListener('click', save);
    if (P.on) v.querySelector('#vheart').addEventListener('click', () => photos[viewing] && togglePick(photos[viewing].id));
    else v.querySelector('#vshare').addEventListener('click', share);
    let sx = null, sy = null;
    const st = v.querySelector('.stage');
    st.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    st.addEventListener('touchend', (e) => {
      if (sx === null) return;
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      sx = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
      else if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5) closeViewer();
    }, { passive: true });
    history.pushState({ viewer: 1 }, '');
  }
  document.body.style.overflow = 'hidden';
  showPhoto();
  v.querySelector('.x').focus();
}
function showPhoto() {
  const p = photos[viewing];
  if (!p) return closeViewer();
  const url = fullUrl(p);
  document.getElementById('vimg').src = url;
  document.getElementById('vcount').textContent = `${viewing + 1} / ${photos.length}`;
  paintHeart(p.id);
  track('view', p.id);
  // tải sẵn file để nút "Lưu ảnh" / "Chia sẻ" mở được bảng chia sẻ ngay khi chạm (iPhone yêu cầu vậy)
  ready = { id: p.id, file: null };
  fetch(url).then((r) => r.blob()).then((b) => {
    if (ready.id === p.id) ready.file = new File([b], fileName(p), { type: 'image/jpeg' });
  }).catch(() => {});
  if (viewing > shown - 6) showMore();
}
const fileName = (p) => `${(album && album.slug) || `sense-${code}`}-${p.id}.jpg`;
function step(d) {
  const n = viewing + d;
  if (n < 0 || n >= photos.length) return;
  viewing = n;
  showPhoto();
}
function closeViewer(fromPop) {
  const v = document.getElementById('viewer');
  if (!v) return;
  v.remove();
  viewing = -1;
  document.body.style.overflow = '';
  if (fromPop !== true && history.state && history.state.viewer) history.back();
  if (pending.length && window.scrollY < 200) insertPending();
}
const canShareFile = (p) => ready.file && ready.id === p.id && navigator.canShare && navigator.canShare({ files: [ready.file] });
async function save() {
  const p = photos[viewing];
  if (!p) return;
  track('save', p.id);
  if (matchMedia('(hover: none)').matches && canShareFile(p)) {
    try { await navigator.share({ files: [ready.file] }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = saveUrl(p);
  a.download = fileName(p);
  document.body.appendChild(a);
  a.click();
  a.remove();
}
async function share() {
  const p = photos[viewing];
  if (!p) return;
  const text = [album.share, albumLink()].filter(Boolean).join(' ');
  try {
    if (canShareFile(p)) await navigator.share({ files: [ready.file], text });
    else if (navigator.share) await navigator.share({ title: album.name, text: album.share || album.name, url: albumLink() });
    else { await navigator.clipboard.writeText(text); toast('Đã sao chép câu chia sẻ và đường dẫn album. Dán vào bài đăng của bạn.'); }
    track('share', p.id);
  } catch (e) {
    if (!e || e.name !== 'AbortError') toast(`Không mở được chia sẻ. Đường dẫn album: ${albumLink()}`, 8000);
  }
}
window.addEventListener('popstate', () => closeViewer(true));
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.getElementById('sheet')) return closeFind();
  if (viewing < 0) return;
  if (e.key === 'Escape') closeViewer();
  else if (e.key === 'ArrowLeft') step(-1);
  else if (e.key === 'ArrowRight') step(1);
});

// ---------- tìm ảnh có tôi (selfie) ----------
function paintMine() {
  const bar = document.getElementById('mine');
  if (!bar) return;
  bar.hidden = !mine;
  if (mine) document.getElementById('mine-text').textContent = `${photos.length} ảnh có bạn`;
}
// ---------- tải nhiều ảnh ----------
/** Tải toàn bộ album: ảnh liên kết thì mở thư mục Drive gốc (Drive tự nén zip, đúng chất lượng gốc); ảnh trên hosting thì gói zip ngay trên máy. */
function downloadAll() {
  track('save');
  if (album.folder) {
    window.open(`https://drive.google.com/drive/folders/${encodeURIComponent(album.folder)}`, '_blank', 'noopener');
    return;
  }
  zipPhotos(all, document.getElementById('dlall'), `${album.slug || code}.zip`);
}
let zipMod = null;
async function zipPhotos(list, btn, name) {
  if (!btn || btn.dataset.busy || !list.length) return;
  if (list.length > 400 && !confirmBig(list.length)) return;
  zipMod = zipMod || await import(`${ROOT}assets/zip.js?v=3`);
  const parts = [], zip = new zipMod.ZipWriter(async (u8) => { parts.push(u8); });
  const old = btn.textContent, used = new Set();
  btn.dataset.busy = '1';
  let failed = 0;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    btn.textContent = `Đang gói ${i + 1}/${list.length}…`;
    let fname = fileName(p);
    for (let n = 2; used.has(fname.toLowerCase()); n++) fname = fname.replace(/(-\d+)?\.jpg$/i, `-${n}.jpg`);
    used.add(fname.toLowerCase());
    try {
      const r = await fetch(p.gid ? `https://lh3.googleusercontent.com/d/${p.gid}=s0` : `${base}f/${p.id}.jpg`);
      if (!r.ok) throw new Error(String(r.status));
      await zip.add(fname, new Uint8Array(await r.arrayBuffer()), new Date(p.shot * 1000));
    } catch (e) { failed++; }
  }
  await zip.finish();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(parts, { type: 'application/zip' }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 120000);
  btn.textContent = failed ? `Xong (${failed} ảnh lỗi)` : 'Đã tải xong';
  setTimeout(() => { btn.textContent = old; delete btn.dataset.busy; }, 4000);
}
function confirmBig(n) {
  const btn = document.getElementById('dlall');
  if (btn.dataset.sure) return true;
  btn.dataset.sure = '1';
  btn.textContent = `${n} ảnh, file rất nặng: bấm lần nữa để tải`;
  return false;
}
function setMine(ids) {
  mine = ids;
  P.only = false;
  redraw();
  window.scrollTo({ top: 0 });
}
function closeFind() {
  const s = document.getElementById('sheet');
  if (s) s.remove();
}
function openFind() {
  closeFind();
  const s = document.createElement('div');
  s.id = 'sheet';
  s.className = 'sheet';
  s.setAttribute('role', 'dialog');
  s.setAttribute('aria-label', 'Tìm ảnh có tôi');
  s.innerHTML = `<div class="sheet-box">
    <h2>Tìm ảnh có bạn</h2>
    <p>Chụp một ảnh selfie rõ mặt. Ảnh selfie chỉ được xử lý ngay trên điện thoại của bạn để so với ảnh sự kiện, không được lưu lại.</p>
    <div class="row" style="margin-top:16px">
      <label class="btn primary" for="selfie-cam">Chụp selfie</label><input type="file" id="selfie-cam" accept="image/*" capture="user" hidden>
      <label class="btn" for="selfie-file">Chọn ảnh có sẵn</label><input type="file" id="selfie-file" accept="image/*" hidden>
      <button class="btn" id="sheet-x">Đóng</button>
    </div>
    <p class="note" id="find-state" role="status"></p></div>`;
  document.body.appendChild(s);
  s.querySelector('#sheet-x').addEventListener('click', closeFind);
  s.addEventListener('click', (e) => e.target === s && closeFind());
  for (const id of ['selfie-cam', 'selfie-file']) s.querySelector(`#${id}`).addEventListener('change', (e) => e.target.files[0] && findMe(e.target.files[0]));
}
async function findMe(file) {
  const say = (t) => { const el = document.getElementById('find-state'); if (el) el.textContent = t; };
  let step = 'tải bộ dò mặt';
  try {
    say('Đang tải bộ nhận diện (khoảng 25 MB, chỉ tải lần đầu, nên dùng Wi‑Fi)…');
    const fid = await import(`${ROOT}assets/faceid2.js?v=2`);
    await fid.loadSelfieDetector();
    step = 'tải bộ nhận diện';
    await fid.loadArc();
    step = 'đọc ảnh selfie';
    say('Đang tìm khuôn mặt trong ảnh selfie…');
    const d = await fid.embedSelfie(file);
    step = 'tìm trong album';
    if (!d) return say('Không thấy khuôn mặt trong ảnh. Bạn chụp lại rõ mặt, đủ sáng, nhìn thẳng nhé.');
    say('Đang tìm trong album…');
    const ask = async (vec) => (await fetch(`${ROOT}api/index.php?a=find&e=${code}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ d: Array.from(vec) }) })).json();
    let j = await ask(d);
    // album cũ còn lưu đặc trưng kiểu cũ (128 số): tính lại selfie bằng bộ nhận diện cũ
    if (j.ok && j.need === 128) {
      const old = await import(`${ROOT}assets/faceid.js?v=3`);
      await old.loadRecognizer(true);
      const d1 = await old.descriptorFromSelfie(file);
      if (d1) j = await ask(d1);
    }
    if (!j.ok) return say(j.error || 'Chưa tìm được, bạn thử lại sau.');
    track('find');
    const ids = new Set(j.ids.filter((id) => all.some((p) => p.id === id)));
    if (!ids.size) return say('Chưa thấy ảnh nào có bạn. Ảnh mới vẫn đang được đưa lên, bạn thử lại sau ít phút.');
    closeFind();
    setMine(ids);
  } catch (e) {
    const why = String((e && (e.message || e)) || '').slice(0, 120);
    say(`Điện thoại chưa chạy được phần nhận diện (bước ${step}${why ? ': ' + why : ''}). Bạn thử lại, hoặc xem toàn bộ album.`);
    track('find_error');
  }
}

// ---------- khách chọn ảnh (thả tim) ----------
const HEART = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 20.5s-7.8-4.7-9.6-9.3C1 7.4 3.3 4.2 6.7 4.2c2.200 0 4 1.200 5.300 3.100 1.300-1.900 3.100-3.100 5.300-3.100 3.400 0 5.700 3.200 4.300 7C19.800 15.800 12 20.5 12 20.5z"/></svg>';
const pickStore = () => `sp.pick.${code}.${pickKey.slice(0, 6)}`;
function keepLocal() {
  try {
    if (P.add.size || P.del.size) localStorage.setItem(pickStore(), JSON.stringify({ a: [...P.add], d: [...P.del] }));
    else localStorage.removeItem(pickStore());
  } catch (e) { /* bỏ qua */ }
}
async function pickApi(a, json) {
  const r = await fetch(`${ROOT}api/index.php?a=${a}&e=${code}`, { method: json ? 'POST' : 'GET', cache: 'no-store', keepalive: !!json && json.add.length < 500,
    headers: { 'X-Pick': pickKey, ...(json ? { 'Content-Type': 'application/json' } : {}) }, body: json ? JSON.stringify(json) : undefined });
  const j = await r.json();
  if (!j.ok) throw Object.assign(new Error(j.error || 'Lỗi máy chủ.'), { status: r.status });
  return j;
}
function takePicks(j) {
  P.ids = new Set(j.ids);
  for (const id of P.add) P.ids.add(id);      // thay đổi chưa gửi kịp vẫn giữ
  for (const id of P.del) P.ids.delete(id);
  P.note = j.note; P.sent = j.sent; P.upd = j.upd;
}
async function startPick() {
  const j = await pickApi('pick_get');
  try {
    const o = JSON.parse(localStorage.getItem(pickStore()) || 'null');
    if (o) { P.add = new Set(o.a); P.del = new Set(o.d); }
  } catch (e) { /* bỏ qua */ }
  P.on = true;
  takePicks(j);
  document.body.classList.add('picking');
  if (P.add.size || P.del.size) queuePick(0);
}
function togglePick(id) {
  const on = !P.ids.has(id);
  if (on) { P.ids.add(id); P.add.add(id); P.del.delete(id); } else { P.ids.delete(id); P.del.add(id); P.add.delete(id); }
  keepLocal();
  paintHeart(id);
  paintPick();
  queuePick(700);
}
function queuePick(ms) { clearTimeout(P.timer); P.timer = setTimeout(() => savePicks().catch(() => {}), ms); }
/** Gửi phần thay đổi lên máy chủ. Nhiều người cùng chọn trên một link thì các lựa chọn được gộp lại. */
async function savePicks(extra) {
  while (P.busy) await new Promise((r) => setTimeout(r, 120));
  const add = [...P.add], del = [...P.del];
  if (!add.length && !del.length && !extra) return;
  P.busy = true;
  clearTimeout(P.timer);
  try {
    const j = await pickApi('pick_save', { add, del, ...extra });
    for (const id of add) if (P.ids.has(id)) P.add.delete(id);
    for (const id of del) if (!P.ids.has(id)) P.del.delete(id);
    P.err = false;
    takePicks(j);
    keepLocal();
    if (P.add.size || P.del.size) queuePick(300);
  } catch (e) {
    P.err = true;
    if (!e.status || e.status >= 500) queuePick(6000);
    else toast(e.message, 7000);
    throw e;
  } finally {
    P.busy = false;
    paintPick();
  }
}
function paintHeart(id) {
  if (!P.on) return;
  const on = P.ids.has(id), t = document.querySelector(`[data-heart="${id}"]`), v = document.getElementById('vheart');
  if (t) t.setAttribute('aria-pressed', String(on));
  if (v && photos[viewing] && photos[viewing].id === id) { v.setAttribute('aria-pressed', String(on)); v.innerHTML = `${HEART}${on ? 'Đã chọn' : 'Chọn'}`; }
}
function paintPick() {
  if (!P.on) return;
  let b = document.getElementById('pickbar');
  if (!b) {
    b = document.createElement('div');
    b.id = 'pickbar';
    b.className = 'pickbar';
    b.innerHTML = '<div class="pb-t"><b id="pb-n"></b><span id="pb-s" role="status"></span></div><button class="btn" id="pb-only"></button><button class="btn primary" id="pb-send">Gửi cho ekip</button>';
    document.body.appendChild(b);
    b.querySelector('#pb-only').addEventListener('click', () => { P.only = !P.only; mine = null; redraw(); window.scrollTo({ top: 0 }); });
    b.querySelector('#pb-send').addEventListener('click', openSend);
  }
  const dirty = P.add.size || P.del.size;
  b.querySelector('#pb-n').textContent = `Chọn ${P.ids.size} ảnh`;
  b.querySelector('#pb-s').textContent = P.err ? 'Mạng yếu, sẽ tự lưu lại' : dirty ? 'Đang lưu…' : P.sent && P.upd > P.sent ? 'Có thay đổi chưa gửi' : P.sent ? 'Đã gửi cho ekip' : P.ids.size ? 'Đã lưu, chưa gửi' : 'Bấm trái tim để chọn';
  b.querySelector('#pb-only').textContent = P.only ? 'Xem tất cả' : 'Xem ảnh chọn';
  b.querySelector('#pb-only').disabled = !P.only && !P.ids.size;
  b.querySelector('#pb-send').disabled = !P.ids.size;
}
function openSend() {
  closeFind();
  const s = document.createElement('div');
  s.id = 'sheet';
  s.className = 'sheet';
  s.setAttribute('role', 'dialog');
  s.setAttribute('aria-label', 'Gửi ảnh đã chọn');
  s.innerHTML = `<div class="sheet-box">
    <h2>Gửi ${P.ids.size} ảnh đã chọn</h2>
    <p>Ekip nhận được danh sách này ngay. Bạn vẫn có thể đổi ảnh rồi gửi lại.</p>
    <label class="pick-note"><span>Lời nhắn cho ekip (không bắt buộc)</span><textarea id="pick-note" rows="3" maxlength="1000" placeholder="Ví dụ: làm sáng ảnh gia đình, in lớn tấm cổng hoa"></textarea></label>
    <div class="row" style="margin-top:16px"><button class="btn primary" id="pick-go">Gửi cho ekip</button><button class="btn" id="sheet-x">Đóng</button></div>
    <p class="note" id="pick-state" role="status"></p></div>`;
  document.body.appendChild(s);
  const ta = s.querySelector('#pick-note'), go = s.querySelector('#pick-go');
  ta.value = P.note;
  s.querySelector('#sheet-x').addEventListener('click', closeFind);
  s.addEventListener('click', (e) => e.target === s && closeFind());
  go.addEventListener('click', async () => {
    go.disabled = true;
    go.textContent = 'Đang gửi…';
    try {
      await savePicks({ note: ta.value, send: true });
      closeFind();
      toast(`Đã gửi ${P.ids.size} ảnh cho ekip. Cảm ơn bạn!`, 5000);
    } catch (e) {
      go.disabled = false;
      go.textContent = 'Gửi lại';
      s.querySelector('#pick-state').textContent = e.status ? e.message : 'Chưa gửi được vì mạng yếu. Lựa chọn của bạn vẫn còn, bấm "Gửi lại".';
    }
  });
}
window.addEventListener('hashchange', () => { if (/[#&]chon=/.test(location.hash)) location.reload(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && P.on && (P.add.size || P.del.size)) savePicks().catch(() => {}); });

// ---------- khởi động ----------
(async function start() {
  if (!okCode && !okSlug) {
    // không có tên sự kiện trong đường dẫn: hiện trang các sự kiện
    const dir = await import(`${ROOT}assets/events.js?v=4`);
    return dir.renderDirectory(app, ROOT);
  }
  try {
    album = await load();
  } catch (e) {
    return message('Không tìm thấy album này', 'Đường dẫn có thể đã sai hoặc album đã được gỡ. Bạn thử quét lại mã QR tại sự kiện.');
  }
  if (album.expired) return message(...EXPIRED);
  all = sorted(album.photos);
  photos = all;
  let pickErr = '';
  if (pickKey) try { await startPick(); } catch (e) { pickErr = e.status ? e.message : 'Chưa mở được phần chọn ảnh vì mạng yếu. Bạn tải lại trang nhé.'; }
  render();
  if (pickErr) toast(pickErr, 9000);
  track('open');
  // đến từ nút "Tìm ảnh có tôi" ở trang các sự kiện: mở ngay phần tìm bằng selfie
  if (location.hash === '#tim' && album.faces) { history.replaceState(null, '', location.pathname + location.search); openFind(); }
  setInterval(refresh, 20000);
  document.addEventListener('visibilitychange', () => !document.hidden && refresh());
})();
