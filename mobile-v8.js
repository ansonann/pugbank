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
  Pair.reset(); Shiba.reset();memoryFile=null;
  feedbackId=null;
  forgetAlerts();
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
  currentCategory='全部'; currentStatusFilter='all'; trackPage=0;trackStamp='';lastInvites='';stopPhotos();snapshot.clear();lastTracks='';clearTimeout(_trackSearchTimer);
  state.tracks=[]; state.invitations=[]; state.coupons=[]; state.transactions=[]; state.diaryEntries=[]; state.diaryQuestions=[]; resetDiary();
  clearInterval(callCooldownTimer); callPending=window._callCooldownActive=false;
  el('callPartnerBtn').disabled=el('customCallSendBtn').disabled=false;
  el('incomingCallBody').textContent='';
  setTrackViewMode('list'); switchTab('home');
  el('vinylCard3D').classList.remove('is-flipped');
  el('vinylCard3D').setAttribute('aria-label','查看卡片背面');
  for(const id of ['tracksList','txList','ownedCouponsList','homeInvitationsBox','tracksInvitationsBox','lightboxNote','lightboxTitle','memoryTrackTitle'])el(id).replaceChildren();
   showLoginScreen();
}
async function handleLogout(){
  if(IS_DEMO){ location.reload();return }
  if(saving || Pair.busy() || Shiba.busy() || diaryBusy!==null || callPending) return showToast('資料處理中，請稍候再登出');
  try {
    await unregisterPush();
    const {error}=await sb.auth.signOut({scope:'local'});
    if(error) throw error;
    if(currentUser) resetUI();
    showToast('此裝置已登出');
  }catch { showToast('登出未完成，請確認網路後重試') }
}
async function fetchAllData(userId,withTracks=true){
  const revision=diaryRevision, token=authEpoch;
  const results=await Promise.all([
    sb.from('profiles').select('*'),
    sb.from('bank_state').select('*').eq('id',1).single(),
    withTracks?loadTrackIndex():null,
    Pair.invitations(),
    sb.from('transactions').select('*').order('created_at',{ascending:false}).limit(15),
    sb.from('coupons').select('*').order('created_at',{ascending:false}),
    sb.rpc('diary_snapshot'),
    sb.from('diary_questions').select('id,question_text').order('id',{ascending:true}).limit(1000)
  ]);
  if(token!==authEpoch || currentUser!==userId) return;
  const failed=results.slice(0,6).find(r=>r?.error);
  if(failed) throw new Error('讀取失敗，請檢查網路與資料庫設定。');
  const [profiles,bank,tracks,inv,tx,cpn,diaryRes,diaryQRes]=results;
  const me=profiles.data.find(p=>p.id===userId);
  if(!me || !profiles.data.some(p=>p.role==='fox') || !profiles.data.some(p=>p.role==='husky'))
    throw new Error('找不到雙人身分，請確認兩個帳號都已綁定。');
  myRole=me.role;
  state.profiles=Object.fromEntries(profiles.data.map(p=>[p.role,p]));
  state.bank=bank.data;
  if(tracks){
    const meta=JSON.stringify(tracks.data);
    if(lastTracks!==meta){lastTracks=meta;trackRevision++;state.tracks=tracks.data}
  }
  state.invitations=inv.data;state.transactions=tx.data;state.coupons=cpn.data;
  diaryRead(revision,diaryRes,diaryQRes);
}
function requestRefresh(withTracks=false){
  if(!currentUser || IS_DEMO || el('appShell').classList.contains('hidden'))return;
  trackPending ||= withTracks;
  clearTimeout(refreshTimer);
  refreshTimer=setTimeout(syncData,260);
}
async function syncData(){
  if(!currentUser || IS_DEMO)return;
  if(!navigator.onLine){setStatus('離線 · 暫停同步');diaryReadError();return}
  setStatus('正在更新…');
  if(syncing){syncPending=true;return}
  const token=authEpoch;
  syncing=true;
  const withTracks=trackPending;trackPending=false;
  try{
    await fetchAllData(currentUser,withTracks);
    if(token!==authEpoch)return;
    renderAll(); setStatus(diaryProblem?'日記同步失敗':subscribed?'即時雲端同步':'資料已更新',!diaryProblem);
  }catch{
    if(token===authEpoch){trackPending ||= withTracks; diaryReadError(); setStatus('更新失敗 · 重試')}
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
  setStatus(diaryProblem?'日記同步失敗':'資料已更新',!diaryProblem);
  if(!state.bank.activated && myRole==='husky') openCeremony(false);
  initAlerts();Pair.start();
  liveChannel=sb.channel('pug-bank-realtime')
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'pug_alerts',filter:'recipient=eq.'+user.id}, payload=>{
      if(token!==authEpoch)return;
      receiveAlert(payload.new);
    })
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'transactions'},()=>{if(token===authEpoch)requestRefresh()})
    .on('postgres_changes',{event:'*',schema:'public',table:'date_invitations'},payload=>{if(token===authEpoch)requestRefresh(!!payload.new?.archived_track)})
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'pug_date_notes',filter:'recipient=eq.'+user.id},payload=>{if(token===authEpoch)receiveAlert({...payload.new,tab:'tracks',kind:'date_memory'})})
    .on('postgres_changes',{event:'UPDATE',schema:'public',table:'pug_pet'},payload=>{if(token===authEpoch)Shiba.sync(payload.new)})
    .on('postgres_changes',{event:'UPDATE',schema:'public',table:'bucket_items'},payload=>{
      if(token===authEpoch && payload.new?.pug_edit>0)requestRefresh(true);
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'diary_entries'},()=>{if(token===authEpoch)requestRefresh()})
    .subscribe(status=>{
      if(token!==authEpoch)return;
      const reconnect=liveChannel?.hadConnection;
      subscribed=status==='SUBSCRIBED';
      if(subscribed){
        if(liveChannel)liveChannel.hadConnection=true;
        if(reconnect){requestRefresh(true);loadAlerts()} else if(!diaryProblem)setStatus('即時雲端同步',true);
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
window.addEventListener('online',()=>{Pair.resume();Shiba.resume();requestRefresh(true);loadAlerts()});
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden){Pair.resume();Shiba.resume();loadAlerts();requestRefresh(true);if(!el('appShell').classList.contains('hidden')) renderDateCounter()}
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

let lastTracks='',trackRevision=0,photoEpoch=0,photoObserver=null;
const snapshot=new Map();
function updateSection(key,rows){
  const next=JSON.stringify(rows);
  if(snapshot.get(key)===next)return false;
  snapshot.set(key,next);return true;
}
async function loadTrackIndex(){
  const updated=await Pair.tracks();
  if(!updated.error)return updated;
  const rows=await sb.from('pug_tracks').select('*').order('id',{ascending:true});
  if(!rows.error)return rows;
  const fallback=await sb.from('bucket_items').select('id,title,category,difficulty,fox_reward,husky_reward,joint_reward,is_custom,completed,completed_at,memory_note').order('id',{ascending:true});
  if(fallback.data)fallback.data.forEach(row=>row.has_photo=row.completed);
  return fallback;
}
async function getPhoto(t){
  if(IS_DEMO)return t.photo_data;
  if(t.pug_photo)return Pair.photo(t.pug_photo);
  const {data,error}=await sb.from('bucket_items').select('photo_data').eq('id',t.id).single();
  if(error)throw error;
  return /^data:image\/(jpeg|png|webp);base64,[a-z0-9+/]+=*$/i.test(data?.photo_data||'')?data.photo_data:'';
}
function stopPhotos(){
  ++photoEpoch;photoObserver?.disconnect();photoObserver=null
}
function watchWall(){
  const epoch=photoEpoch, queue=[];
  let active=0;
  async function pump(){
    if(epoch!==photoEpoch||active>=2||!queue.length)return;
    const img=queue.shift();active++;
    try{
      const src=await getPhoto(state.tracks.find(t=>t.id===Number(img.dataset.memory)));
      if(epoch===photoEpoch && img.isConnected){
        if(src) img.src=src;else img.replaceWith('點擊補傳合照');
      }
    }catch{if(epoch===photoEpoch)img.replaceWith('點擊重試')}
    finally{active--;pump()}
  }
  const images=el('polaroidWall').querySelectorAll('[data-memory]');
  if(!('IntersectionObserver' in window)){queue.push(...images);pump();return}
  photoObserver=new IntersectionObserver((entries,observer)=>{
    for(const e of entries)if(e.isIntersecting){observer.unobserve(e.target);queue.push(e.target);pump()}
  },{rootMargin:'120px'});
  images.forEach(img=>photoObserver.observe(img))
}
// Web Push is opt-in and separate for every browser / installed web app.
const VAPID_KEY='BBiv86dOZuoVEZavsFs27hI7-QUYZjxpJlECUsHKqUFxEj7G8fHWy-RZj0_BtJUsQ6IRnAZFPa0Dzuje7zVhGRE';
let alerts=[],isRegistered=false, pushBusy=false, inboxVersion=0, pendingRoute=new URLSearchParams(location.search).get('alert');
let pendingAlertId = new URLSearchParams(location.search).get('notice');
function forgetAlerts(){
  pendingAlertId=null;
  ++inboxVersion; alerts=[];isRegistered=false;pendingRoute=null;
  el('unreadDot').hidden=true;el('alertFeed').replaceChildren();el('hideDetail').checked=false;
  if(pushAvailable())navigator.serviceWorker.getRegistration().then(async r=>{
    if(!r||currentUser)return;
    const sub=await r.pushManager.getSubscription();if(sub&&!currentUser)await sub.unsubscribe();
  }).catch(()=>{});
}
function paintAlerts(){
  Pair.prompt(alerts);
  const n=alerts.filter(row=>!row.read_at).length;
  el('unreadDot').hidden=!n;el('unreadDot').textContent=n>99?'99+':String(n);
  el('readButton').disabled=!n;
  if(el('alertsModal').classList.contains('hidden'))return;
  const box=el('alertFeed');box.replaceChildren();
  if(!alerts.length){box.textContent='目前沒有新互動。收到邀請、點數或特權券動態後，會在這裡顯示。';return}
  for(const row of alerts){
    const btn=document.createElement('button'),title=document.createElement('strong'),time=document.createElement('small');
    if(!row.read_at)btn.className='fresh';
    title.textContent=row.title;
    time.textContent=new Date(row.created_at).toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
    btn.append(title,document.createTextNode(row.body),time);
    btn.onclick=()=>{if(!row.pug_track_id)markAlerts(row.created_at);closeAlerts();routeAlert(row.tab,row)};
    box.append(btn);
  }
}
async function loadAlerts(){
  if(!currentUser||IS_DEMO||!navigator.onLine)return;
  const version=++inboxVersion;
  try{
    const r=await Pair.inbox();
    if(version!==inboxVersion)return;
    if(r.error)throw Error();
    alerts=r.data||[];paintAlerts();
  }catch{if(version===inboxVersion && !alerts.length)el('alertFeed').textContent='無法讀取通知，請確認網路與通知資料表。'}
}
function isCallAlert(row){
  return row && (row.kind==='call' || (row.tab!=='pet' && typeof row.title==='string' && row.title.includes('呼叫')));
}
// A private push may omit details. Only display an alert from this account's inbox.
async function syncPushArrival(info,tab){
  if(!currentUser)return;
  const token=authEpoch;
  const known=alerts.some(r=>String(r.id)===String(info?.id));
  const was=feedbackId;
  await loadAlerts();
  if(token!==authEpoch)return;
  const row=alerts.find(r=>String(r.id)===String(info?.id));
  if(row && isCallAlert(row) && !known && was!==row.id && feedbackId!==row.id)triggerCallAlertFeedback(row);
  requestRefresh(tab==='tracks');
}
function receiveAlert(row){
  if(!row)return;
  if(alerts.some(r=>r.id && row.id && r.id===row.id)){
    if(isCallAlert(row))triggerCallAlertFeedback(row);
    requestRefresh(row.tab==='tracks');
    return;
  }
  ++inboxVersion;alerts.unshift(row);alerts.length=Math.min(alerts.length,60);paintAlerts();
  if(isCallAlert(row)){
    triggerCallAlertFeedback(row);
  }else if(!row.pug_track_id && !document.hidden && !isRegistered){
    showToast(row.title+' · '+row.body);
  }
  requestRefresh(row.tab==='tracks');
}
async function markAlerts(until=alerts[0]?.created_at){
  if(!until)return;
  if(!IS_DEMO){
    const {error}=await sb.rpc('pug_inbox_read',{p_until:until});
    if(error)return showToast('未能更新已讀狀態');
  }
  for(const row of alerts)if(new Date(row.created_at)<=new Date(until))row.read_at=new Date().toISOString();
  paintAlerts()
}
async function openPushNotice(tab,id){
  if(!currentUser || el('appShell').classList.contains('hidden')){
    pendingRoute=tab; pendingAlertId=id; return;
  }
  const token=authEpoch;
  const known=alerts.find(r=>String(r.id)===String(id));
  if(!known)await loadAlerts();
  if(token!==authEpoch)return;
  const row=known || alerts.find(r=>String(r.id)===String(id));
  routeAlert(row?.tab || tab,row);
  if(row && isCallAlert(row) && !row.body?.startsWith('📖 該寫')) showIncomingCallBanner(row);
}
function routeAlert(tab,row){
  if(row?.pug_track_id){if(!row.read_at)markAlerts(row.created_at);Pair.openDate(row);}
  if(row?.kind==='shiba_hunger' || row?.kind==='shiba_feed')tab='pet';
  if(row?.body?.startsWith('📖 該寫'))tab='diary';
  if(!['tracks','coupons','award','home','food','diary','pet'].includes(tab))return;
  if(!currentUser&&!IS_DEMO){pendingRoute=tab;return}
  pendingRoute=pendingAlertId=null;
  if(tab==='diary'){
    const match=(row?.title||'').match(/第\s*(\d+)\s*(?:個問題|題)/) || (row?.body||'').match(/#第(\d+)個問題/);
    diarySelectedDay = match ? Math.min(Number(match[1]),getTodayDiaryDay()) : getTodayDiaryDay();
  }
  if(!row?.pug_track_id)switchTab(tab);requestRefresh(tab==='tracks');
  if(location.search.includes('alert=')){
    const u=new URL(location.href);u.searchParams.delete('alert');u.searchParams.delete('notice');history.replaceState(null,'',u);
  }
}
navigator.serviceWorker?.addEventListener('message',event=>{
  const data=event.data||{};
  if(data.kind==='alert-open'){openPushNotice(data.tab,data.id)}
  if(data.kind==='alert-arrived'){syncPushArrival(data.alert,data.tab)}
});
function initAlerts(){
  if(IS_DEMO){
    alerts=[{title:'小狐狸 邀請 大狗',body:'一起「咖啡廳探店」 · 這週六下午 2:30',tab:'home',created_at:new Date().toISOString()}];paintAlerts();return;
  }
  inspectPush();
  if(pendingRoute)openPushNotice(pendingRoute,pendingAlertId); else loadAlerts();
}
function openAlerts(){
  el('alertsModal').classList.remove('hidden');
  el('alertsModal').firstElementChild.scrollTop=0;
  paintAlerts();loadAlerts();inspectPush()
}
function closeAlerts(){el('alertsModal').classList.add('hidden')}
function pushUI(message,active=false,disabled=false,label=''){
  isRegistered=active;
  el('pushInfo').textContent=message;
  el('enablePush').textContent=label||(active?'關閉通知':'開啟通知');
  el('enablePush').disabled=disabled;el('pushOptions').hidden=!active;
}
const pushExplanation='對方每天第一次餵狗狗時會通知你。每日日記提問、呼叫想你、邀約、回覆、點數、票券和回憶更新都會跳出通知。通知可能顯示在鎖定畫面。';
function pushAvailable(){return window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window}
async function registration(){
  return Promise.race([navigator.serviceWorker.ready,new Promise((_,fail)=>setTimeout(()=>fail(Error('請重新開啟小巴銀行')),8000))])
}
async function deviceRequest(action,sub){
  const data=sub.toJSON();
  const r=await sb.rpc('pug_device',{p_action:action,p_endpoint:data.endpoint,p_keys:data.keys,p_discreet:el('hideDetail').checked});
  if(r.error||!r.data)throw Error(r.error?.message||'無法確認裝置');
  return r.data
}
async function inspectPush(){
  if(pushBusy)return;
  const token=authEpoch;
  if(IS_DEMO)return pushUI('試玩時先餵一張照片，再切換角色看通知。試玩不會發送手機推播。',false,true,'試玩模式');
  if(ios && !(standalone.matches||navigator.standalone))return pushUI('請先加入主畫面，再從小巴銀行圖示開啟並允許通知。',false,false,'加入主畫面');
  if(!pushAvailable())return pushUI('此環境不支援背景推播。請用 HTTPS，並更新系統或瀏覽器。',false,true,'無法啟用');
  if(Notification.permission==='denied')return pushUI('通知權限已關閉。請從手機或瀏覽器的通知設定允許小巴銀行。',false,true,'已封鎖');
  if(Notification.permission!=='granted')return pushUI(pushExplanation);
  try{
    const sub=await (await registration()).pushManager.getSubscription();
    const info=sub && await deviceRequest('check',sub);
    if(token!==authEpoch||pushBusy)return;
    el('hideDetail').checked=!!info?.discreet;
    pushUI(info?.enabled?'已開啟手機推播。對方每天第一次餵食時會通知你。':pushExplanation,!!info?.enabled);
  }catch{if(token===authEpoch&&!pushBusy)pushUI('無法確認訂閱，請檢查網路與推播服務。',isRegistered)}
}
async function unregisterPush(){
  if(!pushAvailable()||IS_DEMO)return;
  const reg=await navigator.serviceWorker.getRegistration().catch(()=>null);
  if(!reg)return;
  const sub=await reg.pushManager.getSubscription().catch(()=>null);
  if(sub){
    const ok=await deviceRequest('remove',sub).then(()=>true,()=>false);
    const removed=await sub.unsubscribe().catch(()=>false);
    if(!removed&&!ok)throw Error('無法取消訂閱');
  }
  try{for(const n of await reg.getNotifications())if(n.tag.startsWith('pug-'))n.close()}catch{}
}
async function changePush(){
  if(pushBusy||IS_DEMO)return;
  if(ios&&!(standalone.matches||navigator.standalone))return showInstall();
  const token=authEpoch;
  pushBusy=true;el('enablePush').disabled=true;
  try{
    if(isRegistered){await unregisterPush();return pushUI('已關閉這支手機的推播，仍可在此查看互動。')}
    const permission=await Notification.requestPermission();
    if(permission!=='granted')return pushUI('尚未允許通知，可在系統設定中開啟。',false,permission==='denied');
    const pm=(await registration()).pushManager;
    let sub=await pm.getSubscription();
    const b64=VAPID_KEY.replaceAll('-','+').replaceAll('_','/');
    const key=Uint8Array.from(atob(b64+'='.repeat((4-b64.length%4)%4)),c=>c.charCodeAt(0));
    if(sub&&sub.options.applicationServerKey&&String(new Uint8Array(sub.options.applicationServerKey))!==String(key)){
      await sub.unsubscribe();sub=null;
    }
    if(!sub)sub=await pm.subscribe({userVisibleOnly:true,applicationServerKey:key});
    if(token!==authEpoch){await sub.unsubscribe();return}
    const info=await deviceRequest('save',sub);
    if(!info.enabled)throw Error();
    pushUI('已訂閱這支手機。建議先點「發送測試」確認能收到通知。',true)
  }catch{pushUI('操作未完成，請檢查網路、手機通知權限與推播後端。',isRegistered)}
  finally{pushBusy=false}
}
async function setPrivacy(){
  try{
    const sub=await (await registration()).pushManager.getSubscription();
    if(!sub)throw Error();
    await deviceRequest('save',sub);
    showToast(el('hideDetail').checked?'推播將隱藏詳細內容':'推播將顯示詳細內容');
  }catch{el('hideDetail').checked=!el('hideDetail').checked;showToast('設定未儲存，請稍後再試')}
}
async function testPush(){
  try{
    const sub=await (await registration()).pushManager.getSubscription();
    if(!sub||!(await deviceRequest('test',sub)).enabled)throw Error();
    showToast('測試已排入，請確認系統通知是否出現。')
  }catch{showToast('無法送出測試，請確認已連線並稍候 15 秒再試。')}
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

// =========================================================
// PARTNER CALL / POKE (想你呼叫鈴 · 震動推播通知)
// =========================================================
let callCooldownTimer = null;
window._callCooldownActive = false;

let feedbackId=null;
function triggerCallAlertFeedback(row){
  if(row.id && feedbackId===row.id)return;
  feedbackId=row.id;
  try{ navigator.vibrate?.([220, 100, 220, 100, 350]); }catch{}
  if(!document.hidden){
    // The animated messenger keeps sound reserved for an actual pet gesture.
    showIncomingCallBanner(row);
  }
}

function showIncomingCallBanner(row){
  const partnerRole = myRole === 'fox' ? 'husky' : 'fox';
  const partner = state.profiles[partnerRole] || { emoji: '💌', display_name: '對方' };
  const modal = el('incomingCallModal');
  if(!modal) return showToast((row.title||'對方在呼叫你') + ' · ' + (row.body||''));
  el('incomingCallEmoji').textContent = partner.emoji || '💌';
  el('incomingCallTitle').textContent = row.title || `${partner.display_name} 正在呼叫你！`;
  el('incomingCallBody').textContent = row.body || '對方想你了！快找找他聊天 🥺';
  el('incomingCallTime').textContent = new Date(row.created_at || Date.now()).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' });
  modal.classList.remove('hidden');Shiba.call(true);
}

function closeIncomingCallModal(){
  const modal = el('incomingCallModal');
  if(modal) modal.classList.add('hidden');Shiba.call(false);
}

function replyIncomingCall(){
  closeIncomingCallModal();
  callPartner('我也想你了！馬上去找你 💓');
}

function startCallCooldown(seconds = 10){
  clearInterval(callCooldownTimer);
  const btn = el('callPartnerBtn');
  const label = el('callPartnerBtnLabel');
  const sendBtn = el('customCallSendBtn');
  const partnerRole = myRole === 'fox' ? 'husky' : 'fox';
  const partnerName = state.profiles[partnerRole]?.display_name || '對方';
  let left = seconds;
  window._callCooldownActive = true;
  if(btn) btn.disabled = true;
  if(sendBtn) sendBtn.disabled = true;
  if(label) label.textContent = `已呼叫 (${left}s)`;
  callCooldownTimer = setInterval(()=>{
    left--;
    if(left <= 0){
      clearInterval(callCooldownTimer);
      window._callCooldownActive = false;
      if(btn) btn.disabled = false;
      if(sendBtn) sendBtn.disabled = false;
      if(label) label.textContent = `呼叫${partnerName}`;
    }else if(label){
      label.textContent = `已呼叫 (${left}s)`;
    }
  }, 1000);
}

let callPending=false;
async function sendCustomCall(){
  const input = el('customCallInput');
  const msg = (input?.value || '').trim();
  if(!msg) return callPartner('對方想你了！快找找他聊天 🥺');
  if(await callPartner(msg) && input.value.trim()===msg)input.value='';
}

async function callPartner(customMessage){
  if(callPending || window._callCooldownActive) return showToast('剛呼叫過對方囉，稍等幾秒再呼 💓');
  const partnerRole = myRole === 'fox' ? 'husky' : 'fox';
  const me = state.profiles[myRole] || { emoji: '🐺', display_name: '大狗' };
  const partner = state.profiles[partnerRole] || { emoji: '🦊', display_name: '小狐狸' };
  const text = (typeof customMessage === 'string' && customMessage.trim())
    ? customMessage.trim().slice(0, 60)
    : '對方想你了！快找找他聊天 🥺';

  try{ navigator.vibrate?.(45); }catch{}

  if(IS_DEMO){
    startCallCooldown(5);
    showToast(`已呼叫 ${partner.emoji} ${partner.display_name}！（試玩模式預覽通知）`);
    setTimeout(()=>{
      showIncomingCallBanner({
        id: 'demo-' + Date.now(),
        kind: 'call',
        title: `${me.emoji} ${me.display_name} 正在呼叫你！`,
        body: text,
        created_at: new Date().toISOString()
      });
    }, 900);
    return;
  }

  if(!navigator.onLine || !currentUser) return showToast('尚未連線，請連線後再呼叫對方');

  const token=authEpoch;
  const btn=el('callPartnerBtn');
  btn.disabled=callPending=el('customCallSendBtn').disabled=true;
  try{
    const { data, error } = await sb.rpc('call_partner', { p_message: text });
    if(token!==authEpoch)return false;
    if(error || data?.status!=='ok'){
      showToast(error?.code==='P0001' ? error.message : '無法確認呼叫結果，請稍後再試。');
      return false;
    }
    startCallCooldown(10);
    showToast('💓 已送出給 ' + partner.display_name + ' 的呼叫');
    return true;
  }catch{
    if(token===authEpoch)showToast('連線中斷，無法確認呼叫結果。');
    return false;
  }finally{
    if(token===authEpoch){
      callPending=false;
      if(!window._callCooldownActive)btn.disabled=el('customCallSendBtn').disabled=false;
    }
  }
}
