/* Sense Work trên máy chủ riêng: lớp thay thế window.claude bằng Firebase.
   Cung cấp đúng 3 thứ app dùng: db, user, downloads. Mã app (src/sense-work.html) giữ nguyên.
   Cấu hình nằm ở firebase-config.js (SW_FIREBASE_CONFIG, SW_OWNERS). */
(function(){
'use strict';
var V='10.12.2',BASE='https://www.gstatic.com/firebasejs/'+V+'/';
var CFG=window.SW_FIREBASE_CONFIG||null;
var OWNERS=(window.SW_OWNERS||[]).map(function(e){return String(e).trim().toLowerCase()});
var ROLES=[{k:'pending',n:'Chờ duyệt'},{k:'viewer',n:'Chỉ xem'},{k:'contributor',n:'Nhân viên (tạo, sửa việc)'},{k:'editor',n:'Quản lý (toàn quyền, xem tài chính)'},{k:'blocked',n:'Khóa tài khoản'}];
var ctxP=null,ctx=null;

/* ---------- giao diện cổng đăng nhập ---------- */
var st=document.createElement('style');
st.textContent='.swg{position:fixed;inset:0;z-index:200;display:grid;place-items:center;padding:24px;background:#0A1428;color:#F5F5F5;font:15px/1.5 Inter,system-ui,sans-serif}'+
'.swg-c{width:min(400px,100%);display:flex;flex-direction:column;gap:16px;align-items:center;text-align:center}'+
'.swg-logo{background:#fff;border-radius:14px;padding:12px 16px}.swg-logo img{display:block;width:200px;height:auto}'+
'.swg h1{font:700 22px/1.2 Montserrat,Inter,sans-serif;margin:4px 0 0}.swg p{margin:0;color:#C3CAD6}'+
'.swg button{height:46px;padding:0 20px;border-radius:10px;border:0;font:600 15px Inter,system-ui,sans-serif;cursor:pointer;display:inline-flex;align-items:center;gap:10px}'+
'.swg .gbtn{background:#fff;color:#0A1428}.swg .lnk{background:none;color:#22B14C;height:auto;padding:4px}'+
'.swg .err{color:#FF8A8A;font-size:13px}'+
'.swbar{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(92px + env(safe-area-inset-bottom,0px));z-index:70;display:flex;gap:10px;align-items:center;background:#0A1428;color:#fff;padding:8px 8px 8px 14px;border-radius:999px;box-shadow:0 8px 24px rgba(0,0,0,.25);font:500 13px Inter,system-ui,sans-serif;max-width:calc(100vw - 24px)}'+
'.swbar button{height:32px;border:0;border-radius:999px;padding:0 12px;background:#22B14C;color:#04140A;font-weight:600;cursor:pointer}'+
'@media(min-width:900px){.swbar{bottom:20px}}'+
'.swacc{display:flex;flex-direction:column;gap:2px}.swacc .row{display:grid;grid-template-columns:36px minmax(0,1fr) auto;gap:10px;align-items:center;padding:9px 0;border-top:1px solid var(--line)}'+
'.swacc .row:first-child{border-top:0}.swacc img,.swacc .ph{width:36px;height:36px;border-radius:50%;object-fit:cover;background:var(--sunken)}'+
'.swacc b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.swacc small{display:block;color:var(--fg-3);font-size:12px;overflow-wrap:anywhere}'+
'.swacc select{max-width:190px}.swsec{display:flex;flex-direction:column;gap:8px;border-top:1px solid var(--line);padding-top:12px}.swsec h3{font-size:13px;margin:0}'+
'@media(max-width:560px){.swacc .row{grid-template-columns:36px minmax(0,1fr)}.swacc select{grid-column:2;max-width:none}}';
document.head.appendChild(st);
var gateEl=null;
function logoSrc(){var i=document.querySelector('img.logo');return i?i.src:''}
function gate(title,text,actions,err){
  if(!gateEl){gateEl=document.createElement('div');gateEl.className='swg';gateEl.setAttribute('role','dialog');gateEl.setAttribute('aria-modal','true');document.body.appendChild(gateEl)}
  gateEl.textContent='';
  var c=el('div',{class:'swg-c'});
  var src=logoSrc();if(src)c.appendChild(el('div',{class:'swg-logo'},[el('img',{src:src,alt:'Sense Group'})]));
  c.appendChild(el('h1',{text:title}));if(text)c.appendChild(el('p',{text:text}));
  (actions||[]).forEach(function(a){c.appendChild(a)});
  if(err)c.appendChild(el('p',{class:'err',text:err}));
  gateEl.appendChild(c);
}
function hideGate(){if(gateEl){gateEl.remove();gateEl=null}}
function el(tag,p,kids){var e=document.createElement(tag);p=p||{};for(var k in p){if(k==='text')e.textContent=p[k];else if(k==='class')e.className=p[k];else if(k.slice(0,2)==='on')e.addEventListener(k.slice(2),p[k]);else e.setAttribute(k,p[k])}(kids||[]).forEach(function(x){if(x)e.appendChild(typeof x==='string'?document.createTextNode(x):x)});return e}
function btn(cls,text,on){return el('button',{type:'button',class:cls,text:text,onclick:on})}
function load(src){return new Promise(function(res,rej){var s=document.createElement('script');s.src=src;s.onload=res;s.onerror=function(){rej(new Error('Không tải được '+src))};document.head.appendChild(s)})}

/* ---------- khởi động ---------- */
function signIn(auth){
  var p=new firebase.auth.GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});
  return auth.signInWithPopup(p).catch(function(e){
    if(e&&(e.code==='auth/popup-blocked'||e.code==='auth/operation-not-supported-in-this-environment'))return auth.signInWithRedirect(p);
    if(e&&e.code==='auth/popup-closed-by-user')return;
    showLogin(auth,'Đăng nhập không thành công. '+(e&&e.code==='auth/unauthorized-domain'?'Tên miền này chưa được thêm trong Firebase.':'Hãy thử lại.'));
  });
}
function showLogin(auth,err){
  gate('Sense Work','Phần mềm quản lý nội bộ Sense Group. Đăng nhập bằng tài khoản Google của bạn để tiếp tục.',[btn('gbtn','Đăng nhập bằng Google',function(){signIn(auth)})],err);
}
async function boot(){
  if(!CFG||!CFG.apiKey){gate('Chưa cấu hình','Thiếu thông tin Firebase trong firebase-config.js.');throw new Error('no config')}
  gate('Sense Work','Đang tải…');
  await load(BASE+'firebase-app-compat.js');
  await Promise.all([load(BASE+'firebase-auth-compat.js'),load(BASE+'firebase-firestore-compat.js')]);
  firebase.initializeApp(CFG);
  var auth=firebase.auth(),fs=firebase.firestore();
  try{fs.settings({ignoreUndefinedProperties:true,merge:true})}catch(e){}
  try{await auth.getRedirectResult()}catch(e){}
  var user=await new Promise(function(res){auth.onAuthStateChanged(function(u){if(u)res(u);else showLogin(auth)})});
  gate('Sense Work','Đang kiểm tra quyền truy cập…');
  var email=(user.email||'').toLowerCase(),isOwner=!!user.emailVerified&&OWNERS.indexOf(email)>=0;
  var ref=fs.collection('roles').doc(user.uid);
  var prof={name:user.displayName||email,email:email,photo:user.photoURL||'',lastLogin:Date.now()};
  var snap=null;try{snap=await ref.get()}catch(e){}
  var role;
  if(snap&&snap.exists){role=snap.data().role;ref.update(prof).catch(function(){})}
  else{role=isOwner?'editor':'pending';try{await ref.set(Object.assign({role:role,createdAt:Date.now()},prof))}catch(e){}}
  if(isOwner)role='editor';
  ref.onSnapshot(function(s){var r=s.exists?s.data().role:null;if(!isOwner&&r&&r!==role)location.reload()},function(){});
  var out=function(){auth.signOut().then(function(){location.reload()})};
  if(role!=='viewer'&&role!=='contributor'&&role!=='editor'){
    gate(role==='blocked'?'Tài khoản đã bị khóa':'Đang chờ duyệt',
      role==='blocked'?'Tài khoản '+email+' không còn quyền vào Sense Work.':'Tài khoản '+email+' đã đăng ký. Khi quản lý duyệt, trang sẽ tự mở.',
      [btn('lnk','Đăng xuất, dùng tài khoản khác',out)]);
    await new Promise(function(){});
  }
  hideGate();
  ctx={auth:auth,fs:fs,u:user,role:role,isOwner:isOwner,email:email,signOut:out};
  if(role==='editor')watchPending();
  return ctx;
}

/* ---------- db: cùng giao diện với claude.use('db') ---------- */
function mapErr(e){var c=e&&e.code;return{code:c==='permission-denied'||c==='not-found'?'invalid_argument':c==='unavailable'?'unavailable':c==='resource-exhausted'?'quota_exceeded':'unknown',message:e&&e.message}}
function mkDb(fs){
  return{
    collection:function(c){return{onSnapshot:function(cb,eb){return fs.collection(c).onSnapshot(function(s){cb({docs:s.docs.map(function(d){return{id:d.id,data:function(){return d.data()}}})})},function(e){if(eb)eb(e&&e.code==='permission-denied'?{code:'revoked'}:mapErr(e))})}}},
    doc:function(p){var r=fs.doc(p);var w=function(pr){return pr.catch(function(e){throw mapErr(e)})};
      return{get:function(){return w(r.get().then(function(d){return{exists:d.exists,data:function(){return d.data()}}}))},set:function(v){return w(r.set(v))},update:function(v){return w(r.update(v))},delete:function(){return w(r.delete())}}}
  };
}
function mkUser(c){
  var cache={};
  return{
    me:async function(){return{id:c.u.uid,name:c.u.displayName||c.email,avatarUrl:c.u.photoURL||'',isOwner:c.isOwner}},
    canEdit:async function(){return c.role==='editor'},
    can:async function(s){return s==='data.write'?(c.role==='editor'||c.role==='contributor'):true},
    profiles:async function(ids){
      var out={};
      await Promise.all(ids.map(async function(id){
        if(!cache[id]){try{var d=await c.fs.collection('roles').doc(id).get();cache[id]=d.exists?d.data():{}}catch(e){cache[id]={}}}
        out[id]={name:cache[id].name||'Thành viên',avatarUrl:cache[id].photo||'',isMe:id===c.u.uid};
      }));
      return out;
    }
  };
}
var dl={save:async function(o){
  var b=new Blob([o.data],{type:/\.json$/.test(o.filename)?'application/json':'text/csv;charset=utf-8'}),u=URL.createObjectURL(b);
  var a=el('a',{href:u,download:o.filename});document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(u)},4000);
}};

/* ---------- quản lý tài khoản (mở từ mục Nhân sự) ---------- */
var bar=null;
function watchPending(){
  ctx.fs.collection('roles').where('role','==','pending').onSnapshot(function(s){
    if(!s.size){if(bar){bar.remove();bar=null}return}
    if(!bar){bar=el('div',{class:'swbar',role:'status'});document.body.appendChild(bar)}
    bar.textContent='';bar.appendChild(el('span',{text:s.size+' tài khoản đang chờ duyệt'}));bar.appendChild(btn('','Duyệt',openAccounts));
  },function(){});
}
function modal(title,body){
  var host=document.getElementById('modalHost')||document.body;host.textContent='';
  var close=function(){host.textContent='';if(unsub)unsub()};var unsub=null;
  var m=el('div',{class:'modal wide',role:'dialog','aria-modal':'true','aria-label':title},[
    el('div',{class:'m-head'},[el('h2',{text:title}),el('button',{type:'button',class:'ibtn','aria-label':'Đóng',text:'✕',onclick:close})]),body]);
  host.appendChild(el('div',{class:'m-wrap'},[el('div',{class:'scrim',onclick:close}),m]));
  return{close:close,set:function(f){unsub=f}};
}
function openAccounts(){
  if(!ctx)return;
  var body=el('div',{class:'mform'});
  body.appendChild(el('div',{class:'swacc'},[el('div',{class:'row'},[ctx.u.photoURL?el('img',{src:ctx.u.photoURL,alt:''}):el('span',{class:'ph'}),
    el('div',{},[el('b',{text:ctx.u.displayName||ctx.email}),el('small',{text:ctx.email+' · '+(ctx.isOwner?'Chủ sở hữu':(ROLES.filter(function(r){return r.k===ctx.role})[0]||{}).n)})]),
    btn('btn sm','Đăng xuất',ctx.signOut)])]));
  var h=modal('Tài khoản và phân quyền',body);
  if(ctx.role!=='editor')return;
  var list=el('div',{class:'swacc'});
  body.appendChild(el('div',{class:'swsec'},[el('h3',{text:'Tài khoản đã đăng nhập Sense Work'}),
    el('p',{class:'muted',style:'font-size:12px',text:'Nhân viên: tạo và sửa công việc, thêm khách hàng. Quản lý: thêm cả nhân sự, dự án, hợp đồng và sổ thu chi.'}),list]));
  h.set(ctx.fs.collection('roles').onSnapshot(function(s){
    var rows=s.docs.map(function(d){return Object.assign({id:d.id},d.data())}).sort(function(a,b){return(a.role==='pending'?0:1)-(b.role==='pending'?0:1)||(b.lastLogin||0)-(a.lastLogin||0)});
    list.textContent='';
    rows.forEach(function(r){
      var own=OWNERS.indexOf((r.email||'').toLowerCase())>=0;
      var sel=el('select',{class:'inp','aria-label':'Quyền của '+(r.name||r.email)});
      ROLES.forEach(function(o){var op=el('option',{value:o.k,text:o.n});if(o.k===r.role)op.selected=true;sel.appendChild(op)});
      if(own||r.id===ctx.u.uid)sel.disabled=true;
      sel.addEventListener('change',function(){ctx.fs.collection('roles').doc(r.id).update({role:sel.value,roleBy:ctx.email,roleAt:Date.now()}).catch(function(){alertBox('Không đổi được quyền.')})});
      list.appendChild(el('div',{class:'row'},[r.photo?el('img',{src:r.photo,alt:''}):el('span',{class:'ph'}),
        el('div',{},[el('b',{text:r.name||r.email||'Tài khoản'}),el('small',{text:(r.email||'')+(own?' · Chủ sở hữu':'')+(r.role==='pending'?' · mới đăng ký':'')})]),sel]));
    });
  },function(){}));
  if(!ctx.isOwner)return;
  var msg=el('p',{class:'muted',style:'font-size:12px'});
  var file=el('input',{type:'file',accept:'application/json,.json',class:'inp',style:'padding:6px','aria-label':'Tệp dữ liệu'});
  body.appendChild(el('div',{class:'swsec'},[el('h3',{text:'Sao lưu và chuyển dữ liệu'}),
    el('p',{class:'muted',style:'font-size:12px',text:'Nhập tệp JSON xuất từ bản trên Claude, hoặc tải bản sao lưu toàn bộ dữ liệu hiện có.'}),
    el('div',{class:'mact',style:'justify-content:flex-start'},[file,btn('btn sm primary','Nhập dữ liệu',function(){importJson(file,msg)}),btn('btn sm','Tải bản sao lưu',function(){backup(msg)})]),msg]));
}
function alertBox(t){var x=document.getElementById('toasts');if(!x)return;var d=el('div',{class:'toast err',role:'status',text:t});x.appendChild(d);setTimeout(function(){d.remove()},5000)}
var COLS=['tasks','projects','members','visitors','customers','contracts','transactions','personal'];
async function importJson(file,msg){
  var f=file.files&&file.files[0];if(!f){msg.textContent='Chọn tệp JSON trước.';return}
  var data;try{data=JSON.parse(await f.text())}catch(e){msg.textContent='Tệp không đúng định dạng JSON.';return}
  var src=data.collections||data,n=0,ops=[];
  COLS.forEach(function(c){(src[c]||[]).forEach(function(d){if(d&&d.id){var v=Object.assign({},d);delete v.id;ops.push([c,String(d.id),v])}})});
  if(!ops.length){msg.textContent='Không tìm thấy dữ liệu trong tệp.';return}
  msg.textContent='Đang nhập '+ops.length+' mục…';
  try{
    for(var i=0;i<ops.length;i+=400){var b=ctx.fs.batch();ops.slice(i,i+400).forEach(function(o){b.set(ctx.fs.collection(o[0]).doc(o[1]),o[2])});await b.commit();n+=Math.min(400,ops.length-i);msg.textContent='Đã nhập '+n+'/'+ops.length+' mục…'}
    msg.textContent='Đã nhập xong '+n+' mục. Dữ liệu hiện ngay trên các trang.';
  }catch(e){msg.textContent='Nhập dở dang ('+n+'/'+ops.length+'). Lỗi: '+(e&&e.code||'không rõ')+'. Có thể nhập lại, mục trùng sẽ được ghi đè.'}
}
async function backup(msg){
  msg.textContent='Đang gom dữ liệu…';
  try{var out={exportedAt:new Date().toISOString(),collections:{}};
    for(var i=0;i<COLS.length;i++){var s=await ctx.fs.collection(COLS[i]).get();out.collections[COLS[i]]=s.docs.map(function(d){return Object.assign({id:d.id},d.data())})}
    await dl.save({filename:'sense-work-sao-luu-'+new Date().toISOString().slice(0,10)+'.json',data:JSON.stringify(out)});msg.textContent='Đã tải bản sao lưu.';
  }catch(e){msg.textContent='Không sao lưu được: '+(e&&e.code||'lỗi không rõ')}
}

window.swAccounts={open:openAccounts};
window.claude={use:function(name){
  if(!ctxP)ctxP=boot();
  return ctxP.then(function(c){
    if(name==='db')return c.db||(c.db=mkDb(c.fs));
    if(name==='user')return c.user||(c.user=mkUser(c));
    if(name==='downloads')return dl;
    return null;
  });
}};
})();
