/* Topmenu dùng chung của sensegroup.vn. Nguồn: _tools/menu/menu.js */
(function(){
'use strict';
var d=document,h=d.getElementById('sgm');
if(!h||h.getAttribute('data-ready'))return;
h.setAttribute('data-ready','1');h.classList.add('sgm-js');
var nav=h.querySelector('.sgm-nav'),burger=h.querySelector('.sgm-burger'),items=[].slice.call(h.querySelectorAll('.sgm-has'));
var desk=window.matchMedia('(min-width:1181px)'),mouse=window.matchMedia('(hover:hover) and (pointer:fine)');
function set(it,on){it.classList.toggle('open',on);it.querySelector('.sgm-top').setAttribute('aria-expanded',on?'true':'false')}
function closeAll(keep){items.forEach(function(i){if(i!==keep)set(i,false)})}
function menu(on){h.classList.toggle('sgm-open',on);burger.setAttribute('aria-expanded',on?'true':'false');burger.setAttribute('aria-label',on?'Đóng menu':'Mở menu')}

items.forEach(function(it){
 var b=it.querySelector('.sgm-top'),t=0,byHover=false;
 b.addEventListener('click',function(){
  var on=!it.classList.contains('open');
  if(!on&&byHover){byHover=false;return} /* vừa mở do rê chuột: bấm thêm thì giữ nguyên, không đóng lại */
  byHover=false;if(desk.matches)closeAll(it);set(it,on);
 });
 it.addEventListener('mouseenter',function(){if(!desk.matches||!mouse.matches)return;clearTimeout(t);if(!it.classList.contains('open')){closeAll(it);set(it,true);byHover=true}});
 it.addEventListener('mouseleave',function(){if(!desk.matches||!mouse.matches)return;t=setTimeout(function(){set(it,false);byHover=false},180)});
 it.addEventListener('focusout',function(e){if(desk.matches&&e.relatedTarget&&!it.contains(e.relatedTarget))set(it,false)});
});
burger.addEventListener('click',function(){menu(!h.classList.contains('sgm-open'))});
d.addEventListener('click',function(e){
 if(!h.contains(e.target)){if(desk.matches)closeAll();return}
 var a=e.target.closest('a[href]');if(!a)return;
 closeAll();menu(false);
 /* đang ở trang chủ mà bấm logo: cuộn lên đầu, không tải lại trang */
 if(a.classList.contains('sgm-logo')&&location.pathname==='/'&&a.host===location.host&&!e.metaKey&&!e.ctrlKey){e.preventDefault();window.scrollTo({top:0,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}
});
d.addEventListener('keydown',function(e){
 if(e.key!=='Escape')return;
 var o=h.querySelector('.sgm-item.open');
 if(o){set(o,false);o.querySelector('.sgm-top').focus()}
 else if(h.classList.contains('sgm-open')){menu(false);burger.focus()}
});
function reset(){closeAll();menu(false)}
if(desk.addEventListener)desk.addEventListener('change',reset);else if(desk.addListener)desk.addListener(reset);

/* đánh dấu mục của trang đang xem */
var here=(h.getAttribute('data-here')||location.pathname).replace(/index\.html$/,''),fixed=!!h.getAttribute('data-here');
[].forEach.call(nav.querySelectorAll('.sgm-panel a[href]'),function(a){
 if(a.hash||(!fixed&&a.host!==location.host))return;
 var p=a.pathname;if(p.length<2)return;
 if(p===here||(a.hasAttribute('data-prefix')&&here.indexOf(p)===0)){a.setAttribute('aria-current','page');var it=a.closest('.sgm-item');if(it)it.classList.add('here')}
});
})();
