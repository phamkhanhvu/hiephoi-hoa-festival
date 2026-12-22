/* Tuyến tham quan có thuyết minh: chuyển chặng không tải lại trang, để giọng đọc phát ngay trong cú chạm của khách (kể cả iPhone). */
(function(){
var BASE="/htx-vuon-nha-da-lat/tham-quan/", TITLES=["Lời chào", "Khu canh tác và nhà kính", "Rau củ, trái cây theo mùa", "Chăm sóc và thu hoạch", "Trò chuyện với người nông dân", "Tiếp nhận nông sản", "Phân loại và sơ chế", "Sấy thăng hoa", "Đóng gói thành phẩm", "Kiểm soát chất lượng và truy xuất nguồn gốc", "Mua sắm đặc sản"], V='?v=3', N=TITLES.length-1;
function idxOf(u){var p=new URL(u,location.href).pathname;if(p===BASE||p===BASE+'index.html')return 0;var m=p.match(/\/tham-quan\/chang-(\d+)\/?(index\.html)?$/);return m&&+m[1]>=1&&+m[1]<=N?+m[1]:-1}
function href(k){return k===0?BASE:BASE+'chang-'+k+'/'}
function src(k){return BASE+'audio/'+(k===0?'loi-chao':'chang-'+k)+'.mp3'+V}
var A=new Audio();A.preload='metadata';
var bar=null,i=-1,rates=[1,1.25,0.85],ri=0;
function fmt(t){t=Math.max(0,Math.floor(t||0));return Math.floor(t/60)+':'+('0'+t%60).slice(-2)}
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
 var rb=bar.querySelector('.tour-rate');rb.onclick=function(){ri=(ri+1)%rates.length;A.playbackRate=rates[ri];rb.textContent=String(rates[ri]).replace('.',',')+'×'};
 bar.querySelectorAll('.tour-nav a').forEach(function(l){if(!l.hasAttribute('data-end'))l.addEventListener('click',go)});
 var u=src(k);if(A.getAttribute('src')!==u)A.src=u;A.playbackRate=rates[ri];ui();time();
}
function ui(){if(!bar)return;bar.classList.toggle('on',!A.paused);bar.querySelector('.tour-play').setAttribute('aria-label',A.paused?'Phát thuyết minh':'Tạm dừng')}
function time(){if(!bar)return;bar.querySelector('.tour-bar span').style.width=(A.duration?A.currentTime/A.duration*100:0)+'%';bar.querySelector('.tour-time').textContent=fmt(A.currentTime)+' / '+fmt(A.duration)}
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
