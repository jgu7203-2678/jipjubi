const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
const categories=["청약 이야기","아파트 시세 토론","부동산 정책","자유 토론","지역별 부동산","질문과 답변"];
const blocked=["시발","씨발","ㅅㅂ","병신","븅신","개새끼","새끼","좆","지랄","꺼져","죽어","한남충","한녀충","맘충","틀딱","홍어","짱깨","쪽바리","느금마","니애미"];
function clean(v,max){return String(v??"").trim().slice(0,max)}
function hasAbuse(s){const t=String(s||"").toLowerCase().replace(/[\s*_~.!,?ㅋㅎㅠㅜ-]/g,"");return blocked.some(w=>t.includes(w))}
function hex(b){return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
async function hash(password,salt){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);return hex(await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:120000,hash:"SHA-256"},key,256))}
async function voterKey(request){const raw=(request.headers.get("CF-Connecting-IP")||"unknown")+"|"+(request.headers.get("User-Agent")||"");return hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw)))}
async function body(request){try{return await request.json()}catch{return {}}}
export async function onRequest({request,env}){
 if(!env.DB)return json({ok:false,error:"커뮤니티 데이터베이스가 아직 연결되지 않았습니다. Cloudflare D1 바인딩 DB 설정이 필요합니다."},503);
 const u=new URL(request.url),action=u.searchParams.get("action")||"list",id=clean(u.searchParams.get("id"),40);
 try{
  if(request.method==="GET"&&action==="list"){
   const category=clean(u.searchParams.get("category"),30),sort=u.searchParams.get("sort")==="popular"?"popular":"latest",q=clean(u.searchParams.get("q"),60);
   let sql="SELECT p.id,p.category,p.nickname,p.title,p.body,p.created_at,p.views,(SELECT COUNT(*) FROM community_comments c WHERE c.post_id=p.id) comments,(SELECT COUNT(*) FROM community_likes l WHERE l.post_id=p.id) likes FROM community_posts p WHERE p.hidden=0";
   const args=[];if(categories.includes(category)){sql+=" AND p.category=?";args.push(category)}if(q){sql+=" AND (p.title LIKE ? OR p.body LIKE ?)";args.push("%"+q+"%","%"+q+"%")}
   sql+=sort==="popular"?" ORDER BY likes DESC,comments DESC,p.created_at DESC":" ORDER BY p.created_at DESC";
   const rows=await env.DB.prepare(sql+" LIMIT 100").bind(...args).all();return json({ok:true,posts:rows.results||[]});
  }
  if(request.method==="GET"&&action==="detail"){
   if(!id)return json({ok:false,error:"게시글 번호가 필요합니다."},400);
   await env.DB.prepare("UPDATE community_posts SET views=views+1 WHERE id=? AND hidden=0").bind(id).run();
   const post=await env.DB.prepare("SELECT id,category,nickname,title,body,created_at,views FROM community_posts WHERE id=? AND hidden=0").bind(id).first();
   if(!post)return json({ok:false,error:"게시글을 찾을 수 없습니다."},404);
   const comments=await env.DB.prepare("SELECT id,nickname,body,created_at FROM community_comments WHERE post_id=? AND hidden=0 ORDER BY created_at ASC").bind(id).all();
   const likes=await env.DB.prepare("SELECT COUNT(*) n FROM community_likes WHERE post_id=?").bind(id).first();return json({ok:true,post,comments:comments.results||[],likes:likes?.n||0});
  }
  if(request.method==="POST"){
   const b=await body(request);
   if(action==="create"){
    const nickname=clean(b.nickname,20),title=clean(b.title,80),content=clean(b.body,5000),password=String(b.password||""),category=clean(b.category,30);
    if(nickname.length<2||title.length<4||content.length<10||password.length<8||!categories.includes(category))return json({ok:false,error:"닉네임 2자 이상, 제목 4자 이상, 내용 10자 이상, 비밀번호 8자 이상 입력해주세요."},400);
    if(hasAbuse(nickname+" "+title+" "+content))return json({ok:false,error:"욕설·비방·혐오 표현은 사용할 수 없습니다. 서로 존중하는 표현으로 수정해주세요."},400);
    const salt=crypto.randomUUID(),pw=await hash(password,salt),postId=crypto.randomUUID();
    await env.DB.prepare("INSERT INTO community_posts(id,category,nickname,title,body,password_salt,password_hash,created_at,views,hidden) VALUES(?,?,?,?,?,?,?,?,0,0)").bind(postId,category,nickname,title,content,salt,pw,new Date().toISOString()).run();
    return json({ok:true,id:postId});
   }
   if(action==="edit"){
    const postId=clean(b.id,40),password=String(b.password||""),title=clean(b.title,80),content=clean(b.body,5000),category=clean(b.category,30);
    if(title.length<4||content.length<10||!categories.includes(category))return json({ok:false,error:"제목·내용·게시판을 확인해주세요."},400);
    if(hasAbuse(title+" "+content))return json({ok:false,error:"욕설·비방 표현은 금지되어 있습니다. 내용을 수정해주세요."},400);
    const p=await env.DB.prepare("SELECT password_salt,password_hash FROM community_posts WHERE id=? AND hidden=0").bind(postId).first();
    if(!p||!password||await hash(password,p.password_salt)!==p.password_hash)return json({ok:false,error:"비밀번호가 일치하지 않습니다."},403);
    await env.DB.prepare("UPDATE community_posts SET category=?,title=?,body=? WHERE id=?").bind(category,title,content,postId).run();return json({ok:true});
   }
   if(action==="comment"){
    const postId=clean(b.id,40),nickname=clean(b.nickname,20),content=clean(b.body,1200),password=String(b.password||"");
    if(nickname.length<2||content.length<2||content.length>1200||password.length<8)return json({ok:false,error:"닉네임·댓글·8자 이상의 비밀번호를 확인해주세요."},400);
    if(hasAbuse(nickname+" "+content))return json({ok:false,error:"욕설·비방 표현은 금지되어 있습니다. 댓글을 수정해주세요."},400);
    const exists=await env.DB.prepare("SELECT id FROM community_posts WHERE id=? AND hidden=0").bind(postId).first();if(!exists)return json({ok:false,error:"게시글이 없습니다."},404);
    const salt=crypto.randomUUID(),pw=await hash(password,salt);await env.DB.prepare("INSERT INTO community_comments(id,post_id,nickname,body,password_salt,password_hash,created_at,hidden) VALUES(?,?,?,?,?,?,?,0)").bind(crypto.randomUUID(),postId,nickname,content,salt,pw,new Date().toISOString()).run();return json({ok:true});
   }
   if(action==="like"){
    const postId=clean(b.id,40),key=await voterKey(request);try{await env.DB.prepare("INSERT INTO community_likes(post_id,voter_key,created_at) VALUES(?,?,?)").bind(postId,key,new Date().toISOString()).run();return json({ok:true,liked:true})}catch{return json({ok:true,liked:false,message:"이미 공감한 게시글입니다."})}
   }
   if(action==="report"){
    const postId=clean(b.id,40),reason=clean(b.reason,300);if(!reason)return json({ok:false,error:"신고 사유를 입력해주세요."},400);
    await env.DB.prepare("INSERT INTO community_reports(id,post_id,reason,created_at,status) VALUES(?,?,?,?,?)").bind(crypto.randomUUID(),postId,reason,new Date().toISOString(),"접수").run();return json({ok:true});
   }
   if(action==="delete"){
    const postId=clean(b.id,40),password=String(b.password||""),admin=request.headers.get("Authorization")==="Bearer "+(env.ADMIN_TOKEN||"__disabled__");
    if(admin){await env.DB.prepare("UPDATE community_posts SET hidden=1 WHERE id=?").bind(postId).run();await env.DB.prepare("UPDATE community_comments SET hidden=1 WHERE post_id=?").bind(postId).run();return json({ok:true,admin:true})}
    const p=await env.DB.prepare("SELECT password_salt,password_hash FROM community_posts WHERE id=? AND hidden=0").bind(postId).first();if(!p||!password||await hash(password,p.password_salt)!==p.password_hash)return json({ok:false,error:"비밀번호가 일치하지 않습니다."},403);
    await env.DB.prepare("UPDATE community_posts SET hidden=1 WHERE id=?").bind(postId).run();await env.DB.prepare("UPDATE community_comments SET hidden=1 WHERE post_id=?").bind(postId).run();return json({ok:true});
   }
  }
  return json({ok:false,error:"지원하지 않는 요청입니다."},404);
 }catch(e){return json({ok:false,error:"커뮤니티 처리 중 오류가 발생했습니다.",detail:String(e?.message||e)},500)}
}