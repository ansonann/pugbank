/* The current page is committed only on release. Native clicks still handle taps and keyboard. */
(() => {
 const dock=document.querySelector('.liquid-dock'),row=dock.querySelector('.dock-five');
 const items=Array.from(row.querySelectorAll('button[data-tab]'));
 let grab=null,skipClick=false;
 function mark(target){
   items.forEach(b=>b.classList.toggle('is-target',target===b));
 }
 function finish(){
   grab=null;
   dock.classList.remove('is-pressed','is-dragging');
   dock.style.removeProperty('--travel');
   dock.style.removeProperty('--light');
   mark(null);
 }
 function position(e){
   const r=grab.bounds, step=r.width/items.length;
   if(e.clientY<r.top-18 || e.clientY>r.bottom+18 || e.clientX<r.left-20 || e.clientX>r.right+20){
      return null;
   }
   const k=Math.min(items.length-1, Math.max(0,(e.clientX-r.left)/step-.5));
   dock.style.setProperty('--travel',(100*k)+'%');
   dock.style.setProperty('--light',((k+.5)*100/items.length)+'%');
   const target=items[Math.round(k)];
   mark(target);
   return target;
 }
 row.addEventListener('pointerdown',e=>{
   if (!e.isPrimary || e.button!==0) return;
   skipClick=false;
   const btn=e.target.closest('button[data-tab]');
   if(!btn)return;
   grab={id:e.pointerId,x:e.clientX,y:e.clientY,btn,bounds:row.getBoundingClientRect(),drag:false};
   dock.classList.add('is-pressed');
   mark(btn);
   btn.setPointerCapture?.(e.pointerId);
 });
 row.addEventListener('pointermove',e=>{
   if(!grab||grab.id!==e.pointerId)return;
   if(!grab.drag){
      const dx=Math.abs(e.clientX-grab.x),dy=Math.abs(e.clientY-grab.y);
      if(dx<7&&dy<9)return;
      if(dy>dx){skipClick=true;finish();return}
      grab.drag=true;
      dock.classList.add('is-dragging');
   }
   if(!position(e)){skipClick=true;finish()}
 });
 row.addEventListener('pointerup',e=>{
   if(!grab||grab.id!==e.pointerId)return;
   const drag=grab.drag, target=drag?position(e):null;
   skipClick=drag;
   finish();
   if(target && target.getAttribute('aria-current')!=='page')switchTab(target.dataset.tab);
 });
 row.addEventListener('click',e=>{
   if(skipClick&&e.detail!==0){e.preventDefault();e.stopImmediatePropagation()}
   skipClick=false;
 },true);
 for(const type of ['pointercancel','lostpointercapture'])row.addEventListener(type,e=>{
   if(grab&&e.pointerId===grab.id){skipClick=true;finish()}
 });
 for(const type of ['contextmenu','selectstart','dragstart'])dock.addEventListener(type,e=>e.preventDefault());
 window.addEventListener('blur',finish);
 window.addEventListener('resize',()=>{if(grab)finish()});
})();
