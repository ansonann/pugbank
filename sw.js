// Bump the revision when changing the shell. Never store authentication or API responses.
const scope = self.registration.scope;
const prefix = 'pug-bank-vinyl:' + scope + ':';
const revision = prefix + '20261218-1';
const url = path => new URL(path, scope).href;
const entry = url('index.html');
const assets = ['index.html','app.css','mobile.css','manifest.json','config.js','deps.js',
  'cloud.js','mobile.js','icon-192.png','icon-512.png','apple-touch-icon.png'].map(url);
self.addEventListener('install', event => {
  event.waitUntil((async()=>{
    const cache = await caches.open(revision);
    await cache.addAll(assets.map(path=>new Request(path,{cache:'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async()=>{
    for(const name of await caches.keys()){
      if(name.startsWith(prefix) && name!==revision) await caches.delete(name);
      if(name==='pug-bank-vinyl-v6'){
        const old=await caches.open(name);
        for(const req of await old.keys())if(req.url.startsWith(scope))await old.delete(req);
      }
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||!req.url.startsWith(scope))return;
  const path=new URL(req.url);path.search='';path.hash='';
  const isPage=req.mode==='navigate' && [scope,entry].includes(path.href);
  const key=isPage?entry:path.href;
  if(!assets.includes(key))return;
  event.respondWith((async()=>{
    const cache=await caches.open(revision);
    const previous=await cache.match(key);
    if(previous && !isPage && !key.endsWith('/config.js'))return previous;
    try {
      const res=await fetch(req,{cache:'no-cache'});
      if(!res.ok || res.redirected)return previous || res;
      if(!req.url.includes('?'))await cache.put(key,res.clone()).catch(()=>{});
      return res;
    }catch{
      return previous || new Response('目前離線，請重新連線後再開啟小巴銀行。',{status:503,headers:{'Content-Type':'text/plain;charset=utf-8'}});
    }
  })());
});
