'use strict';
const el = id => document.getElementById(id);
const storage = {
  get(key) {try{return localStorage.getItem(key)}catch{return null}},
  set(key,value){try{localStorage.setItem(key,value);return true}catch{return false}}
};
const standalone = matchMedia('(display-mode: standalone)');
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints>1);
const android = /Android/.test(navigator.userAgent);
let promptEvent, installed=false;
function installOptions(){
  const hide=installed || standalone.matches || navigator.standalone===true || IS_DEMO;
  document.querySelectorAll('[data-install]').forEach(btn=>btn.classList.toggle('hidden',hide));
  el('pwaInstallBanner').classList.toggle('hidden',hide || storage.get('pug_pwa_banner_dismissed')==='1');
  el('installNow').classList.toggle('hidden',!promptEvent);
  if(hide && el('installDialog').open) el('installDialog').close();
}
window.addEventListener('beforeinstallprompt',e=>{
  e.preventDefault(); promptEvent=e; installOptions();
});
window.addEventListener('appinstalled',()=>{
  installed=true; promptEvent=null; installOptions(); showToast('已加入主畫面，點小巴銀行圖示即可開啟');
});
standalone.addEventListener?.('change',installOptions);
function dismissInstallBanner(){
  storage.set('pug_pwa_banner_dismissed','1');
  el('pwaInstallBanner').classList.add('hidden');
}
function showInstall(){
  const steps = ios ? ['用 Safari 開啟這一頁，點「分享」。若工具列沒顯示，先點「頁面選單」。','選「加入主畫面」，若看到「打開為網頁 App」選項，請開啟。','點「加入」或「新增」，再從主畫面點小巴銀行圖示登入。'] :
    android ? ['在 Chrome 開啟這一頁，點右上角的「⋮」。','選「安裝並建立捷徑」或「加入主畫面」，再選「安裝」。','從主畫面點小巴銀行圖示登入。'] :
    ['在手機用 Safari 或 Chrome 開啟這個網址。','iPhone 請點「分享」→「加入主畫面」，開啟網頁 App 選項後新增。','Android 請點「⋮」→「加入主畫面」→「安裝」。'];
  el('installSteps').replaceChildren(...steps.map(txt=>{ const li=document.createElement('li'); li.textContent=txt; return li }));
  const d=el('installDialog');
  if(d.showModal) d.showModal(); else alert(steps.join('\n'));
}
async function installNow(){
  if(!promptEvent) return;
  const p=promptEvent; promptEvent=null;
  try{
    await p.prompt();
    if((await p.userChoice).outcome==='accepted'){el('installDialog').close(); dismissInstallBanner()}
  } catch {showToast('請改用瀏覽器選單安裝')}
  finally {el('installNow').classList.add('hidden')}
}

let currentUser=null, liveChannel=null, subscribed=false, syncing=null, syncPending=false, trackPending=false;
let refreshTimer, authEpoch=0, saving=false;
function setStatus(text,ok=false){
  const badge=el('connectionBadge');
  badge.lastElementChild.textContent=text;
  badge.firstElementChild.style.backgroundColor=ok?'#34d399':'#fbbf24';
}
function bootError(text){
  el('bootScreen').classList.remove('hidden');
  el('bootMessage').textContent=text;
  el('retry').classList.remove('hidden');
  el('bootLogout').classList.toggle('hidden',!sb || !currentUser);
}
function resetUI(){
  releaseArtwork();
  ++authEpoch;
  currentUser=null;
  if(liveChannel) sb.removeChannel(liveChannel).catch(()=>{});
  liveChannel=null; subscribed=false; syncing=null; syncPending=trackPending=false;
  clearTimeout(refreshTimer); clearTimeout(window._toastTimer);
  el('toast').classList.add('opacity-0');
  closeCeremonyOnly();
  document.querySelectorAll('[id$=Modal],#appShell,#bootScreen').forEach(m=>m.classList.add('hidden'));
  document.querySelectorAll('input,textarea').forEach(input=>{if(input.type!=='number') input.value=''});
  el('loginError').textContent='';
  el('lightboxImg').removeAttribute('src'); el('memoryPhotoPreview').removeAttribute('src');
  el('polaroidWall').replaceChildren();
  pendingPhotoData=''; activeMemoryTrackId=null; ++photoToken;
  currentCategory='全部'; currentStatusFilter='all'; trackVisibleLimit=20;
  state.tracks=[]; state.invitations=[]; state.coupons=[]; state.transactions=[];
  setTrackViewMode('list'); switchTab('home');
  el('vinylCard3D').classList.remove('is-flipped');
  el('vinylCard3D').setAttribute('aria-label','查看卡片背面');
  for(const id of ['tracksList','txList','ownedCouponsList','homeInvitationsBox','tracksInvitationsBox','lightboxNote','lightboxTitle','memoryTrackTitle'])el(id).replaceChildren();
   showLoginScreen();
}
async function handleLogout(){
  if(IS_DEMO){ location.reload();return }
  if(saving) return showToast('資料處理中，請稍候再登出');
  try {
    const {error}=await sb.auth.signOut({scope:'local'});
    if(error) throw error;
    if(currentUser) resetUI();
    showToast('此裝置已登出');
  }catch { showToast('登出未完成，請確認網路後重試') }
}
async function fetchAllData(userId,withTracks=true){
  const results=await Promise.all([
    sb.from('profiles').select('*'),
    sb.from('bank_state').select('*').eq('id',1).single(),
    withTracks?sb.from('bucket_items').select('*').order('id',{ascending:true}):null,
    sb.from('date_invitations').select('*').order('created_at',{ascending:false}).limit(100),
    sb.from('transactions').select('*').order('created_at',{ascending:false}).limit(15),
    sb.from('coupons').select('*').order('created_at',{ascending:false})
  ]);
  if(currentUser!==userId) return;
  const failed=results.find(r=>r?.error);
  if(failed) throw new Error('讀取失敗，請檢查網路與資料庫設定。');
  const [profiles,bank,tracks,inv,tx,cpn]=results;
  const me=profiles.data.find(p=>p.id===userId);
  if(!me || !profiles.data.some(p=>p.role==='fox') || !profiles.data.some(p=>p.role==='husky'))
    throw new Error('找不到雙人身分，請確認兩個帳號都已綁定。');
  myRole=me.role;
  state.profiles=Object.fromEntries(profiles.data.map(p=>[p.role,p]));
  state.bank=bank.data;
  if(tracks) state.tracks=tracks.data.map(t=>({...t,photo_data:/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/]+=*$/i.test(t.photo_data||'') ? t.photo_data:''}));
  state.invitations=inv.data;state.transactions=tx.data;state.coupons=cpn.data;
}
function requestRefresh(withTracks=false){
  if(!currentUser || IS_DEMO || el('appShell').classList.contains('hidden'))return;
  trackPending ||= withTracks;
  clearTimeout(refreshTimer);
  refreshTimer=setTimeout(syncData,260);
}
async function syncData(){
  if(!currentUser || IS_DEMO)return;
  if(!navigator.onLine){setStatus('離線 · 暫停同步');return}
  setStatus('正在更新…');
  if(syncing){syncPending=true;return}
  const token=authEpoch;
  syncing=true;
  const withTracks=trackPending;trackPending=false;
  try{
    await fetchAllData(currentUser,withTracks);
    if(token!==authEpoch)return;
    renderAll(); setStatus(subscribed?'即時雲端同步':'資料已更新',true);
  }catch{
    if(token===authEpoch){trackPending ||= withTracks; setStatus('更新失敗 · 重試')}
  }finally{
    if(token===authEpoch){
      syncing=false; if(syncPending){syncPending=false;requestRefresh()}
    }
  }
}
async function initAuthenticatedApp(user){
  const token=++authEpoch;
  currentUser=user.id;
  await fetchAllData(user.id);
  if(token===authEpoch)await openArtwork(token);
  if(token!==authEpoch)return;
  renderAll();
  el('loginScreen').classList.add('hidden');el('loginPassword').value='';
  el('bootScreen').classList.add('hidden');
  el('appShell').classList.remove('hidden');
  setStatus('資料已更新',true);
  if(!state.bank.activated && myRole==='husky') openCeremony(false);
  liveChannel=sb.channel('pug-bank-realtime')
    .on('postgres_changes',{event:'*',schema:'public'}, payload=>{
      if(token===authEpoch) requestRefresh(payload.table==='bucket_items')
    }).subscribe(status=>{
      if(token!==authEpoch)return;
      const reconnect=liveChannel?.hadConnection;
      subscribed=status==='SUBSCRIBED';
      if(subscribed){
        if(liveChannel)liveChannel.hadConnection=true;
        if(reconnect)requestRefresh(true); else setStatus('即時雲端同步',true);
      }else setStatus(navigator.onLine?'點此重新整理':'離線 · 暫停同步');
    });
}
async function writeData(action,params){
  if(saving)return {error:{message:'處理中，請稍候'}};
  if(!navigator.onLine || !currentUser)return {error:{message:'尚未連線，請連線後再送出'}};
  const token=authEpoch; saving=true;
  try {
    const result=await sb.rpc(action,params);
    if(token!==authEpoch)return {error:{message:'請重新登入'}};
    const tracks=['complete_bucket_item','update_bucket_memory','add_custom_bucket_item'].includes(action);
    requestRefresh(tracks);
    if(result.error && !result.error.code)return {error:{message:'未確認結果，請先重新整理並核對紀錄'}};
    if(result.data?.status==='already_completed')return {error:{message:'這首曲目已完成，請從編輯回憶更新照片'}};
    return result;
  }catch {requestRefresh(true);return {error:{message:'未確認結果，請先重新整理並核對紀錄'}}}
  finally{ saving=false }
}
window.addEventListener('offline',()=>{if(currentUser)setStatus('離線 · 暫停同步')});
window.addEventListener('online',()=>requestRefresh(true));
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden){requestRefresh(true);if(!el('appShell').classList.contains('hidden')) renderDateCounter()}
});
window.addEventListener('pageshow',e=>{if(e.persisted)requestRefresh(true)});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!el('installDialog').open){
    const open=document.querySelector('[id$=Modal]:not(.hidden)');
    if(open)open.querySelector('button[aria-label="關閉"]')?.click();
    if(open?.id==='lightboxModal')open.click();
  }
  if(e.target.matches('[role=button]')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click()}
});

async function flipCard(card){
  if(card.dataset.flipping)return;
  card.dataset.flipping='yes';
  const animate=card.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const token=authEpoch;
  try{
    if(animate)await card.animate([{transform:'none'},{transform:'perspective(950px) rotateY(89.8deg)'}],{duration:230,easing:'ease-in'}).finished;
    if(token!==authEpoch)return;
    const back=card.classList.toggle('is-flipped');
    card.setAttribute('aria-label',back?'翻回卡片正面':'查看卡片背面');
    if(animate)await card.animate([{transform:'perspective(950px) rotateY(-89.8deg)'},{transform:'none'}],{duration:310,easing:'ease-out'}).finished;
  }catch{}finally{delete card.dataset.flipping}
}

// Decrypt only after verifying the current account. Keep plaintext in memory only.
let privateUrls=[];
function releaseArtwork(){
  document.querySelectorAll('[data-face]').forEach(img=>img.removeAttribute('src'));
  for(const path of privateUrls)URL.revokeObjectURL(path);
  privateUrls=[];
  document.querySelectorAll('[data-personal]').forEach(item=>item.textContent='');
}
async function openArtwork(token){
  if(!window.isSecureContext || !crypto.subtle)throw Error('請透過正式 HTTPS 網址開啟小巴銀行。');
  const {data,error}=await sb.rpc('pug_vinyl_key');
  if(token!==authEpoch)return;
  if(error||!data)throw Error('無法解鎖卡面。請確認帳號已綁定，並已套用本版的資料庫設定。');
  const key=await crypto.subtle.importKey('raw',Uint8Array.from(atob(data),c=>c.charCodeAt(0)),'AES-GCM',false,['decrypt']);
  async function unpack(name){
    const response=await fetch('./'+name+'.bin');
    if(!response.ok)throw Error('無法載入卡面，請檢查網路與網站檔案。');
    const bytes=new Uint8Array(await response.arrayBuffer());
    try{return await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:new TextEncoder().encode(name)},key,bytes.subarray(12))}
    catch{throw Error('卡面版本不符，請確認網站與資料庫使用同一份更新包。')}
  }
  const [front,back,text]=await Promise.all(['front','back','letter'].map(unpack));
  if(token!==authEpoch)return;
  releaseArtwork();
  const fields=JSON.parse(new TextDecoder().decode(text));
  document.querySelectorAll('[data-personal]').forEach(item=>item.textContent=fields[item.dataset.personal]);
  privateUrls=[front,back].map(buffer=>URL.createObjectURL(new Blob([buffer],{type:'image/jpeg'})));
  document.querySelectorAll('[data-face]').forEach(img=>img.src=privateUrls[img.dataset.face]);
}
