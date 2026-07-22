(() => {
'use strict';
const SingleCanvasViewport={
  app:null,canvas:null,last:null,raf:0,
  calculate(availableWidth,availableHeight){
    const width=Math.max(1,Number(availableWidth)||1);
    const height=Math.max(1,Number(availableHeight)||1);
    const aspect=720/1280;
    let displayWidth,displayHeight;
    if(width/height>aspect){displayHeight=height;displayWidth=displayHeight*aspect;}
    else{displayWidth=width;displayHeight=displayWidth/aspect;}
    displayWidth=Math.max(1,Math.round(displayWidth));
    displayHeight=Math.max(1,Math.round(displayHeight));
    return{width:displayWidth,height:displayHeight,left:Math.round((width-displayWidth)/2),top:Math.round((height-displayHeight)/2)};
  },
  init(){
    this.app=document.getElementById('app');this.canvas=document.getElementById('game');
    if(!this.app||!this.canvas)return;
    Object.assign(this.canvas.style,{position:'absolute',display:'block',margin:'0',transform:'none',transformOrigin:'center center',zIndex:'1'});
    const schedule=()=>{cancelAnimationFrame(this.raf);this.raf=requestAnimationFrame(()=>this.fit());};
    window.addEventListener('resize',schedule,{passive:true});
    window.addEventListener('orientationchange',()=>{schedule();setTimeout(schedule,100);setTimeout(schedule,400);},{passive:true});
    if(window.visualViewport){visualViewport.addEventListener('resize',schedule,{passive:true});visualViewport.addEventListener('scroll',schedule,{passive:true});}
    if('ResizeObserver'in window){this.observer=new ResizeObserver(schedule);this.observer.observe(this.app);}
    this.fit();
  },
  fit(){
    if(!this.app||!this.canvas)return;
    const rect=this.calculate(this.app.clientWidth,this.app.clientHeight);
    if(this.last&&this.last.width===rect.width&&this.last.height===rect.height&&this.last.left===rect.left&&this.last.top===rect.top)return;
    this.last=rect;
    Object.assign(this.canvas.style,{left:`${rect.left}px`,top:`${rect.top}px`,width:`${rect.width}px`,height:`${rect.height}px`});
    document.documentElement.style.setProperty('--game-width',`${rect.width}px`);
    document.documentElement.style.setProperty('--game-height',`${rect.height}px`);
  }
};
window.V262Viewport=SingleCanvasViewport;
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>SingleCanvasViewport.init(),{once:true});
else SingleCanvasViewport.init();
})();