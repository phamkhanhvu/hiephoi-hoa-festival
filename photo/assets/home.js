// Trang chính Sense Photoshow: tìm sự kiện, bản thử bấm máy, bản thử thả tim.
(() => {
  const $ = (s) => document.querySelector(s);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();

  // nhớ ngôn ngữ khách đã chọn
  const qs = new URLSearchParams(location.search);
  try {
    const keep = localStorage.getItem('sp.lang'), asked = qs.get('lang');
    if (asked) localStorage.setItem('sp.lang', asked === 'en' ? 'en' : 'vi');
    else if (keep === 'en' && document.documentElement.lang === 'vi') { qs.set('lang', 'en'); location.replace(`?${qs}${location.hash}`); return; }
  } catch (e) { /* trình duyệt chặn bộ nhớ */ }

  // tìm sự kiện
  const q = $('#q'), evs = $('#evs'), list = [...evs.children].map((el) => [el, fold(el.textContent)]);
  const filter = () => {
    const w = fold(q.value).split(/\s+/).filter(Boolean);
    let n = 0;
    for (const [el, t] of list) { const ok = w.every((x) => t.includes(x)); el.hidden = !ok; if (ok) n++; }
    evs.classList.toggle('q', w.length > 0);
    $('#none').hidden = n > 0 || !w.length;
  };
  q.addEventListener('input', filter);
  if (qs.get('q')) { q.value = qs.get('q'); filter(); }

  // bấm máy
  const shots = JSON.parse($('#shots').textContent).map((s) => (Array.isArray(s) ? s : [s, s])), vf = $('#vf'), roll = $('#roll');
  let i = 0, n = 2, busy = false;
  // màn LED: hiện bản nhẹ ngay, tải xong bản nét thì thay vào
  const led = (k) => {
    vf.src = shots[k][0];
    const big = new Image();
    big.onload = () => { if (i === k) vf.src = big.src; };
    big.src = shots[k][1];
  };
  addEventListener('load', () => { shots.forEach((s) => { new Image().src = s[0]; }); led(0); });
  const shoot = async (byUser) => {
    if (busy) return;
    busy = true;
    i = (i + 1) % shots.length;
    const src = shots[i][0], a = vf.getBoundingClientRect();
    led(i);
    const pic = new Image(600, 400);
    pic.src = src; pic.alt = '';
    roll.prepend(pic);
    while (roll.children.length > 6) roll.lastChild.remove();
    if (!calm && pic.animate) {
      const b = pic.getBoundingClientRect(), f = new Image();
      f.src = src; f.alt = ''; f.className = 'fly';
      Object.assign(f.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px`, transformOrigin: '0 0' });
      document.body.append(f);
      pic.style.opacity = 0;
      $('#flash').animate([{ opacity: 0.95 }, { opacity: 0 }], { duration: 380, easing: 'ease-out' });
      await f.animate([{ transform: 'none' }, { transform: `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${b.width / a.width}, ${b.height / a.height})` }], { duration: 820, delay: 420, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'both' }).finished.catch(() => {});
      pic.style.opacity = '';
      f.remove();
    }
    $('#n').textContent = ++n;
    if (byUser) $('#say').textContent = `${$('#say').dataset.t} (${n})`;
    busy = false;
  };
  $('#shot').addEventListener('click', () => shoot(true));
  // tự bấm một lần để người xem hiểu nút này làm gì
  if (!calm) addEventListener('load', () => setTimeout(() => { if (n === 2 && scrollY < 200) shoot(false); }, 1400));

  // so sánh trước và sau khi chỉnh
  const ba = $('.ba'), rg = ba.querySelector('input');
  rg.addEventListener('input', () => ba.style.setProperty('--x', `${rg.value}%`));

  // thả tim
  const files = $('#files'), fn = $('#fn');
  const paint = () => {
    const on = [...document.querySelectorAll('#pks [aria-pressed="true"]')];
    files.replaceChildren(...(on.length ? on.map((b) => b.dataset.file) : ['']).map((t) => { const li = document.createElement('li'); li.textContent = t || files.dataset.empty; if (!t) li.className = 'e'; return li; }));
    fn.textContent = on.length ? `${on.length} ${fn.dataset.t}` : '';
  };
  $('#pks').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); paint(); });
  paint();
})();
