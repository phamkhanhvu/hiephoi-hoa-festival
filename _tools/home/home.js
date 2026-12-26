(function(){
'use strict';
var d=document;d.documentElement.classList.add('js');
function $(s,r){return (r||d).querySelector(s)}
function $$(s,r){return [].slice.call((r||d).querySelectorAll(s))}
function ev(n,p){try{if(window.gtag)window.gtag('event',n,p||{})}catch(e){}}

var WHEN=['trong tháng này','trong 1 đến 3 tháng tới','sau 3 tháng nữa','chưa chốt thời gian'];
var NEED={
 event:{say:'tổ chức sự kiện',tel:'0986338656',sizeL:'Số khách',sizes:['dưới 50 khách','50 đến 200 khách','200 đến 500 khách','trên 500 khách'],ph:'Ví dụ: hội nghị khách hàng, cần cả quay phim'},
 media:{say:'quay phim, chụp ảnh',tel:'0986338656',ph:'Ví dụ: quay TVC 60 giây cho quán cà phê'},
 brand:{say:'làm thương hiệu, marketing',tel:'0986338656',ph:'Ví dụ: bộ nhận diện và quảng cáo cho homestay'},
 tech:{say:'làm website, ứng dụng',tel:'0986338656',ph:'Ví dụ: website giới thiệu và đặt lịch cho khu du lịch'},
 interior:{say:'thiết kế nội thất, không gian',tel:'0912097502',ph:'Ví dụ: quán cà phê 80 m², cần phương án bố trí'},
 cafe:{say:'đặt bàn ở Sense Acoustic Cafe',tel:'0912097502',whenL:'Ngày đến',when:['tối nay','cuối tuần này','một ngày khác'],sizeL:'Số người',sizes:['2 người','3 đến 5 người','6 đến 10 người','trên 10 người'],ph:'Ví dụ: tối thứ Bảy, muốn ngồi gần sân khấu'}
};
var cur=null;

/* chọn việc: nút ở phần mở đầu, thẻ dịch vụ và ô "Bạn cần" đi cùng nhau */
var chips=$$('.chip[data-need]'),tabs=$$('.tab[data-need]'),panes=$$('.pane[data-need]'),tiles=$$('.mosaic span');
function showPane(n){
 tabs.forEach(function(t){var on=t.dataset.need===n;t.setAttribute('aria-selected',on?'true':'false');t.tabIndex=on?0:-1});
 panes.forEach(function(p){p.hidden=p.dataset.need!==n});
 var box=$('.tabs'),t=$('.tab[data-need="'+n+'"]'); /* trên điện thoại dãy thẻ cuộn ngang: đưa thẻ đang chọn vào giữa */
 if(box&&t&&box.scrollWidth>box.clientWidth+2){var l=t.getBoundingClientRect().left-box.getBoundingClientRect().left+box.scrollLeft-(box.clientWidth-t.offsetWidth)/2;box.scrollTo?box.scrollTo({left:Math.max(0,l),behavior:'smooth'}):(box.scrollLeft=Math.max(0,l))}
}
function pick(n,src){
 if(!NEED[n])return;
 cur=n;
 chips.forEach(function(c){c.setAttribute('aria-pressed',c.dataset.need===n?'true':'false')});
 showPane(n);
 var r=$('#brief input[name=need][value="'+n+'"]');if(r)r.checked=true;
 opts();compose();
 tiles.forEach(function(t,i){t.style.transform='rotate('+(90*((i*3+Object.keys(NEED).indexOf(n)+1)%4))+'deg)'});
 if(src)ev('select_need',{need:n,source:src});
}
chips.forEach(function(c){c.addEventListener('click',function(){
 pick(c.dataset.need,'hero');
 var t=$('#dich-vu');if(t)t.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
})});
tabs.forEach(function(t,i){
 t.addEventListener('click',function(){pick(t.dataset.need,'tab')});
 t.addEventListener('keydown',function(e){
  var k=e.key,j=k==='ArrowRight'?i+1:k==='ArrowLeft'?i-1:k==='Home'?0:k==='End'?tabs.length-1:-9;
  if(j===-9)return;e.preventDefault();j=(j+tabs.length)%tabs.length;pick(tabs[j].dataset.need,'tab');tabs[j].focus();
  if(tabs[j].scrollIntoView)tabs[j].scrollIntoView({block:'nearest',inline:'center'});
 });
});
if(tabs.length)showPane('event');
d.addEventListener('click',function(e){
 var a=e.target.closest('[data-brief]');
 if(a){var n=a.getAttribute('data-brief');if(n)pick(n,'cta');ev('open_brief',{need:n||cur||'',place:a.getAttribute('data-place')||''});setTimeout(function(){var f=$('#b-note');if(f&&innerWidth>760)f.focus({preventScroll:true})},700);return}
 var l=e.target.closest('a[href]');if(!l)return;var h=l.getAttribute('href');
 var ch=/^tel:/.test(h)?'goi':/zalo\.me/.test(h)?'zalo':/^mailto:/.test(h)?'email':/m\.me\//.test(h)?'messenger':'';
 if(ch)ev('contact_click',{channel:ch,place:l.getAttribute('data-place')||''});
 else if(l.hasAttribute('data-ev'))ev('content_click',{type:l.getAttribute('data-ev'),item:l.getAttribute('data-item')||h});
});

/* soạn yêu cầu */
var brief=$('#brief'),prev=$('#b-prev'),stat=$('#b-status');
function val(name){var r=$('#brief input[name='+name+']:checked');return r?r.value:''}
function group(id,name,label,list,keep){
 var f=$('#'+id);if(!f)return;
 if(!list||!list.length){f.hidden=true;f.innerHTML='';return}
 f.hidden=false;
 var h='<legend>'+label+'</legend><div class="opts">';
 list.forEach(function(v,i){h+='<label class="opt"><input type="radio" name="'+name+'" value="'+v+'"'+(v===keep?' checked':'')+'><span>'+v.charAt(0).toUpperCase()+v.slice(1)+'</span></label>'});
 f.innerHTML=h+'</div>';
}
function opts(){
 var N=NEED[cur]||{};
 group('f-when','when',N.whenL||'Khi nào',N.when||WHEN,val('when'));
 group('f-size','size',N.sizeL||'',N.sizes,val('size'));
 var note=$('#b-note');if(note)note.placeholder=N.ph||'Ví dụ: cần gì, ở đâu, cho bao nhiêu người';
}
function text(){
 var N=NEED[cur],name=($('#b-name').value||'').trim(),phone=($('#b-phone').value||'').trim(),note=($('#b-note').value||'').trim();
 var s='Chào Sense Group, tôi'+(name?' là '+name+',':'')+' cần '+(N?N.say:'tư vấn một dự án');
 var w=val('when'),z=val('size');if(w)s+=', '+w;if(z)s+=', '+z;s+='.';
 if(note)s+=' '+note+(/[.!?…]$/.test(note)?'':'.');
 if(phone)s+=' Số điện thoại của tôi: '+phone+'.';
 return s;
}
function compose(){if(prev)prev.textContent=text()}
function say(m){if(stat)stat.textContent=m}
function old(t){var a=d.createElement('textarea');a.value=t;a.setAttribute('readonly','');a.style.cssText='position:fixed;left:-999px;top:0;font-size:16px';d.body.appendChild(a);a.select();a.setSelectionRange(0,t.length);var ok=false;try{ok=d.execCommand('copy')}catch(e){}a.remove();return ok}
function copy(t){ /* chép ngay trong lúc bấm, trước khi mở tab khác */
 if(old(t))return Promise.resolve(true);
 if(navigator.clipboard&&navigator.clipboard.writeText)return navigator.clipboard.writeText(t).then(function(){return true},function(){return false});
 return Promise.resolve(false);
}
if(brief){
 brief.addEventListener('submit',function(e){e.preventDefault()});
 brief.addEventListener('change',function(e){if(e.target.name==='need')pick(e.target.value,'brief');else compose()});
 brief.addEventListener('input',compose);
 $('#b-zalo').addEventListener('click',function(){
  var t=text(),tel=(NEED[cur]||{}).tel||'0986338656',nice=tel.replace(/(\d{4})(\d{3})(\d{3})/,'$1 $2 $3');
  var ok=old(t),w=null;try{w=window.open('https://zalo.me/'+tel,'_blank');if(w)w.opener=null}catch(e){}
  var msg=function(c){say((c?'Đã chép nội dung. ':'Chưa chép được nội dung, hãy chép đoạn "Nội dung sẽ gửi". ')+(w?'Dán vào ô chat Zalo vừa mở rồi bấm gửi.':'Mở Zalo, nhắn số '+nice+' và dán nội dung để gửi.'))};
  if(!ok&&navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(function(){msg(true)},function(){msg(false)});else msg(ok);
  ev('brief_send',{method:'zalo',need:cur||''});
 });
 $('#b-mail').addEventListener('click',function(){
  var N=NEED[cur];location.href='mailto:sensegroup79@gmail.com?subject='+encodeURIComponent('Yêu cầu '+(N?N.say:'tư vấn'))+'&body='+encodeURIComponent(text());
  say('Đang mở ứng dụng email với nội dung đã soạn.');ev('brief_send',{method:'email',need:cur||''});
 });
 $('#b-copy').addEventListener('click',function(){copy(text()).then(function(ok){say(ok?'Đã chép nội dung.':'Chưa chép được. Hãy bôi đen đoạn "Nội dung sẽ gửi" để chép.')});ev('brief_send',{method:'copy',need:cur||''})});
 opts();compose();
}

/* từ menu đầu trang: /#pane-tech, /#pane-brand... mở sẵn thẻ dịch vụ tương ứng rồi đưa mục Dịch vụ lên đầu màn hình */
function hashNeed(){var m=/^#pane-([a-z]+)$/.exec(location.hash);return m&&NEED[m[1]]?m[1]:''}
function toServices(how){var t=$('#dich-vu');if(t)t.scrollIntoView({block:'start',behavior:how})}
if(hashNeed()){
 pick(hashNeed(),'menu');
 /* vào từ trang khác: trình duyệt tự cuộn tới thẻ sau khi tải xong, nên đặt lại vị trí sau đó */
 window.addEventListener('load',function(){setTimeout(function(){toServices('instant')},0)});
}
window.addEventListener('hashchange',function(){var n=hashNeed();if(n){pick(n,'menu');toServices('auto')}});

/* thanh Gọi, Zalo, Gửi yêu cầu trên điện thoại: hiện khi đã qua phần mở đầu, ẩn khi tới mục liên hệ */
var bar=$('#mbar'),hero=$('#top'),ct=$('#lien-he');
if(bar&&hero&&ct&&'IntersectionObserver' in window){
 var seen={h:true,c:false},upd=function(){bar.classList.toggle('on',!seen.h&&!seen.c)};
 new IntersectionObserver(function(es){seen.h=es[0].isIntersecting;upd()},{rootMargin:'-80px 0px 0px 0px'}).observe(hero);
 new IntersectionObserver(function(es){seen.c=es[0].isIntersecting;upd()},{rootMargin:'0px 0px -30% 0px'}).observe(ct);
}
})();
