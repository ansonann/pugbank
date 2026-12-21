// Bump the revision when changing the shell. Never store authentication or API responses.
const scope = self.registration.scope;
const prefix = 'pug-bank-vinyl:' + scope + ':';
const revision = prefix + '20261221-shiba-6';
const url = path => new URL(path, scope).href;
const entry = url('index.html');
const assets = ['index.html','app.css','mobile-v2.css','manifest.json','config.js','deps.js',
  'cloud.js','mobile-v6.js','pair.js','shiba-v6.js','glass-v6.js','voices.js','bank-v6.css','shiba.css','scene-v6.js','vendor/three.min.js','icon-192.png','icon-512.png','apple-touch-icon.png'].map(url);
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

self.addEventListener('push',event=>{
 event.waitUntil((async()=>{
   let info={};
   try{info=event.data.json()||{}}catch{}
   const tab=['home','award','coupons','tracks','food','diary','pet'].includes(info.tab)?info.tab:'home';
   const isCall=info.kind==='call' || (typeof info.title==='string' && info.title.includes('呼叫'));
   await self.registration.showNotification(info.title||'小巴銀行',{
     body:info.body||'你有一則新通知，點開查看。',icon:url('icon-192.png'),
     badge:url('icon-192.png'),
     tag:isCall?'pug-call':tab==='pet'?'pug-fed-reminder':'pug-'+(info.id||Date.now()),
     data:{tab,id:info.id,kind:info.kind||''},
     vibrate:isCall?[220,100,220,100,350]:[140,60,140],
     lang:'zh-Hant-TW',
     renotify:isCall,
     requireInteraction:isCall
   });
   const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
   for(const win of windows)if(win.url.startsWith(scope))win.postMessage({kind:'alert-arrived',tab,alert:{id:info.id}});
 })())
});
self.addEventListener('notificationclick',event=>{
 const data=event.notification.data||{};
 const tab=['home','award','coupons','tracks','food','diary','pet'].includes(data.tab)?data.tab:'home';
 event.notification.close();
 event.waitUntil((async()=>{
   const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
   const win=windows.find(w=>w.url.startsWith(scope));
   if(win){
     await win.focus();
     win.postMessage({kind:'alert-open',tab,id:data.id});
   }else await self.clients.openWindow(url('./?alert='+tab+(data.id?'&notice='+encodeURIComponent(data.id):'')));
 })())
});
