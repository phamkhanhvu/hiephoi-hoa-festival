(function(){
var b=document.querySelector('.menu-btn'),n=document.getElementById('nav');
if(b&&n)b.addEventListener('click',function(){var o=n.classList.toggle('open');b.setAttribute('aria-expanded',o)});
document.addEventListener('click',function(e){var t=e.target.closest('[data-copy]');if(!t)return;navigator.clipboard&&navigator.clipboard.writeText(t.dataset.copy).then(function(){t.textContent='Đã sao chép'})});
var r=document.getElementById('results');if(!r)return;
var q=new URLSearchParams(location.search).get('q')||'',inp=document.querySelector('.search input');if(inp)inp.value=q;
if(!q.trim())return;
function fold(s){return(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d')}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
fetch('/search.json').then(function(x){return x.json()}).then(function(list){
 var ws=fold(q).split(/\s+/).filter(Boolean);
 var hits=list.map(function(p){var h=fold(p.t+' '+p.s+' '+p.k+' '+p.c),t=fold(p.t),sc=0;ws.forEach(function(w){if(h.indexOf(w)>-1)sc+=1;if(t.indexOf(w)>-1)sc+=2});return[sc,p]}).filter(function(x){return x[0]>=ws.length}).sort(function(a,b){return b[0]-a[0]}).slice(0,30);
 r.innerHTML=hits.length?hits.map(function(x){var p=x[1];return '<article class="card"><a class="card-img" href="'+esc(p.u)+'"><img src="'+esc(p.i)+'" alt="" loading="lazy"></a><div class="card-body"><span class="tag">'+esc(p.c)+'</span><h2 class="card-title"><a href="'+esc(p.u)+'">'+esc(p.t)+'</a></h2><p class="meta">'+esc(p.d)+'</p></div></article>'}).join(''):'<p>Không tìm thấy bài phù hợp với “'+esc(q)+'”.</p>';
});
})();
(function(){ // số điểm hoa đã lưu ở đầu trang
window.dmSaved=function(){var b=document.querySelector('.hd-save b'),n=0;if(!b)return;try{n=JSON.parse(localStorage.getItem('mad.saved')||'[]').length}catch(e){}b.textContent=n||''};dmSaved();
})();
