const base="/";
const items=[
{id:"rau1",cat:"leaf",tag:"Rau củ",name:"Rau ăn lá & rau củ",img:"rau-xa-lach.jpg",desc:"Rau ăn lá và rau củ đặc trưng của vùng cao nguyên, từ các vườn sản xuất tại Xuân Trường.",link:"#co-so",action:"Tìm cơ sở sản xuất"},
{id:"rau2",cat:"leaf",tag:"Rau củ",name:"Rau nhà kính, thủy canh",img:"rau-thuy-canh.jpg",desc:"Các mô hình canh tác nhà kính, nhà màng và thủy canh tại vùng nông nghiệp Đà Lạt.",link:"#co-so",action:"Tìm cơ sở sản xuất"},
{id:"hong",cat:"fruit",tag:"Hồng & chế biến",name:"Hồng treo gió",img:"hong-1.jpg",desc:"Đặc sản mùa hồng của vùng Cầu Đất – Xuân Trường, treo trong gió lạnh cao nguyên.",link:"#co-so",action:"Tìm cơ sở sản xuất"},
{id:"dac-san",cat:"fruit",tag:"Hồng & chế biến",name:"Đặc sản chế biến",img:"hong-2.jpg",desc:"Trà thảo mộc, trái cây sấy, sữa chua sấy và các sản phẩm chế biến của hợp tác xã địa phương.",link:base+"htx-vuon-nha-da-lat/",action:"Xem sản phẩm Vườn Nhà"},
{id:"tra",cat:"tea",tag:"Cà phê & trà",name:"Trà Cầu Đất",img:"tra.jpg",desc:"Hương vị gắn với những đồi chè và lịch sử sở trà Cầu Đất từ năm 1927.",link:"#vung-dat",action:"Khám phá vùng đất"},
{id:"caphe",cat:"tea",tag:"Cà phê & trà",name:"Cà phê Arabica Cầu Đất",img:"ca-phe.jpg",desc:"Cà phê Moca Cầu Đất là sản vật gắn liền với vùng trồng cao nguyên mát lạnh.",link:"#co-so",action:"Xem cơ sở nổi bật"},
{id:"hoa",cat:"flower",tag:"Hoa & cây cảnh",name:"Hoa & cây cảnh nhà kính",img:"hoa-nha-kinh.jpg",desc:"Hoa lily, hoa cắt cành và cây cảnh trong mô hình nhà kính ứng dụng công nghệ.",link:"#co-so",action:"Tìm cơ sở sản xuất"},
{id:"tour",cat:"tour",tag:"Trải nghiệm",name:"Du lịch nông trại",img:"tour.jpg",desc:"Săn mây, tham quan vườn, thu hoạch rau và tìm hiểu quy trình chế biến nông sản.",link:"#tham-quan",action:"Xem tuyến tham quan"}
];
const experiences=[
{id:"may",name:"Săn mây đồi chè",img:"may-chieu.jpg",desc:"Bình minh giữa những đồi chè và biển mây dọc Quốc lộ 20.",extra:"Chiêm ngưỡng cảnh quan vùng Cầu Đất, tìm hiểu đồi chè và văn hóa nông nghiệp cao nguyên.",link:"#vung-dat",action:"Khám phá vùng đất"},
{id:"dao",name:"Mai anh đào trên đồi chè",img:"mai-anh-dao.jpg",desc:"Sắc hồng mai anh đào giữa những luống chè xanh.",extra:"Mùa hoa thay đổi theo thời tiết; theo dõi bản đồ mùa hoa để lựa chọn chuyến đi phù hợp.",link:"https://dalatmap.com/festivalhoamaianhdao",action:"Mở bản đồ mai anh đào"},
{id:"nong",name:"Một ngày làm nông",img:"tuoi-rau.jpg",desc:"Tham quan vườn rau và tìm hiểu quá trình trồng, thu hoạch.",extra:"Khám phá các chặng tham quan nhà vườn và quy trình chế biến tại HTX Vườn Nhà Đà Lạt.",link:base+"htx-vuon-nha-da-lat/tham-quan/",action:"Xem tuyến tham quan"},
{id:"vuon",name:"Mùa hồng cao nguyên",img:"vuon-hong.jpg",desc:"Tìm hiểu vườn hồng và đặc sản hồng treo gió.",extra:"Từ trái hồng chín đến những giàn hồng treo trong gió lạnh, khám phá nét đặc trưng mùa vụ địa phương.",link:"#nong-san",action:"Khám phá nông sản"}
];
const photos=[
["may-tren-cao.jpg","Biển mây nhìn từ trên cao"],["hong-3.jpg","Hồng treo gió trong nhà kính"],["thu-hoach.jpg","Thu hoạch xà lách"],["mai-anh-dao-2.jpg","Mai anh đào ở Xuân Trường"],["dong-goi.jpg","Sơ chế và đóng gói nông sản"],["hong-4.jpg","Chăm sóc giàn hồng treo gió"],["pho-may.jpg","Phố trong mây"],["nha-kinh.jpg","Thu hoạch rau trong nhà kính"],["vuon-hong-2.jpg","Vườn hồng chín"],["rau-la.jpg","Rau xanh Đà Lạt"],["hong-5.jpg","Giàn hồng treo gió"],["cai-xoan.jpg","Nông dân chăm vườn cải"],["hero.jpg","Hoàng hôn trên biển mây"]
];
const route=[
{title:"Nhà vườn",stops:["Nhà kính","Rau theo mùa","Thu hoạch","Người nông dân"]},
{title:"Nhà xưởng",stops:["Tiếp nhận","Sơ chế","Sấy thăng hoa","Đóng gói","Kiểm tra, mã QR"]},
{title:"Quầy đặc sản",stops:["Mua sắm"]}
];
const $=q=>document.querySelector(q),$$=q=>[...document.querySelectorAll(q)];let cat="all",query="",photoIndex=0,draft="",toastTimer;
function normalize(s){return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d")}
function renderProducts(){const shown=items.filter(x=>(cat==="all"||x.cat===cat)&&normalize(x.name+" "+x.tag+" "+x.desc).includes(normalize(query.trim())));$("#productGrid").innerHTML=shown.length?shown.map(x=>'<article class="product-card"><div class="product-photo"><img src="assets/xuantruong-v2/img/'+x.img+'" alt="'+x.name+'" loading="lazy"></div><div class="product-info"><span class="tag">'+x.tag+'</span><h3>'+x.name+'</h3><p>'+x.desc+'</p><button class="product-detail" data-detail="'+x.id+'">Xem chi tiết</button></div></article>').join(""):'<div class="empty">Không tìm thấy nhóm nông sản phù hợp.<br><button class="btn outline" id="reset" style="margin-top:15px">Xóa bộ lọc</button></div>';
 $$("[data-filter]").forEach(b=>{b.classList.toggle("active",b.dataset.filter===cat);b.setAttribute("aria-pressed",String(b.dataset.filter===cat))});
 $$("[data-detail]").forEach(b=>b.addEventListener("click",()=>detail(items.find(x=>x.id===b.dataset.detail))));
 $("#reset")?.addEventListener("click",()=>{cat="all";query="";$("#search").value="";renderProducts()});
}
function detail(item){if(!item)return;$("#detailContent").innerHTML='<img class="detail-img" src="assets/xuantruong-v2/img/'+item.img+'" alt="'+item.name+'"><div class="dialog-inner"><div class="tag">'+(item.tag||"Trải nghiệm")+'</div><h2>'+item.name+'</h2><p>'+item.desc+'</p>'+(item.extra?'<p>'+item.extra+'</p>':'')+'<p style="font-size:12px">Thông tin và ảnh giới thiệu được tham chiếu từ cổng nông sản Xuân Trường – Đà Lạt hiện tại.</p><div class="dialog-actions"><a class="btn solid" href="'+item.link+'">'+item.action+'</a><button class="btn outline" data-close="detailDialog">Đóng</button></div></div>';$("#detailContent").querySelector("[data-close]").onclick=()=>$("#detailDialog").close();$("#detailContent").querySelector("a").addEventListener("click",()=>$("#detailDialog").close());$("#detailDialog").showModal()}
function toast(msg){$("#toast").textContent=msg;$("#toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("#toast").classList.remove("show"),2600)}
function openPhoto(i){photoIndex=(i+photos.length)%photos.length;$("#galleryImage").src="assets/xuantruong-v2/img/"+photos[photoIndex][0];$("#galleryImage").alt=photos[photoIndex][1];$("#galleryCaption").textContent=photos[photoIndex][1]+" · "+(photoIndex+1)+"/"+photos.length;if(!$("#galleryDialog").open)$("#galleryDialog").showModal()}
function join(){ $("#joinDialog").showModal(); }
$$("[data-filter]").forEach(b=>b.addEventListener("click",()=>{cat=b.dataset.filter;renderProducts()}));
$$("[data-cat]").forEach(b=>b.addEventListener("click",()=>{cat=b.dataset.cat;query="";$("#search").value="";renderProducts();$("#nong-san").scrollIntoView({behavior:"smooth"})}));
$("#search").addEventListener("input",e=>{query=e.target.value;renderProducts()});$("#clear").addEventListener("click",()=>{query="";$("#search").value="";renderProducts()});
let n=0;$("#routeGroups").innerHTML=route.map(g=>'<div class="route-group"><h4>'+g.title+'</h4><div class="stops" style="--count:'+g.stops.length+'">'+g.stops.map(s=>{n++;return '<a class="stop" href="'+base+'htx-vuon-nha-da-lat/tham-quan/chang-'+n+'/" aria-label="Chặng '+n+': '+s+'"><b>'+n+'</b><span>'+s+'</span></a>'}).join("")+'</div></div>').join("");
$("#experienceGrid").innerHTML=experiences.map(e=>'<button class="experience-card" data-exp="'+e.id+'"><img src="assets/xuantruong-v2/img/'+e.img+'" alt="" loading="lazy"><div class="experience-text"><h3>'+e.name+'</h3><p>'+e.desc+'</p></div></button>').join("");$$("[data-exp]").forEach(b=>b.addEventListener("click",()=>detail(experiences.find(x=>x.id===b.dataset.exp))));
$("#galleryGrid").innerHTML=photos.slice(0,5).map((p,i)=>'<button data-photo="'+i+'" aria-label="Xem ảnh: '+p[1]+'"><img src="assets/xuantruong-v2/img/'+p[0]+'" alt="'+p[1]+'" loading="lazy"></button>').join("");$$("[data-photo]").forEach(b=>b.addEventListener("click",()=>openPhoto(Number(b.dataset.photo))));$("#openGallery").addEventListener("click",()=>openPhoto(0));$("#previousPhoto").addEventListener("click",()=>openPhoto(photoIndex-1));$("#nextPhoto").addEventListener("click",()=>openPhoto(photoIndex+1));
document.addEventListener("keydown",e=>{if($("#galleryDialog").open){if(e.key==="ArrowRight")openPhoto(photoIndex+1);if(e.key==="ArrowLeft")openPhoto(photoIndex-1)}});
["#joinTop","#joinProducer","#joinBottom"].forEach(s=>$(s).addEventListener("click",join));
$("#joinForm").addEventListener("submit",e=>{e.preventDefault();const data=Object.fromEntries(new FormData(e.target));draft="HỒ SƠ THAM GIA CỔNG NÔNG SẢN XUÂN TRƯỜNG – ĐÀ LẠT\nTên cơ sở: "+data.name+"\nĐịa chỉ: "+data.address+"\nLiên hệ: "+data.contact+"\nDanh mục sản phẩm: "+data.products+"\nHình ảnh sản phẩm và chứng nhận: bổ sung khi gửi hồ sơ.";try{localStorage.setItem("xuantruong-draft",draft)}catch{}$("#draftResult").hidden=false;toast("Đã chuẩn bị bản nháp trên thiết bị.")});
$("#copyDraft").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(draft);toast("Đã sao chép bản nháp")}catch{toast("Không thể sao chép tự động. Vui lòng thử lại.")}});
$$("[data-close]").forEach(b=>b.addEventListener("click",()=>document.getElementById(b.dataset.close).close()));
$$("dialog").forEach(d=>d.addEventListener("click",e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()}}));
$("#menu").addEventListener("click",()=>{const opened=$("#nav").classList.toggle("open");$("#menu").setAttribute("aria-expanded",String(opened));$("#menu").textContent=opened?"×":"☰"});
$$("#nav a").forEach(a=>a.addEventListener("click",()=>{$$("#nav a").forEach(x=>x.classList.toggle("active",x===a));$("#nav").classList.remove("open");$("#menu").setAttribute("aria-expanded","false");$("#menu").textContent="☰"}));
renderProducts();
