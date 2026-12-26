(function(){
var X=window.XT, P={}, markers={}, on={}, route=null, line=null;
X.places.forEach(function(p){P[p.id]=p});
Object.keys(X.cats).forEach(function(k){on[k]=true});
function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}

var map=L.map("map",{zoomControl:true,scrollWheelZoom:true}).setView([11.915,108.53],12);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);

function icon(p,num){
  var c=X.cats[p.cat];
  return L.divIcon({className:"",iconSize:p.main?[40,40]:[30,30],iconAnchor:p.main?[6,40]:[4,30],popupAnchor:[12,-28],
    html:'<div class="pin'+(p.main?' big':'')+'" style="background:'+(p.main?'#c36c36':c.color)+'"><span>'+(num!=null?num:(p.main?'★':c.icon))+'</span></div>'});
}
function routesOf(id){return X.routes.filter(function(r){return r.stops.some(function(s){return s.p===id})}).map(function(r){return r.id})}
function popup(p){
  var c=X.cats[p.cat], rs=routesOf(p.id);
  return '<div class="pp"><div class="c" style="color:'+c.color+'">'+c.icon+' '+esc(c.name)+'</div><h3>'+esc(p.name)+'</h3>'+
    (p.approx?'<span class="ap">Vị trí gần đúng – nên gọi hoặc hỏi đường trước</span>':'')+
    '<p>'+esc(p.desc)+'</p>'+
    (p.addr?'<p class="m">📍 '+esc(p.addr)+'</p>':'')+
    (p.hours?'<p class="m">🕒 '+esc(p.hours)+'</p>':'')+
    (rs.length?'<p class="m">Có trong tuyến: '+rs.map(function(n){return '<a href="?tuyen='+n+'">'+n+'</a>'}).join(", ")+'</p>':'')+
    '<div class="acts"><a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination='+p.lat+','+p.lng+'">Chỉ đường</a>'+
    (p.phone?'<a class="o" href="tel:'+p.phone+'">Gọi '+esc(p.phone)+'</a>':'')+
    (p.link?'<a class="o" href="'+p.link+'"'+(/^http/.test(p.link)?' target="_blank" rel="noopener"':'')+'>Xem thêm</a>':'')+'</div></div>';
}
X.places.forEach(function(p){
  markers[p.id]=L.marker([p.lat,p.lng],{icon:icon(p),title:p.name,zIndexOffset:p.main?1000:0}).bindPopup(popup(p));
});

/* bộ lọc loại */
var cats=document.getElementById("cats");
cats.innerHTML=Object.keys(X.cats).map(function(k){var c=X.cats[k];return '<button data-k="'+k+'"><i style="background:'+c.color+'"></i>'+c.name+'</button>'}).join("");
cats.onclick=function(e){var b=e.target.closest("button");if(!b)return;var k=b.dataset.k;on[k]=!on[k];b.classList.toggle("off",!on[k]);draw(false)};

/* chọn tuyến */
var rsel=document.getElementById("rsel"), rinfo=document.getElementById("rinfo");
X.routes.forEach(function(r){var o=document.createElement("option");o.value=r.id;o.textContent="Tuyến "+r.id+": "+r.name;rsel.appendChild(o)});
rsel.onchange=function(){setRoute(rsel.value?+rsel.value:null,true)};

function setRoute(id,fit){
  route=id?X.routes.filter(function(r){return r.id===id})[0]:null;
  rsel.value=route?route.id:"";
  var u=new URL(location.href);u.searchParams.delete("diem");if(route)u.searchParams.set("tuyen",route.id);else u.searchParams.delete("tuyen");history.replaceState(null,"",u);
  rinfo.innerHTML=route?'<div class="route-info"><b>'+route.name+'</b><br>'+route.intro+'<br><small>👥 '+route.who+' · 🗓 '+route.season+'</small><br><a href="/trai-nghiem/tuyen-'+route.id+'/">Xem trang riêng của tuyến →</a></div>':"";
  draw(fit);
}

function draw(fit){
  var list=document.getElementById("plist"), html="", shown=[];
  Object.keys(markers).forEach(function(id){map.removeLayer(markers[id])});
  if(line){map.removeLayer(line);line=null}
  if(route){
    var seen={},n=0,pts=[];
    route.stops.forEach(function(s){
      if(!s.p){html+='<li style="cursor:default"><span class="dot" style="background:#b9c7bb">•</span><div><span class="t">'+s.t+'</span><small style="display:block">'+esc(s.a)+'</small></div></li>';return}
      var p=P[s.p];
      if(!seen[p.id]){seen[p.id]=++n;markers[p.id].setIcon(icon(p,n)).addTo(map);shown.push(p)}
      pts.push([p.lat,p.lng]);
      html+='<li data-id="'+p.id+'"><span class="dot" style="background:'+(p.main?'#c36c36':X.cats[p.cat].color)+'">'+seen[p.id]+'</span><div><span class="t">'+s.t+'</span><b>'+esc(p.name)+'</b><small>'+esc(s.a)+'</small></div></li>';
    });
    if(pts.length>1)line=L.polyline(pts,{color:"#c36c36",weight:3,opacity:.75,dashArray:"6 8"}).addTo(map);
  } else {
    X.places.forEach(function(p){
      if(!on[p.cat])return;
      markers[p.id].setIcon(icon(p)).addTo(map);shown.push(p);
      var c=X.cats[p.cat];
      html+='<li data-id="'+p.id+'"><span class="dot" style="background:'+(p.main?'#c36c36':c.color)+'">'+(p.main?'★':c.icon)+'</span><div><b>'+esc(p.name)+'</b><small>'+esc(c.name)+(p.approx?' · vị trí gần đúng':'')+(p.hours?' · '+esc(p.hours):'')+'</small></div></li>';
    });
  }
  list.innerHTML=html;
  if(fit&&shown.length){map.fitBounds(L.latLngBounds(shown.map(function(p){return[p.lat,p.lng]})).pad(.15),{maxZoom:15})}
}
document.getElementById("plist").onclick=function(e){
  var li=e.target.closest("li[data-id]");if(!li)return;var p=P[li.dataset.id];
  document.querySelectorAll("#plist li").forEach(function(x){x.classList.toggle("sel",x===li)});
  map.setView([p.lat,p.lng],Math.max(map.getZoom(),15));markers[p.id].openPopup();
  if(window.innerWidth<900)document.getElementById("map").scrollIntoView({behavior:"smooth"});
};

var q=new URLSearchParams(location.search), t=+q.get("tuyen"), d=q.get("diem");
if(t)setRoute(t,true); else draw(true);
if(d&&P[d]){var p=P[d];if(!markers[p.id]._map)markers[p.id].addTo(map);map.setView([p.lat,p.lng],15);markers[p.id].openPopup()}
})();
