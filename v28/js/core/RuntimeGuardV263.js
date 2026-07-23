(() => {
'use strict';
const Guard={
  overlay:null,message:null,timer:0,
  init(){
    this.overlay=document.getElementById('recovery-overlay');
    this.message=document.getElementById('recovery-message');
    window.addEventListener('error',event=>this.record(event.error||event.message));
    window.addEventListener('unhandledrejection',event=>this.record(event.reason));
    setInterval(()=>{
      if(document.hidden||!window.__v263FrameAt)return;
      if(performance.now()-window.__v263FrameAt>5000)this.show('画面循环超过5秒没有更新');
    },2500);
  },
  record(error){
    try{localStorage.setItem('snowV263LastRuntimeError',JSON.stringify({time:Date.now(),message:String(error?.message||error),stack:error?.stack||''}));}catch{}
  },
  show(error){
    this.record(error);if(!this.overlay)return;
    if(this.message)this.message.textContent=String(error?.message||error||'未知画面异常').slice(0,120);
    this.overlay.hidden=false;
  },
  reload(){location.replace(location.pathname+'?v=263&recover='+Date.now());}
};
window.V263RuntimeGuard=Guard;
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>Guard.init(),{once:true});else Guard.init();
})();