(() => {
'use strict';
const root=document.documentElement;
const saved=localStorage.getItem('snow-v263-window-size')||'medium';
const allowed=new Set(['small','medium','large']);
function setSize(size){
  size=allowed.has(size)?size:'medium';root.dataset.gameSize=size;
  localStorage.setItem('snow-v263-window-size',size);
  document.querySelectorAll('[data-window-size]').forEach(button=>button.classList.toggle('active',button.dataset.windowSize===size));
}
window.V263SetWindowSize=setSize;
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setSize(saved),{once:true});else setSize(saved);
})();