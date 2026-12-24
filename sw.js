const V='potato-1';
const FILES=['./','local.js','manifest.webmanifest','icon-180.png','icon-512.png',...['golos-text-latin-400','golos-text-cyrillic-400','golos-text-latin-600','golos-text-cyrillic-600','sofia-sans-extra-condensed-latin-800','sofia-sans-extra-condensed-cyrillic-800'].map(f=>`fonts/${f}-normal.woff2`)];
addEventListener('install',e=>{skipWaiting();e.waitUntil(caches.open(V).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))))});
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('potato-')&&x!=V).map(x=>caches.delete(x)))).then(()=>clients.claim())));
const photo=id=>new Promise(ok=>{const q=indexedDB.open('potato-local',1),no=()=>ok(new Response('',{status:404}));q.onupgradeneeded=()=>q.transaction.abort();q.onerror=no;
  q.onsuccess=()=>{const d=q.result,g=d.transaction('files').objectStore('files').get(id);g.onsuccess=()=>{d.close();g.result?ok(new Response(g.result,{headers:{'content-type':'image/jpeg'}})):no()};g.onerror=no}});
addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!='GET'||u.origin!=location.origin)return;
  const b=u.pathname.split('/_blob/')[1];if(b)return e.respondWith(photo(decodeURIComponent(b)));
  e.respondWith(caches.open(V).then(async c=>await c.match(e.request.mode=='navigate'?'./':e.request,{ignoreSearch:true})||fetch(e.request)))});
