/* Хранение на телефоне (IndexedDB), чтение фото через Claude API и резервная копия.
   Даёт странице тот же набор функций (db, assets, sample, downloads), что был на claude.ai. */
{
const open=new Promise((ok,no)=>{const q=indexedDB.open('potato-local',1);
  q.onupgradeneeded=()=>{const d=q.result.createObjectStore('docs');q.result.createObjectStore('files');
    [['places/garage','Гараж',1],['places/hangar','Ангар',2],['places/flower','Цветочный',3],['kinds/food','На еду',1],['kinds/seed','Семенная',2],['kinds/green','Зелёная',3]].forEach(([p,name,order])=>d.put({name,order},p))};
  q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
const fail=e=>({code:e?.name=='QuotaExceededError'?'quota_exceeded':'unavailable',message:String(e)});
const tx=(st,mode,f)=>open.then(d=>new Promise((ok,no)=>{const t=d.transaction(st,mode),q=f(t.objectStore(st));t.oncomplete=()=>ok(q?.result);t.onerror=t.onabort=()=>no(fail(t.error))}));
const pairs=st=>open.then(d=>new Promise((ok,no)=>{const r=[],q=d.transaction(st).objectStore(st).openCursor();q.onsuccess=()=>{const c=q.result;if(c){r.push([c.key,c.value]);c.continue()}else ok(r)};q.onerror=()=>no(fail(q.error))}));

const subs={};
async function fire(c){if(!subs[c])return;const all=await pairs('docs');
  subs[c]({metadata:{fromCache:false},docs:all.filter(([k])=>k.startsWith(c+'/')).map(([k,v])=>({id:k.slice(c.length+1),data:()=>v}))})}
const db={doc:p=>({set:d=>tx('docs','readwrite',s=>s.put(d,p)).then(()=>fire(p.split('/')[0])),delete:()=>tx('docs','readwrite',s=>s.delete(p)).then(()=>fire(p.split('/')[0]))}),
  collection:c=>({onSnapshot(next,err){subs[c]=next;fire(c).catch(err)}})};
const assets={async upload(b){const id=crypto.randomUUID();await tx('files','readwrite',s=>s.put(b,id)).catch(e=>{throw e});return{id}},delete:id=>tx('files','readwrite',s=>s.delete(id))};

/* Чтение надписи */
const KEY='potato-key',key=()=>{try{return localStorage.getItem(KEY)||''}catch{return ''}};
const b64=buf=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.slice(r.result.indexOf(',')+1));r.onerror=no;r.readAsDataURL(new Blob([buf]))});
const orNull=t=>({anyOf:[{type:t},{type:'null'}]});
const schema={type:'object',additionalProperties:false,required:['text','sort','year','kind','number','unsure'],properties:{text:orNull('string'),sort:orNull('string'),year:orNull('integer'),kind:orNull('string'),number:orNull('integer'),unsure:{type:'array',items:{type:'string',enum:['sort','year','kind']}}}};
const sample={limits:async()=>({images:{}}),async json(prompt,{images,signal}){
  const k=key();if(!k)throw{code:'no_key'};
  let r,d;
  try{r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',signal,headers:{'content-type':'application/json','x-api-key':k,'anthropic-version':'2026-10-21','anthropic-dangerous-direct-browser-access':'true'},
    body:JSON.stringify({model:'claude-opus-5-6',max_tokens:8000,output_config:{effort:'medium',format:{type:'json_schema',schema}},
      messages:[{role:'user',content:[{type:'image',source:{type:'base64',media_type:'image/jpeg',data:await b64(await images[0].arrayBuffer())}},{type:'text',text:prompt}]}]})});
    d=await r.json().catch(()=>({}))}
  catch(e){throw{code:e?.name=='AbortError'?'cancelled':'network'}}
  if(!r.ok){const m=d.error?.message||'';throw{code:r.status==401?'bad_key':r.status==403?'forbidden':r.status==429?'rate_limited':/credit|billing/i.test(m)||r.status==402?'no_money':'upstream_error',message:m}}
  if(d.stop_reason!='end_turn')throw{code:'upstream_error',message:d.stop_reason};
  try{return JSON.parse(d.content.filter(c=>c.type=='text').map(c=>c.text).join(''))}catch{throw{code:'invalid_json'}}}};

/* Файлы: на айфоне через «Поделиться», в остальных браузерах обычной загрузкой */
const downloads={async save({filename,data}){const f=new File([data],filename,{type:data.type});
  if(/iPhone|iPad|Android/.test(navigator.userAgent)&&navigator.canShare?.({files:[f]})){try{await navigator.share({files:[f]})}catch(e){if(e.name!='AbortError')throw e}return}
  const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}};

window.potato={
  key,setKey(v){v=v.trim();if(v)localStorage.setItem(KEY,v);else localStorage.removeItem(KEY)},
  // Копия: по одной записи JSON на строку, ключ API в неё не попадает
  async backup(){const out=['{"potato":1}\n'];for(const[k,v]of await pairs('docs'))out.push(JSON.stringify({d:k,v})+'\n');
    for(const k of await tx('files','readonly',s=>s.getAllKeys())){const f=await tx('files','readonly',s=>s.get(k));if(f)out.push(new Blob([JSON.stringify({f:k,v:await b64(f)})+'\n']))}
    return new Blob(out,{type:'application/json'})},
  async restore(file){const lines=(await file.text()).split('\n').filter(Boolean);let head;try{head=JSON.parse(lines.shift())}catch{}
    if(head?.potato!==1)throw Error('format');
    const rows=lines.map(l=>JSON.parse(l)),have=new Map(await pairs('docs'));let n=0;
    if(rows.some(r=>r.d?!/^(bags|places|kinds)\/[\w-]+$/.test(r.d)||typeof r.v!='object'||!r.v:typeof r.f!='string'||typeof r.v!='string'))throw Error('format');
    for(const r of rows.filter(r=>r.f))await tx('files','readwrite',s=>s.put(Uint8Array.from(atob(r.v),c=>c.charCodeAt(0)).buffer,r.f));
    for(const r of rows.filter(r=>r.d)){const old=have.get(r.d);if(old&&!(r.v.changed>old.changed))continue;await tx('docs','readwrite',s=>s.put(r.v,r.d));if(r.d.startsWith('bags/'))n++}
    for(const c of Object.keys(subs))await fire(c);return n}};
window.claude={use:async n=>({db,assets,sample,downloads})[n]??null};
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
navigator.storage?.persist?.().catch(()=>{});
}
