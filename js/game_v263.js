(() => {
'use strict';

const CFG = window.V8_CONFIG;
const GCFG = CFG.game;
const clone = value => JSON.parse(JSON.stringify(value));
const platformBridge=new V14.PlatformBridge(CFG.channels);
const liveOps=new V14.LiveOpsManager(CFG.liveops);
const analytics=new V13.Analytics(CFG.commercial.analytics.storageKey,CFG.commercial.analytics.maxEvents);
const commercialBridge=new V13.CommercialBridge(CFG.commercial,analytics);

const canvas=document.getElementById('game');
const ctx=canvas.getContext('2d',{alpha:false});
const W=GCFG.width,H=GCFG.height,WORLD_W=GCFG.worldWidth,WORLD_H=GCFG.worldHeight,PLAYER_W=160,PLAYER_H=220,CUSTOMER_W=144,CUSTOMER_H=200,FRAMES=8,MACHINE_FRAMES=12,TAU=Math.PI*2;
ctx.imageSmoothingEnabled=true;
ctx.imageSmoothingQuality='high';

platformBridge.login().then(user=>platformBridge.track('platform_login',{guest:!!user?.guest}));
if(!document.documentElement.classList.contains('apk-mode'))setTimeout(()=>{if(CFG.liveops.hotUpdate?.checkOnBoot)checkContentUpdate();},1400);

const assets={};

V8.AssetLoader.load(window.ASSET_MANIFEST,(progress,name,detail)=>{
  V8.BootUI.progress(progress,name,detail);
},{
  concurrency:document.documentElement.classList.contains('apk-mode')?2:((Number(navigator.deviceMemory||8)<=4||Number(navigator.hardwareConcurrency||8)<=4)?3:5),
  timeoutMs:document.documentElement.classList.contains('apk-mode')?9000:15000,
  retries:document.documentElement.classList.contains('apk-mode')?1:2
}).then(loadedAssets=>{
  Object.assign(assets,loadedAssets);
  game.release.fallbackAssets=[...(loadedAssets.__fallbacks||[])];
  if(game.release.fallbackAssets.length)setResumeNotice(`有 ${game.release.fallbackAssets.length} 项资源已降级显示`,5);
  try {
    V25Visual.init(canvas,assets,CFG.visual);
  } catch (visualError) {
    console.warn('Optional visual layer disabled during Android boot', visualError);
    game.release.visualBootError = String(visualError?.message || visualError);
  }
  V8.BootUI.hide();
  analytics.track('session_start',{version:GCFG.version,channel:GCFG.releaseChannel||'unknown'});
  commercialBridge.checkVersion(GCFG.version).then(info=>{game.commercial.update=info;});
  game.lastTime=performance.now();
  requestAnimationFrame(loop);
}).catch(error=>V8.BootUI.error(error));

const game={
  mode:'start',time:0,lastTime:0,accumulator:0,fixedStep:GCFG.fixedStep,
  score:0,earned:0,goal:GCFG.goal,money:0,cashPile:0,totalIncome:0,
  raw:10,pendingRaw:0,rawTimer:0,rawRate:1,
  ovenQueue:0,ovenTimer:0,ovenRate:1.28,cooked:0,pendingCooked:0,
  counterStock:0,customers:[],customerTimer:1,
  premium:{
    cheeseSupply:8,cheeseSupplyTimer:0,chiliSupply:6,chiliSupplyTimer:0,
    cheese:{meat:0,ingredient:0,timer:0,rate:2.5,output:0,stock:0,saleTimer:0},
    spicy:{meat:0,ingredient:0,timer:0,rate:3.0,output:0,stock:0,saleTimer:0}
  },
  giant:{
    state:'empty',inbound:0,total:GCFG.giantLine.baseSlices,remaining:0,output:0,
    cutTimer:0,sizeLevel:0,bladeLevel:0,cycles:0,helpOpen:false,helpSeen:false
  },
  logistics:{
    enabled:true,route:'counter',speedLevel:0,capacityLevel:0,
    rawTimer:0,cookedTimer:0,beltItems:[],jam:false,jamReason:'',
    transferred:0,helpOpen:false,helpSeen:false,routePulse:0
  },
  ham:{
    state:'empty',inbound:0,baconSupply:12,spiceSupply:6,
    baconRestock:0,spiceRestock:0,baconBuffer:0,spiceBuffer:0,
    wrapsDone:0,wrapTimer:0,seasonTimer:0,bakeTimer:0,
    outputType:null,speedLevel:0,qualityLevel:0,cycles:0,
    helpOpen:false,helpSeen:false,
    order:{active:false,timer:CFG.ham.order.firstDelaySeconds,remaining:0,delivered:0,completed:0,failed:0}
  },
  regions:{packing:false,cheese:false,spice:false,export:false,giant:false,logistics:false,ham:false},
  staff:{
    porter:{hired:false,timer:0,cooldown:0},
    chef:{hired:false,timer:0,cooldown:0},
    cashier:{hired:false,timer:0,cooldown:0}
  },
  staffActors:[],
  stats:{
    baseSold:0,cheeseMade:0,spicyMade:0,upgradesBought:0,staffHired:0,
    giantUnlocked:0,giantOrders:0,giantCycles:0,giantSlicesCollected:0,
    logisticsUnlocked:0,beltTransfers:0,maxVisibleInventory:0,maxCarry:0,
    hamUnlocked:0,hamBlanksOrdered:0,hamBaconLoaded:0,hamSpiceLoaded:0,
    hamsCompleted:0,highQualityHams:0,perfectHams:0,hamTruckOrdersCompleted:0,
    showcaseEvents:0,customerRushes:0,vipServed:0,bestCombo:0
  },
  task:{index:0,flash:0},
  retention:{
    modal:false,dayKey:'',contracts:[],streak:0,completedDay:'',dailyBestCombo:0,
    weeklyChests:0,medals:0,chapterRewards:{},rankRewards:{rookie:true},
    rankId:'rookie',rankIndex:0,lastRankId:'rookie',bestFactoryScore:0,updateTimer:0,
    chapterCompletions:0,newGamePlus:0,seasonComplete:false,
    lastGrade:null,lastGradeMedals:0,endlessRuns:0,seasonStartedAt:Date.now(),activeSeasonSeconds:0,
    banner:null,bannerQueue:[]
  },
  showcase:{
    active:null,queue:[],upgradeFx:[],
    seen:{},playTime:0,
    rush:{timer:CFG.showcase.rush.firstDelay,active:false,remaining:0,spawnTimer:0},
    combo:0,comboTimer:0,bestCombo:0,lastStockStage:0
  },
  operations:{announcementClaimed:false,mailClaimed:{},starterPackClaimed:false,cloudStatus:'本地',lastUpdateCheck:0,lastUpdateMessage:''},
  guide:{active:false,page:0,autoOpened:{cheese:false,spice:false,export:false}},
  commercial:{
    modal:null,adBusy:false,adMessage:'',update:null,
    daily:{lastClaimDate:'',dayIndex:0},offline:{seconds:0,reward:0,claimed:true},
    boostRemaining:0,selectedSkin:'arctic',ownedSkins:{arctic:true,honey:false,aurora:false}
  },
  particles:[],flyItems:[],popups:[],
  keys:Object.create(null),joy:{active:false,pointerId:null,ox:0,oy:0,x:0,y:0},
  muted:false,audio:null,debug:false,qa:false,autosaveTimer:0,hasSave:false,runtimeError:null,installPrompt:null,
  performance:{
    fps:60,frames:0,sampleTime:0,effectiveQuality:'balanced',lowSeconds:0,highSeconds:0,
    culled:0,drawn:0,lastFrameMs:16.7,longFrames:0,emergencySeconds:0,recoverSeconds:0
  },
  release:{
    deviceTier:'balanced',safeMode:false,trimTimer:0,heartbeat:0,sessionSeconds:0,
    backgroundAt:0,resumeToast:0,resumeMessage:'',saveRecovered:false,saveSource:'none',
    fallbackAssets:[],lastHealthMessage:'',lastCapTrim:0,panelOpen:false,stressActive:false,stressTimer:0,stressPulse:0,visualFallback:false,skippedDraws:0,lastFrameOk:performance.now()
  },
  shake:0,shakeV:0,flash:0,
  machine:{
    slicerPulse:0,ovenPulse:0,counterPulse:0,salePulse:0,packerPulse:0,
    cheeseMixerPulse:0,cheeseCounterPulse:0,spiceMixerPulse:0,exportDockPulse:0,
    giantSlicerPulse:0,beltRouterPulse:0,hamWrapperPulse:0,hamTruckPulse:0
  },
  interactionLock:null,interactionDwell:{id:null,time:0,required:0},
  padInside:{speed:false,capacity:false,slice:false,oven:false},
  region:{
    unlocked:false,unlocking:false,unlockTime:0,unlockAt:GCFG.unlockAt,
    gateAlpha:1,announced:false,bonusSales:0
  },
  cameraCue:null,
  player:{
    x:GCFG.player.startX,y:GCFG.player.startY,prevX:GCFG.player.startX,prevY:GCFG.player.startY,vx:0,vy:0,radius:GCFG.player.radius,
    maxSpeed:GCFG.player.speed,accel:GCFG.player.acceleration,drag:GCFG.player.drag,direction:0,moving:false,walkClock:0,
    inventoryType:null,inventory:0,capacity:GCFG.player.capacity,
    action:null,actionTime:0,actionDuration:.46,actionCargoType:null,actionCargoCount:0,
    cargoLean:0,cargoLeanV:0,cargoLift:0,cargoLiftV:0,turnTimer:0,footstepTimer:0
  },
  camera:{x:900,y:1110,prevX:900,prevY:1110,vx:0,vy:0,zoom:1.125,zoomV:0},
  upgrades:clone(CFG.upgrades)
};

window.__V28_GAME__=game;

const machines=clone(CFG.machines);

const queueSlots=clone(CFG.customers.queueSlots);
const customerPath=clone(CFG.customers.path);

const zones=clone(CFG.interactions.zones);

const stationAreas=clone(CFG.interactions.stations);

const baseColliders=clone(CFG.interactions.colliders);
const gateCollider=clone(CFG.interactions.gateCollider);

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const distance=(ax,ay,bx,by)=>Math.hypot(ax-bx,ay-by);
const smooth=t=>t*t*(3-2*t);
const expApproach=(v,target,sharpness,dt)=>lerp(v,target,1-Math.exp(-sharpness*dt));
function sheetWidth(image){return Number(image?.__logicalWidth||image?.naturalWidth||image?.videoWidth||image?.width||0);}
function sheetHeight(image){return Number(image?.__logicalHeight||image?.naturalHeight||image?.videoHeight||image?.height||0);}
function availableFrames(image,frameWidth){return Math.max(1,Math.floor(sheetWidth(image)/Math.max(1,frameWidth)));}
function safeFrame(image,frame,frameWidth){const count=availableFrames(image,frameWidth);return ((Math.floor(frame)||0)%count+count)%count;}
function mappedStage(image,logicalStage,logicalMax,frameWidth){
  const count=availableFrames(image,frameWidth);
  if(count<=1)return 0;
  return Math.max(0,Math.min(count-1,Math.round(clamp(logicalStage/Math.max(1,logicalMax),0,1)*(count-1))));
}
function resetCanvasState(){
  try{if(typeof ctx.reset==='function')ctx.reset();else{
    ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
    ctx.filter='none';ctx.shadowBlur=0;ctx.shadowOffsetX=0;ctx.shadowOffsetY=0;
  }}catch{}
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality=currentQuality?.().imageSmoothing||'medium';
}
function installSafeDrawImage(){
  const native=ctx.drawImage.bind(ctx);let skipped=0;
  ctx.drawImage=(source,...args)=>{
    if(!source||!sheetWidth(source))return;
    const sourceScale=Number(source.__sourceScale||1);
    if(sourceScale!==1&&args.length===8){
      args[0]*=sourceScale;args[1]*=sourceScale;args[2]*=sourceScale;args[3]*=sourceScale;
    }
    try{return native(source,...args);}catch(error){
      skipped++;game.release.skippedDraws=skipped;
      if(skipped<4)console.warn('Skipped invalid drawImage',error);
    }
  };
}
installSafeDrawImage();

function roundedRect(x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r);}
function text3D(text,x,y,size,front,side,depth=4){
  ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font=`900 ${size}px Arial Black,Arial,sans-serif`;
  for(let i=depth;i>0;i--){ctx.fillStyle=side;ctx.fillText(text,x+i*.55,y+i*.75);}
  ctx.lineWidth=Math.max(1,size*.025);ctx.strokeStyle='rgba(255,255,255,.45)';
  ctx.strokeText(text,x,y);ctx.fillStyle=front;ctx.fillText(text,x,y);ctx.restore();
}
function initAudio(){
  if(game.audio||game.muted)return;
  try{game.audio=new(window.AudioContext||window.webkitAudioContext)();}catch{}
}
function tone(freq,duration,type='sine',volume=.03){
  if(game.muted)return;initAudio();if(!game.audio)return;
  const o=game.audio.createOscillator(),g=game.audio.createGain();
  o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(volume,game.audio.currentTime);
  g.gain.exponentialRampToValueAtTime(.0001,game.audio.currentTime+duration);
  o.connect(g);g.connect(game.audio.destination);o.start();o.stop(game.audio.currentTime+duration);
}
function chord(freqs,duration=.22,volume=.025){
  freqs.forEach((f,i)=>setTimeout(()=>tone(f,duration,'triangle',volume),i*35));
}
function haptic(ms=20){
  if(!game.settings.haptics)return;
  try{navigator.vibrate?.(ms);}catch{}
}
function addShake(amount){
  const limit=CFG.showcase?.maxShake||4.2;
  const adjusted=Math.min(limit,Math.max(0,amount*.52));
  game.shake=Math.min(limit,game.shake+adjusted);
  haptic(Math.round(adjusted*1.4));
}
function popup(text,color,x,y){spawnPopup({text,color,x,y,life:1,maxLife:1});}
function particles(x,y,color,count=10,power=1){
  if(!game.settings.particles)return;
  const motionScale=game.settings.reducedMotion?.45:1;
  count=Math.max(1,Math.round(count*currentQuality().particleScale*motionScale));
  for(let i=0;i<count;i++)spawnParticle({
    x,y,vx:(Math.random()*2-1)*115*power,vy:(-50-Math.random()*120)*power,
    life:.35+Math.random()*.45,maxLife:.8,size:3+Math.random()*7,color
  });
}
function footstepBurst(x,y,vx,vy){
  if(!game.settings.particles||game.settings.batterySaver||game.settings.reducedMotion)return;
  const count=Math.max(1,Math.round(5*currentQuality().particleScale));
  for(let i=0;i<count;i++)spawnParticle({
    x:x+(Math.random()*2-1)*12,y:y+(Math.random()*2-1)*5,
    vx:-vx*.08+(Math.random()*2-1)*30,vy:-18-Math.random()*30,
    life:.22+Math.random()*.22,maxLife:.45,size:3+Math.random()*5,
    color:'rgba(238,250,255,.86)'
  });
}
function steamBurst(x,y,count=8){
  if(!game.settings.particles)return;
  count=Math.max(1,Math.round(count*currentQuality().particleScale));
  for(let i=0;i<count;i++)spawnParticle({
    x:x+(Math.random()*2-1)*18,y:y+(Math.random()*2-1)*8,
    vx:(Math.random()*2-1)*24,vy:-40-Math.random()*75,
    life:.45+Math.random()*.45,maxLife:.9,size:7+Math.random()*11,
    color:'rgba(245,252,255,.72)'
  });
}
function metalSparkBurst(x,y,count=8){
  if(!game.settings.particles)return;
  count=Math.max(1,Math.round(count*currentQuality().particleScale));
  for(let i=0;i<count;i++)spawnParticle({
    x,y,vx:(Math.random()*2-1)*100,vy:-35-Math.random()*85,
    life:.18+Math.random()*.24,maxLife:.42,size:2+Math.random()*4,
    color:'rgba(255,229,120,.95)'
  });
}
function spring(value,velocity,target,frequency,dt){
  const omega=2*Math.PI*frequency,f=1+2*dt*omega,oo=omega*omega;
  const hoo=dt*oo,hhoo=dt*hoo,det=1/(f+hhoo);
  return{value:(f*value+dt*velocity+hhoo*target)*det,velocity:(velocity+hoo*(target-value))*det};
}
function setCameraCue(x,y,duration=.75,zoom=1.08){
  game.cameraCue={x,y,time:0,duration,zoom};
}

function showcaseDefinition(id){
  return CFG.showcase?.events?.[id]||null;
}
function showcaseTimeScale(){
  if(game.settings.reducedMotion)return 1;
  return game.showcase.active?.slowmo||1;
}
function queueShowcase(id,x,y,extra={}){
  if(game.settings&&game.settings.cinematics===false&&!extra.force)return;
  const definition=showcaseDefinition(id);if(!definition)return;
  const once=extra.once??definition.once;
  if(once&&game.showcase.seen[id])return;
  if(once)game.showcase.seen[id]=true;
  const motion=game.settings?.reducedMotion?
    {duration:Math.min(1.25,definition.duration),zoom:1,slowmo:1}:{};
  game.showcase.queue.push(Object.assign({
    id,x,y,title:definition.title,subtitle:definition.subtitle,
    color:definition.color,duration:definition.duration,zoom:definition.zoom,
    slowmo:definition.slowmo||1,age:0
  },motion,extra));
  if(game.showcase.queue.length>6)game.showcase.queue.shift();
}
function startNextShowcase(){
  if(game.showcase.active||!game.showcase.queue.length)return;
  const item=game.showcase.queue.shift();
  item.age=0;game.showcase.active=item;game.stats.showcaseEvents++;
  updateTasks();
  const scaledDuration=Math.max(.28,item.duration*(item.slowmo||1));
  setCameraCue(item.x,item.y,scaledDuration,item.zoom||1);
  game.flash=Math.max(game.flash,.055);
  addShake(item.id==='perfectHam'||item.id==='truckComplete'?4:2.2);
  if(item.id==='perfectHam')chord([523,659,784,1046],.25,.032);
  else if(item.id==='upgrade')chord([520,780,1040],.15,.022);
  else chord([392,523,659],.13,.018);
}
function updateShowcase(dt){
  const s=game.showcase;s.playTime+=dt;
  if(s.active){
    s.active.age+=dt;
    if(s.active.age>=s.active.duration){
      s.active=null;
      s.queueGap=CFG.showcase.queueGap||.18;
    }
  }else if(s.queueGap>0)s.queueGap-=dt;
  else startNextShowcase();

  for(let i=s.upgradeFx.length-1;i>=0;i--){
    const fx=s.upgradeFx[i];fx.age+=dt;
    if(fx.age>=fx.duration)s.upgradeFx.splice(i,1);
  }

  s.comboTimer=Math.max(0,s.comboTimer-dt);
  if(s.comboTimer<=0)s.combo=0;
  s.bestCombo=Math.max(s.bestCombo,s.combo);
  game.stats.bestCombo=Math.max(game.stats.bestCombo||0,s.bestCombo);

  updateCustomerRush(dt);
  checkShowcaseMilestones();
}
function startUpgradeTransformation(label,x,y,level,color='#5ee8f2'){
  game.showcase.upgradeFx.push({
    x,y,label,level,color,age:0,duration:CFG.showcase.upgradeDuration||2.6
  });
  if(game.showcase.upgradeFx.length>5)game.showcase.upgradeFx.shift();
  queueShowcase('upgrade',x,y-40,{title:`${label} Lv.${level}`,subtitle:'零件飞入 · 设备功率提升',color,once:false});
}
function currentMaxStock(){
  return Math.max(
    game.raw,game.cooked,game.giant.output,game.counterStock,
    game.premium.cheese.output,game.premium.cheese.stock,
    game.premium.spicy.output,game.premium.spicy.stock,
    game.ham.baconSupply,game.ham.spiceSupply
  );
}
function checkShowcaseMilestones(){
  const stock=currentMaxStock();
  if(stock>=60&&!game.showcase.seen.meatMountain){
    queueShowcase('meatMountain',game.player.x,game.player.y-70,{once:true});
  }
  if(game.player.inventory>=30&&!game.showcase.seen.cargoTower){
    queueShowcase('cargoTower',game.player.x,game.player.y-135,{once:true});
  }
}
function startCustomerRush(){
  const rush=game.showcase.rush;
  rush.active=true;rush.remaining=CFG.showcase.rush.duration;rush.spawnTimer=0;
  game.stats.customerRushes++;updateTasks();
  queueShowcase('customerRush',1080,1370,{once:false});
  popup('顾客高峰开始！','#43dc82',1080,1300);
}
function updateCustomerRush(dt){
  const rush=game.showcase.rush;
  if(rush.active){
    rush.remaining-=dt;rush.spawnTimer-=dt;
    if(rush.spawnTimer<=0){
      rush.spawnTimer=CFG.showcase.rush.spawnInterval;
      const activeCount=game.customers.filter(c=>c.state!=='leave').length;
      if(activeCount<Math.max(10,currentQuality().maxCustomers+4)){
        const vip=Math.random()<CFG.showcase.rush.vipChance;
        spawnCustomer(vip);
        if(vip)queueShowcase('vipCustomer',customerPath[0].x,customerPath[0].y,{once:false});
      }
    }
    if(rush.remaining<=0){
      rush.active=false;rush.timer=CFG.showcase.rush.interval;
      popup('顾客高峰结束','#5ee8f2',1080,1300);
    }
  }else{
    rush.timer-=dt;
    if(rush.timer<=0&&game.mode==='play')startCustomerRush();
  }
}
function registerCustomerSale(customer){
  const s=game.showcase;
  if(!s.seen.firstSale)queueShowcase('firstSale',customer.x,customer.y-60,{once:true});
  s.combo=s.comboTimer>0?s.combo+1:1;
  s.comboTimer=CFG.showcase.rush.comboWindow;
  s.bestCombo=Math.max(s.bestCombo,s.combo);
  game.stats.bestCombo=Math.max(game.stats.bestCombo||0,s.bestCombo);
  const comboBonus=Math.min(CFG.showcase.rush.maxComboBonus,
    Math.max(0,s.combo-1)*CFG.showcase.rush.comboBonusPerStep);
  if(customer.vip){
    game.stats.vipServed++;
    particles(customer.x,customer.y-80,'#ffd45a',20,1);
  }
  return 7+comboBonus+(customer.vip?CFG.showcase.rush.vipTip:0);
}

const saveManager=new V8.SaveManager(GCFG.saveKey,GCFG.version);
const sceneManager=new V8.SceneManager('start');
const particlePool=new V8.ObjectPool(
  ()=>({x:0,y:0,vx:0,vy:0,life:0,maxLife:1,size:1,color:'#fff'}),
  p=>{p.x=p.y=p.vx=p.vy=p.life=0;p.maxLife=1;p.size=1;p.color='#fff';},
  180
);
const flightPool=new V8.ObjectPool(
  ()=>({type:'',x0:0,y0:0,x1:0,y1:0,age:0,duration:0,height:0,spin:0,scale:1,targetKind:null,targetRef:null,done:null,amount:0,resolved:false}),
  item=>{item.type='';item.x0=item.y0=item.x1=item.y1=item.age=item.duration=item.height=item.spin=item.amount=0;item.scale=1;item.targetKind=item.targetRef=item.done=null;item.resolved=false;},
  48
);
const popupPool=new V8.ObjectPool(
  ()=>({text:'',color:'#fff',x:0,y:0,life:0,maxLife:1}),
  p=>{p.text='';p.color='#fff';p.x=p.y=p.life=0;p.maxLife=1;},
  32
);

const LEGACY_SAVE_KEYS=['snowSausageFactoryV25','snowSausageFactoryV24','snowSausageFactoryV23','snowSausageFactoryV22','snowSausageFactoryV21','snowSausageFactoryV20','snowSausageFactoryV19','snowSausageFactoryV18','snowSausageFactoryV17','snowSausageFactoryV16','snowSausageFactoryV15','snowSausageFactoryV14','snowSausageFactoryV13','snowSausageFactoryV12','snowSausageFactoryV11','snowSausageFactoryV10','snowSausageFactoryV9','snowSausageFactoryV8'];
function legacyProgress(){
  const direct=saveManager.load();if(direct)return direct;
  for(const key of LEGACY_SAVE_KEYS){
    try{
      const record=JSON.parse(localStorage.getItem(key)||'null');
      if(record?.payload){
        const migrated=record.payload;
        migrated.__migratedFrom=key;
        return migrated;
      }
    }catch{}
  }
  return null;
}
const bootProgress=legacyProgress();
function localDateKey(date=new Date()){
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
function daysBetween(a,b){
  const aa=new Date(a+'T00:00:00'),bb=new Date(b+'T00:00:00');
  return Math.round((bb-aa)/86400000);
}
function defaultCommercial(){return{
  modal:null,adBusy:false,adMessage:'',update:null,
  daily:{lastClaimDate:'',dayIndex:0},offline:{seconds:0,reward:0,claimed:true},
  boostRemaining:0,selectedSkin:'arctic',ownedSkins:{arctic:true,honey:false,aurora:false}
};}
function mergeCommercial(saved){
  const result=defaultCommercial(),source=saved||{};
  result.daily=Object.assign(result.daily,source.daily||{});
  result.offline=Object.assign(result.offline,source.offline||{});
  result.boostRemaining=Math.max(0,source.boostRemaining||0);
  result.selectedSkin=source.selectedSkin||'arctic';
  result.ownedSkins=Object.assign(result.ownedSkins,source.ownedSkins||{});
  return result;
}
function offlineRate(progress){
  const cfg=CFG.commercial.offline;let rate=cfg.basePerMinute;
  const regions=progress?.regions||{};for(const [id,bonus] of Object.entries(cfg.regionBonuses))if(regions[id])rate+=bonus;
  const workers=Object.values(progress?.staff||{}).filter(worker=>worker?.hired).length;
  return rate+workers*cfg.staffBonusPerWorker;
}
function calculateOffline(saved){
  const cfg=CFG.commercial.offline,last=saved?.lastActiveAt||Date.now();
  const seconds=clamp(Math.floor((Date.now()-last)/1000),0,cfg.maximumSeconds);
  if(seconds<cfg.minimumSeconds)return{seconds:0,reward:0,claimed:true};
  const reward=Math.min(cfg.maximumReward,Math.floor(seconds/60*offlineRate(saved)));
  return{seconds,reward,claimed:reward<=0};
}
function formatDuration(seconds){const h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60);return h?`${h}小时${m}分`:`${Math.max(1,m)}分钟`;}
function canClaimDaily(){return game.commercial.daily.lastClaimDate!==localDateKey();}
function dailyRewardValue(){return CFG.commercial.dailyRewards[game.commercial.daily.dayIndex%CFG.commercial.dailyRewards.length];}
function claimDaily(){
  if(!canClaimDaily())return;
  const today=localDateKey(),last=game.commercial.daily.lastClaimDate;
  if(last){const diff=daysBetween(last,today);game.commercial.daily.dayIndex=diff===1?(game.commercial.daily.dayIndex+1)%7:0;}
  const reward=dailyRewardValue();game.money+=reward;game.commercial.daily.lastClaimDate=today;
  analytics.track('daily_claim',{day:game.commercial.daily.dayIndex+1,reward});
  popup('每日奖励 +$'+reward,'#ffd45a',game.player.x,game.player.y-90);chord([660,880,1040],.18,.025);persistProgress();
}
function legacyProductionMultiplier(){
  return 1+Math.min(
    CFG.retention.season.maximumProductionBonus,
    game.retention.newGamePlus*CFG.retention.season.newGamePlusProductionBonus
  );
}
function productionMultiplier(){
  const boost=game.commercial.boostRemaining>0?(CFG.commercial.rewardedPlacements.productionBoost.multiplier||2):1;
  return boost*legacyProductionMultiplier();
}
function legacyIncomeMultiplier(){
  return 1+Math.min(
    CFG.retention.season.maximumIncomeBonus,
    game.retention.medals*CFG.retention.season.medalIncomeBonus+
    game.retention.newGamePlus*CFG.retention.season.newGamePlusIncomeBonus
  );
}
function skinConfig(){return CFG.commercial.skins.find(s=>s.id===game.commercial.selectedSkin)||CFG.commercial.skins[0];}
function openCommercialModal(type){game.commercial.modal=type;game.joy.active=false;game.player.vx=0;game.player.vy=0;analytics.track('commercial_open',{type});}
function closeCommercialModal(){game.commercial.modal=null;game.commercial.adBusy=false;game.commercial.adMessage='';persistProgress();}
async function rewardedAction(placement){
  if(game.commercial.adBusy)return;game.commercial.adBusy=true;game.commercial.adMessage='正在播放激励内容…';
  const result=await commercialBridge.showRewarded(placement);game.commercial.adBusy=false;
  if(!result.completed){game.commercial.adMessage='未完成，未发放奖励';return;}
  if(placement==='offlineDouble')claimOffline(true);
  if(placement==='productionBoost'){
    game.commercial.boostRemaining=Math.max(game.commercial.boostRemaining,CFG.commercial.rewardedPlacements.productionBoost.seconds);
    game.commercial.adMessage='生产速度已提升至2倍';popup('生产加速 2分钟','#5ee8f2',game.player.x,game.player.y-90);
  }
  if(placement==='instantCash'){
    const cash=CFG.commercial.rewardedPlacements.instantCash.cash;game.money+=cash;game.commercial.adMessage='应急订单 +$'+cash;popup('+$'+cash,'#43dc82',game.player.x,game.player.y-90);
  }
  persistProgress();
}
function claimOffline(doubleReward=false){
  const offline=game.commercial.offline;if(offline.claimed||offline.reward<=0)return;
  const reward=offline.reward*(doubleReward?2:1);game.money+=reward;game.totalIncome+=reward;offline.claimed=true;
  analytics.track('offline_claim',{seconds:offline.seconds,reward,doubleReward});
  popup('离线收益 +$'+reward,'#43dc82',game.player.x,game.player.y-90);offline.reward=0;closeCommercialModal();persistProgress();
}
function chooseSkin(id){
  const skin=CFG.commercial.skins.find(item=>item.id===id);if(!skin)return;
  if(game.commercial.ownedSkins[id]){game.commercial.selectedSkin=id;analytics.track('skin_select',{id});persistProgress();return;}
  if(game.money<skin.cost){game.commercial.adMessage=`需要 $${skin.cost}`;return;}
  game.money-=skin.cost;game.commercial.ownedSkins[id]=true;game.commercial.selectedSkin=id;
  analytics.track('skin_unlock',{id,cost:skin.cost});game.commercial.adMessage=skin.label+'已解锁';persistProgress();
}

function qualityKey(){
  if(game.release.safeMode||game.settings.batterySaver)return'low';
  return game.settings.quality==='auto'?game.performance.effectiveQuality:game.settings.quality;
}
function currentQuality(){
  return GCFG.quality[qualityKey()]||GCFG.quality.balanced||GCFG.quality.high;
}
function setMode(mode){
  game.mode=mode;sceneManager.set(mode);
  if(mode!=='pause')game.release.panelOpen=false;
  if(mode!=='play'){releaseJoystick?.();game.retention.modal=false;}
}

function detectDeviceTier(){
  const memory=Number(navigator.deviceMemory||0),cores=Number(navigator.hardwareConcurrency||0);
  if((memory&&memory<=CFG.release.device.lowMemoryGB)||(cores&&cores<=CFG.release.device.lowCoreCount))return'low';
  if(memory>=CFG.release.device.highMemoryGB&&cores>=CFG.release.device.highCoreCount)return'high';
  return CFG.release.device.defaultTier||'balanced';
}
function controlMetrics(){
  const cfg=CFG.release.input,large=!!game.settings.largeControls;
  return{
    radius:large?cfg.largeRadius:cfg.baseRadius,
    knob:large?cfg.largeKnobRadius:cfg.knobRadius,
    max:large?cfg.largeMaxDistance:cfg.maxDistance,
    deadzone:cfg.deadzone
  };
}
function currentReleaseCaps(){
  if(game.release.safeMode||game.settings.batterySaver)return CFG.release.caps.safe;
  return CFG.release.caps[qualityKey()]||CFG.release.caps.balanced;
}
function trimArrayWithPool(array,max,pool){
  while(array.length>max){
    const item=array.shift();
    pool?.release?.(item);
  }
}
function normalizeRuntimeState(){
  const cap=CFG.release.health.inventoryHardCap;
  for(const key of ['raw','ovenQueue','cooked','counterStock','cashPile']){
    game[key]=validateNumber(game[key],0,0,key==='cashPile'?CFG.release.health.moneyHardCap:cap);
  }
  game.money=validateNumber(game.money,0,0,CFG.release.health.moneyHardCap);
  game.totalIncome=validateNumber(game.totalIncome,0,0,CFG.release.health.moneyHardCap);
  game.player.inventory=validateNumber(game.player.inventory,0,0,200);
  game.player.x=validateNumber(game.player.x,GCFG.player.startX,195,WORLD_W-195);
  game.player.y=validateNumber(game.player.y,GCFG.player.startY,300,WORLD_H-125);
  game.giant.output=validateNumber(game.giant.output,0,0,cap);
  game.premium.cheese.output=validateNumber(game.premium.cheese.output,0,0,cap);
  game.premium.cheese.stock=validateNumber(game.premium.cheese.stock,0,0,cap);
  game.premium.spicy.output=validateNumber(game.premium.spicy.output,0,0,cap);
  game.premium.spicy.stock=validateNumber(game.premium.spicy.stock,0,0,cap);
}
function trimRuntimePools(force=false){
  normalizeRuntimeState();
  const caps=currentReleaseCaps();
  trimArrayWithPool(game.particles,caps.particles,particlePool);
  trimArrayWithPool(game.flyItems,caps.flights,flightPool);
  trimArrayWithPool(game.popups,caps.popups,popupPool);
  if(game.customers.length>caps.customers){
    const leaving=game.customers.filter(customer=>customer.state==='leave');
    while(game.customers.length>caps.customers&&leaving.length){
      const customer=leaving.shift(),index=game.customers.indexOf(customer);
      if(index>=0)game.customers.splice(index,1);
    }
  }
  if(game.logistics.beltItems.length>caps.beltItems){
    const overflow=game.logistics.beltItems.splice(caps.beltItems);
    for(const item of overflow)finishBeltItem(item);
  }
  game.release.lastCapTrim=force?performance.now():game.release.lastCapTrim;
}
function validateNumber(value,fallback,min=0,max=CFG.release.health.inventoryHardCap){
  return Number.isFinite(value)?clamp(value,min,max):fallback;
}
function sanitizeLoadedProgress(saved){
  if(!saved||typeof saved!=='object')return null;
  const copy=clone(saved);
  for(const key of ['money','totalIncome']){
    copy[key]=validateNumber(copy[key],0,0,CFG.release.health.moneyHardCap);
  }
  for(const key of ['raw','ovenQueue','cooked','counterStock']){
    copy[key]=validateNumber(copy[key],key==='raw'?10:0);
  }
  if(copy.player){
    copy.player.x=validateNumber(copy.player.x,GCFG.player.startX,195,WORLD_W-195);
    copy.player.y=validateNumber(copy.player.y,GCFG.player.startY,300,WORLD_H-125);
    copy.player.capacity=validateNumber(copy.player.capacity,GCFG.player.capacity,1,200);
    copy.player.maxSpeed=validateNumber(copy.player.maxSpeed,GCFG.player.speed,120,900);
  }
  if(copy.logistics?.beltItems){
    copy.logistics.beltItems=copy.logistics.beltItems
      .filter(item=>item&&Array.isArray(item.path)&&item.path.length>=2)
      .slice(0,CFG.release.caps.high.beltItems)
      .map(item=>Object.assign(item,{progress:validateNumber(item.progress,0,0,CFG.release.health.maxBeltProgress)}));
  }
  return copy;
}
function setResumeNotice(message,seconds=CFG.release.resume.toastSeconds){
  game.release.resumeMessage=message;
  game.release.resumeToast=seconds;
}
function updateQaStabilityStress(dt){
  if(!game.release.stressActive)return;
  game.release.stressTimer-=dt;game.release.stressPulse-=dt;
  if(game.release.stressPulse<=0){
    game.release.stressPulse=.12;
    for(let i=0;i<5;i++)spawnParticle({
      x:game.player.x+(Math.random()*2-1)*180,
      y:game.player.y+(Math.random()*2-1)*130,
      vx:(Math.random()*2-1)*90,vy:-30-Math.random()*80,
      life:.5,maxLife:.5,size:4+Math.random()*5,color:i%2?'#5ee8f2':'#ffd45a'
    });
    if(Math.random()<.18)spawnPopup({
      text:'压力测试',color:'#c895ff',x:game.player.x+(Math.random()*2-1)*120,
      y:game.player.y-100,life:.7,maxLife:.7
    });
    if(Math.random()<.08)spawnCustomer(Math.random()<.2);
  }
  if(game.release.stressTimer<=0){
    game.release.stressActive=false;
    setResumeNotice(`压力测试完成 · ${game.performance.fps} FPS · ${game.release.safeMode?'稳定模式已接管':'无需降级'}`,5);
    persistProgress();
  }
}
function toggleQaStabilityStress(){
  if(!game.qa)return;
  game.release.stressActive=!game.release.stressActive;
  game.release.stressTimer=game.release.stressActive?30:0;
  game.release.stressPulse=0;
  setResumeNotice(game.release.stressActive?'30秒稳定性压力测试开始':'压力测试已停止',4);
}
function updateReleaseGovernor(dt){
  const perf=game.performance,gov=CFG.release.governor;
  game.release.sessionSeconds+=dt;
  game.release.trimTimer+=dt;game.release.heartbeat+=dt;
  game.release.resumeToast=Math.max(0,game.release.resumeToast-dt);
  updateQaStabilityStress(dt);

  if(perf.fps<gov.emergencyBelowFps||(perf.sampleLongFrames||0)>=gov.maxLongFramesPerSample){
    perf.emergencySeconds+=dt;perf.recoverSeconds=0;
  }else if(perf.fps>=gov.recoverAboveFps){
    perf.recoverSeconds+=dt;perf.emergencySeconds=Math.max(0,perf.emergencySeconds-dt*.5);
  }else{
    perf.emergencySeconds=Math.max(0,perf.emergencySeconds-dt*.25);
    perf.recoverSeconds=Math.max(0,perf.recoverSeconds-dt*.25);
  }

  if(perf.emergencySeconds>=gov.emergencySeconds&&!game.release.safeMode){
    game.release.safeMode=true;perf.effectiveQuality='low';perf.emergencySeconds=0;
    setResumeNotice('已进入稳定模式：减少特效和顾客数量');
    trimRuntimePools(true);
  }else if(game.release.safeMode&&!game.settings.batterySaver&&perf.recoverSeconds>=gov.recoverSeconds){
    game.release.safeMode=false;perf.recoverSeconds=0;
    if(game.settings.quality==='auto')perf.effectiveQuality=game.release.deviceTier==='high'?'high':'balanced';
    setResumeNotice('性能已恢复，退出稳定模式');
  }

  if(game.release.trimTimer>=gov.trimIntervalSeconds){
    game.release.trimTimer=0;trimRuntimePools();
  }
  if(game.release.heartbeat>=CFG.release.save.heartbeatSeconds){
    game.release.heartbeat=0;
    if(game.mode==='play')persistProgress();
  }
}

function defaultSettings(){
  return{
    quality:'auto',particles:true,haptics:true,showFps:false,cinematics:true,
    batterySaver:false,leftHanded:false,largeControls:false,reducedMotion:false,
    closeCamera:true
  };
}
game.settings=Object.assign(defaultSettings(),bootProgress?.settings||{});
game.release.deviceTier=detectDeviceTier();
if(!bootProgress&&game.release.deviceTier==='low'){
  game.performance.effectiveQuality='low';
  game.settings.particles=false;
}else game.performance.effectiveQuality=game.release.deviceTier==='high'?'high':'balanced';
const saveStatus=saveManager.status?.()||{source:'none',recovered:false};
game.release.saveRecovered=!!saveStatus.recovered;
game.release.saveSource=saveStatus.source||'none';
if(game.release.saveRecovered)setResumeNotice('已从备用存档恢复进度');
game.qa=new URLSearchParams(location.search).has('qa');
if(game.qa)game.settings.showFps=true;
game.hasSave=!!bootProgress;
game.commercial=mergeCommercial(bootProgress?.commercial);
game.commercial.offline=calculateOffline(bootProgress);
function updateAutoQuality(dt){
  const perf=game.performance;
  if(game.release.safeMode||game.settings.batterySaver){
    perf.effectiveQuality='low';return;
  }
  if(game.settings.quality!=='auto')return;
  if(perf.fps<GCFG.performance.degradeBelowFps){perf.lowSeconds+=dt;perf.highSeconds=0;}
  else if(perf.fps>GCFG.performance.upgradeAboveFps){perf.highSeconds+=dt;perf.lowSeconds=0;}
  else{perf.lowSeconds=Math.max(0,perf.lowSeconds-dt*.5);perf.highSeconds=Math.max(0,perf.highSeconds-dt*.5);}
  const order=['low','balanced','high'];let index=order.indexOf(perf.effectiveQuality);
  if(perf.lowSeconds>=3&&index>0){perf.effectiveQuality=order[index-1];perf.lowSeconds=0;ctx.imageSmoothingQuality=currentQuality().imageSmoothing;}
  if(perf.highSeconds>=8&&index<2){perf.effectiveQuality=order[index+1];perf.highSeconds=0;ctx.imageSmoothingQuality=currentQuality().imageSmoothing;}
}

function progressSnapshot(){
  return{
    releaseVersion:GCFG.version,lastActiveAt:Date.now(),commercial:game.commercial,
    settings:game.settings,goal:game.goal,
    retention:retentionSnapshot(),
    money:game.money,
    totalIncome:game.totalIncome,
    raw:game.raw,
    ovenQueue:game.ovenQueue,
    cooked:game.cooked,
    counterStock:game.counterStock,
    player:{x:game.player.x,y:game.player.y,maxSpeed:game.player.maxSpeed,capacity:game.player.capacity},
    rawRate:game.rawRate,
    ovenRate:game.ovenRate,
    upgrades:game.upgrades,
    premium:game.premium,giant:game.giant,logistics:game.logistics,ham:game.ham,
    showcase:{seen:game.showcase.seen,playTime:game.showcase.playTime,rush:game.showcase.rush,bestCombo:game.showcase.bestCombo,lastStockStage:game.showcase.lastStockStage},
    regions:game.regions,staff:game.staff,stats:game.stats,task:game.task,operations:game.operations,guide:game.guide,
    region:{unlocked:game.region.unlocked,bonusSales:game.region.bonusSales}
  };
}
function persistProgress(){
  game.hasSave=saveManager.save(progressSnapshot());
  const status=saveManager.status?.()||{};
  game.release.saveSource=status.source||'none';
  game.release.saveRecovered=!!status.recovered;
  if(!game.hasSave)game.release.lastHealthMessage='存档写入失败';
}
function applyProgress(saved){
  saved=sanitizeLoadedProgress(saved);
  if(!saved)return;
  game.settings=Object.assign(defaultSettings(),saved.settings||{});
  game.goal=Math.max(CFG.retention.season.baseGoal,saved.goal||CFG.retention.season.baseGoal);
  if(saved.retention){
    game.retention=Object.assign(game.retention,clone(saved.retention),{
      modal:false,banner:null,updateTimer:0
    });
  }
  game.money=Math.max(0,saved.money||0);
  game.totalIncome=Math.max(0,saved.totalIncome||0);
  game.raw=Math.max(0,saved.raw??10);
  game.ovenQueue=Math.max(0,saved.ovenQueue||0);
  game.cooked=Math.max(0,saved.cooked||0);
  game.counterStock=Math.max(0,saved.counterStock||0);
  game.rawRate=Math.max(.25,saved.rawRate||1);
  game.ovenRate=Math.max(.25,saved.ovenRate||1.28);
  if(saved.upgrades)game.upgrades=clone(saved.upgrades);
  if(saved.premium)game.premium=clone(saved.premium);
  if(saved.giant)game.giant=Object.assign(game.giant,clone(saved.giant));
  if(saved.logistics)game.logistics=Object.assign(game.logistics,clone(saved.logistics),{beltItems:clone(saved.logistics.beltItems||[])});
  if(saved.ham)game.ham=Object.assign(game.ham,clone(saved.ham),{
    order:Object.assign(game.ham.order,clone(saved.ham.order||{}))
  });
  if(saved.showcase){
    game.showcase.seen=Object.assign({},saved.showcase.seen||{});
    game.showcase.playTime=Math.max(0,saved.showcase.playTime||0);
    game.showcase.rush=Object.assign(game.showcase.rush,clone(saved.showcase.rush||{}),{active:false,remaining:0,spawnTimer:0});
    game.showcase.bestCombo=Math.max(0,saved.showcase.bestCombo||0);
    game.showcase.lastStockStage=Math.max(0,saved.showcase.lastStockStage||0);
  }
  if(saved.regions)game.regions=Object.assign(game.regions,clone(saved.regions));
  if(saved.staff)game.staff=clone(saved.staff);
  if(saved.stats)game.stats=Object.assign(game.stats,clone(saved.stats));
  if(saved.task)game.task=clone(saved.task);
  if(saved.operations)game.operations=Object.assign(game.operations,saved.operations);
  if(saved.guide)game.guide=clone(saved.guide);
  game.commercial=mergeCommercial(saved.commercial);
  game.commercial.offline=calculateOffline(saved);
  if(saved.player){
    game.player.x=game.player.prevX=clamp(saved.player.x||GCFG.player.startX,195,WORLD_W-195);
    game.player.y=game.player.prevY=clamp(saved.player.y||GCFG.player.startY,300,WORLD_H-125);
    game.player.maxSpeed=saved.player.maxSpeed||GCFG.player.speed;
    game.player.capacity=saved.player.capacity||GCFG.player.capacity;
  }
  if(saved.region?.unlocked){
    game.region.unlocked=true;game.region.unlocking=false;game.region.gateAlpha=0;game.regions.packing=true;
  }
  game.region.bonusSales=saved.region?.bonusSales||0;
}
function clearTransientPools(){
  for(const p of game.particles)particlePool.release(p);
  for(const item of game.flyItems)flightPool.release(item);
  for(const p of game.popups)popupPool.release(p);
  game.particles.length=0;game.flyItems.length=0;game.popups.length=0;
}
function spawnParticle(values){
  if(game.particles.length>=currentReleaseCaps().particles)return;
  game.particles.push(particlePool.acquire(values));
}
function spawnFlightItem(values){
  if(game.flyItems.length>=currentReleaseCaps().flights)return;
  game.flyItems.push(flightPool.acquire(values));
}
function spawnPopup(values){
  if(game.popups.length>=currentReleaseCaps().popups)trimArrayWithPool(game.popups,currentReleaseCaps().popups-1,popupPool);
  game.popups.push(popupPool.acquire(values));
}

function resetGame(fresh=false){
  Object.assign(game,{
    time:0,score:0,earned:0,money:0,cashPile:0,totalIncome:0,
    raw:10,pendingRaw:0,rawTimer:0,rawRate:1,
    ovenQueue:0,ovenTimer:0,ovenRate:1.28,cooked:0,pendingCooked:0,
    counterStock:0,customerTimer:.5,interactionLock:null,shake:0,flash:0,
    premium:{
      cheeseSupply:8,cheeseSupplyTimer:0,chiliSupply:6,chiliSupplyTimer:0,
      cheese:{meat:0,ingredient:0,timer:0,rate:2.5,output:0,stock:0,saleTimer:0},
      spicy:{meat:0,ingredient:0,timer:0,rate:3.0,output:0,stock:0,saleTimer:0}
    },
    giant:{
      state:'empty',inbound:0,total:GCFG.giantLine.baseSlices,remaining:0,output:0,
      cutTimer:0,sizeLevel:0,bladeLevel:0,cycles:0,helpOpen:false,helpSeen:false
    },
    logistics:{
      enabled:true,route:'counter',speedLevel:0,capacityLevel:0,
      rawTimer:0,cookedTimer:0,beltItems:[],jam:false,jamReason:'',
      transferred:0,helpOpen:false,helpSeen:false,routePulse:0
    },
    ham:{
      state:'empty',inbound:0,baconSupply:12,spiceSupply:6,
      baconRestock:0,spiceRestock:0,baconBuffer:0,spiceBuffer:0,
      wrapsDone:0,wrapTimer:0,seasonTimer:0,bakeTimer:0,
      outputType:null,speedLevel:0,qualityLevel:0,cycles:0,
      helpOpen:false,helpSeen:false,
      order:{active:false,timer:CFG.ham.order.firstDelaySeconds,remaining:0,delivered:0,completed:0,failed:0}
    },
    regions:{packing:false,cheese:false,spice:false,export:false,giant:false,logistics:false,ham:false},
    staff:{
      porter:{hired:false,timer:0,cooldown:0},
      chef:{hired:false,timer:0,cooldown:0},
      cashier:{hired:false,timer:0,cooldown:0}
    },
    staffActors:[],stats:{
      baseSold:0,cheeseMade:0,spicyMade:0,upgradesBought:0,staffHired:0,
      giantUnlocked:0,giantOrders:0,giantCycles:0,giantSlicesCollected:0,
      logisticsUnlocked:0,beltTransfers:0,maxVisibleInventory:0,maxCarry:0,
      hamUnlocked:0,hamBlanksOrdered:0,hamBaconLoaded:0,hamSpiceLoaded:0,
      hamsCompleted:0,highQualityHams:0,perfectHams:0,hamTruckOrdersCompleted:0,
      showcaseEvents:0,customerRushes:0,vipServed:0,bestCombo:0
    },
    task:{index:0,flash:0},
    retention:{
      modal:false,dayKey:'',contracts:[],streak:0,completedDay:'',dailyBestCombo:0,
      weeklyChests:0,medals:0,chapterRewards:{},rankRewards:{rookie:true},
      rankId:'rookie',rankIndex:0,lastRankId:'rookie',bestFactoryScore:0,updateTimer:0,
      chapterCompletions:0,newGamePlus:0,seasonComplete:false,
      lastGrade:null,lastGradeMedals:0,endlessRuns:0,seasonStartedAt:Date.now(),activeSeasonSeconds:0,
      banner:null
    },
    showcase:{
      active:null,queue:[],upgradeFx:[],seen:{},playTime:0,
      rush:{timer:CFG.showcase.rush.firstDelay,active:false,remaining:0,spawnTimer:0},
      combo:0,comboTimer:0,bestCombo:0,lastStockStage:0
    },
    operations:{announcementClaimed:false,mailClaimed:{},starterPackClaimed:false,cloudStatus:'本地',lastUpdateCheck:0,lastUpdateMessage:''},
    guide:{active:false,page:0,autoOpened:{cheese:false,spice:false,export:false}},commercial:defaultCommercial(),interactionDwell:{id:null,time:0,required:0},autosaveTimer:0
  });
  game.customers.length=0;clearTransientPools();
  game.machine={
    slicerPulse:0,ovenPulse:0,counterPulse:0,salePulse:0,packerPulse:0,
    cheeseMixerPulse:0,cheeseCounterPulse:0,spiceMixerPulse:0,exportDockPulse:0,
    giantSlicerPulse:0,beltRouterPulse:0,hamWrapperPulse:0,hamTruckPulse:0
  };
  game.padInside={speed:false,capacity:false,slice:false,oven:false};
  game.region={unlocked:false,unlocking:false,unlockTime:0,unlockAt:GCFG.unlockAt,gateAlpha:1,announced:false,bonusSales:0};
  game.goal=CFG.retention.season.baseGoal;
  game.cameraCue=null;
  Object.assign(game.player,{
    x:GCFG.player.startX,y:GCFG.player.startY,prevX:GCFG.player.startX,prevY:GCFG.player.startY,
    vx:0,vy:0,maxSpeed:GCFG.player.speed,direction:0,moving:false,walkClock:0,
    inventoryType:null,inventory:0,capacity:GCFG.player.capacity,
    action:null,actionTime:0,actionDuration:.46,actionCargoType:null,actionCargoCount:0,
    cargoLean:0,cargoLeanV:0,cargoLift:0,cargoLiftV:0,turnTimer:0,footstepTimer:0
  });
  Object.assign(game.camera,{x:GCFG.player.startX,y:GCFG.player.startY,prevX:GCFG.player.startX,prevY:GCFG.player.startY,vx:0,vy:0,zoom:1.125,zoomV:0});
  game.upgrades=clone(CFG.upgrades);
  if(fresh){
    if(fresh!=='preserveMeta')saveManager.clear();
    game.hasSave=false;game.settings=defaultSettings();
  }else applyProgress(legacyProgress());
  if(!fresh&&!game.retention.seasonComplete&&game.commercial.offline.reward>0&&!game.commercial.offline.claimed)game.commercial.modal='offline';
  ctx.imageSmoothingQuality=currentQuality().imageSmoothing;
  setMode(game.retention.seasonComplete?'end':'play');
  ensureDailyContracts();
  if(!game.retention.seasonComplete)queueShowcase('factoryStart',900,900,{once:true});
  initAudio();chord([440,660,880],.16,.032);
}
function activeColliders(){
  const list=baseColliders.filter(rect=>!rect.region||game.regions[rect.region]);
  if(!game.region.unlocked&&!game.region.unlocking)list.push(gateCollider);
  if(!game.regions.giant)list.push({id:'giantLockedGate',x:1655,y:635,w:72,h:235});
  if(!game.regions.ham)list.push({id:'hamLockedGate',x:2092,y:1338,w:166,h:205});
  return list;
}
function circleRectCorrection(cx,cy,r,rect){
  const nearestX=clamp(cx,rect.x,rect.x+rect.w),nearestY=clamp(cy,rect.y,rect.y+rect.h);
  let dx=cx-nearestX,dy=cy-nearestY;
  const distSq=dx*dx+dy*dy;if(distSq>=r*r)return null;
  if(distSq>.0001){
    const dist=Math.sqrt(distSq),push=r-dist;
    return{x:dx/dist*push,y:dy/dist*push};
  }
  const left=Math.abs(cx-rect.x),right=Math.abs(rect.x+rect.w-cx);
  const top=Math.abs(cy-rect.y),bottom=Math.abs(rect.y+rect.h-cy);
  const min=Math.min(left,right,top,bottom);
  if(min===left)return{x:-(r+left),y:0};
  if(min===right)return{x:r+right,y:0};
  if(min===top)return{x:0,y:-(r+top)};
  return{x:0,y:r+bottom};
}
function moveWithCollisions(dx,dy){
  const p=game.player;
  p.x=clamp(p.x+dx,195,WORLD_W-195);
  p.y=clamp(p.y+dy,300,WORLD_H-125);
  for(let iteration=0;iteration<4;iteration++){
    let corrected=false;
    for(const rect of activeColliders()){
      const correction=circleRectCorrection(p.x,p.y,p.radius,rect);
      if(correction){
        p.x+=correction.x;p.y+=correction.y;corrected=true;
        const length=Math.hypot(correction.x,correction.y)||1,nx=correction.x/length,ny=correction.y/length;
        const into=p.vx*nx+p.vy*ny;
        if(into<0){p.vx-=into*nx;p.vy-=into*ny;}
      }
    }
    if(!corrected)break;
  }
}
function readInput(){
  let x=0,y=0;
  if(game.joy.active){
    const metrics=controlMetrics();
    x=(game.joy.x-game.joy.ox)/metrics.max;y=(game.joy.y-game.joy.oy)/metrics.max;
    const raw=Math.hypot(x,y);
    if(raw<metrics.deadzone){x=0;y=0;}
    else if(raw>0){
      const scaled=clamp((raw-metrics.deadzone)/(1-metrics.deadzone),0,1);
      x=x/raw*scaled;y=y/raw*scaled;
    }
  }
  if(game.keys.a||game.keys.arrowleft)x--;
  if(game.keys.d||game.keys.arrowright)x++;
  if(game.keys.w||game.keys.arrowup)y--;
  if(game.keys.s||game.keys.arrowdown)y++;
  const m=Math.hypot(x,y);if(m>1){x/=m;y/=m;}
  return{x,y,magnitude:Math.min(1,m)};
}
function directionIndex(x,y,last){
  if(Math.hypot(x,y)<.08)return last;
  const oct=(Math.round(Math.atan2(y,x)/(Math.PI/4))+8)%8;
  return[6,7,0,1,2,3,4,5][oct];
}
function pointInEllipse(px,py,e){
  const dx=(px-e.x)/e.rx,dy=(py-e.y)/e.ry;
  return dx*dx+dy*dy<=1;
}
function pointSegmentDistance(px,py,ax,ay,bx,by){
  const vx=bx-ax,vy=by-ay,wx=px-ax,wy=py-ay,vv=vx*vx+vy*vy;
  const t=vv?clamp((wx*vx+wy*vy)/vv,0,1):0;
  return Math.hypot(px-(ax+vx*t),py-(ay+vy*t));
}
function insideStation(area,px,py){
  if(area.shape==='circle')return distance(px,py,area.x,area.y)<=area.r;
  if(area.shape==='rect')return px>=area.x&&px<=area.x+area.w&&py>=area.y&&py<=area.y+area.h;
  return pointSegmentDistance(px,py,area.ax,area.ay,area.bx,area.by)<=area.r;
}
function stationDistance(area,px,py){return distance(px,py,area.standX,area.standY);}

function giantOrderCost(){
  return Math.round(GCFG.giantLine.orderCost*Math.pow(1.12,game.giant.sizeLevel));
}
function giantTotalSlices(){
  return GCFG.giantLine.baseSlices+game.giant.sizeLevel*GCFG.giantLine.slicesPerSizeLevel;
}
function giantCutRate(){
  return Math.max(GCFG.giantLine.minimumCutRate,GCFG.giantLine.baseCutRate*Math.pow(.82,game.giant.bladeLevel));
}
function giantSizeUpgradeCost(){return Math.round(160*Math.pow(1.62,game.giant.sizeLevel));}
function giantBladeUpgradeCost(){return Math.round(180*Math.pow(1.62,game.giant.bladeLevel));}
function giantStateLabel(){
  if(game.giant.state==='inbound')return `整根入场 ${Math.round(clamp(game.giant.inbound/GCFG.giantLine.inboundSeconds,0,1)*100)}%`;
  if(game.giant.state==='ready')return '原料就位，等待启动';
  if(game.giant.state==='processing')return `连续切片 ${game.giant.total-game.giant.remaining}/${game.giant.total}`;
  if(game.giant.output>0)return `切片库存 ${game.giant.output}`;
  return `等待订货 $${giantOrderCost()}`;
}


function logisticsRoutes(){
  const routes=['counter'];
  if(game.regions.cheese)routes.push('cheese');
  if(game.regions.spice)routes.push('spice');
  return routes;
}
function logisticsRouteLabel(route=game.logistics.route){
  return route==='cheese'?'芝士工坊':route==='spice'?'辣味工坊':'普通柜台';
}
function cycleLogisticsRoute(){
  const routes=logisticsRoutes();
  const index=Math.max(0,routes.indexOf(game.logistics.route));
  game.logistics.route=routes[(index+1)%routes.length];
  game.logistics.routePulse=1;
}
function logisticsInterval(){
  return Math.max(CFG.logistics.minimumInterval,CFG.logistics.baseInterval*Math.pow(CFG.logistics.speedFactor,game.logistics.speedLevel));
}
function logisticsCapacity(kind){
  const cfg=CFG.logistics.capacities,bonus=game.logistics.capacityLevel*cfg.capacityPerLevel;
  if(kind==='oven')return cfg.ovenBase+bonus;
  if(kind==='counter')return cfg.counterBase+bonus;
  return cfg.recipeBase+bonus;
}
function beltSpeedUpgradeCost(){return Math.round(220*Math.pow(1.58,game.logistics.speedLevel));}
function beltCapacityUpgradeCost(){return Math.round(260*Math.pow(1.58,game.logistics.capacityLevel));}
function pathLength(path){
  let total=0;for(let i=1;i<path.length;i++)total+=Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]);return total;
}
function beltPathFor(dest){
  if(dest==='oven')return clone(CFG.logistics.routes.raw);
  return clone(CFG.logistics.routes.cookedBase).concat(clone(CFG.logistics.routes[dest]).slice(1));
}
function inTransit(dest){
  return game.logistics.beltItems.filter(item=>item.dest===dest).length;
}
function destinationCount(dest){
  if(dest==='oven')return game.ovenQueue;
  if(dest==='counter')return game.counterStock;
  if(dest==='cheese')return game.premium.cheese.meat;
  if(dest==='spice')return game.premium.spicy.meat;
  return 0;
}
function destinationHasRoom(dest){
  return destinationCount(dest)+inTransit(dest)<logisticsCapacity(dest);
}
function startBeltItem(type,dest){
  const path=beltPathFor(dest),length=pathLength(path);
  const worldSpeed=390+game.logistics.speedLevel*72;
  game.logistics.beltItems.push({
    type,dest,path,progress:0,duration:Math.max(.8,length/worldSpeed),
    pulse:Math.random()*TAU
  });
}
function finishBeltItem(item){
  if(item.dest==='oven')game.ovenQueue++;
  else if(item.dest==='counter')game.counterStock++;
  else if(item.dest==='cheese')game.premium.cheese.meat++;
  else if(item.dest==='spice')game.premium.spicy.meat++;
  game.logistics.transferred++;game.stats.beltTransfers++;
  game.machine.beltRouterPulse=1;
}
function updateLogistics(dt){
  if(!game.regions.logistics)return;
  game.logistics.routePulse=Math.max(0,game.logistics.routePulse-dt*1.7);

  for(let i=game.logistics.beltItems.length-1;i>=0;i--){
    const item=game.logistics.beltItems[i];
    item.progress+=dt/item.duration;
    if(item.progress>=1){
      finishBeltItem(item);
      game.logistics.beltItems.splice(i,1);
    }
  }

  const maxStock=Math.max(
    game.raw,game.cooked,game.giant.output,game.counterStock,
    game.premium.cheese.output,game.premium.cheese.stock,
    game.premium.spicy.output,game.premium.spicy.stock
  );
  game.stats.maxVisibleInventory=Math.max(game.stats.maxVisibleInventory||0,maxStock);
  game.stats.maxCarry=Math.max(game.stats.maxCarry||0,game.player.inventory||0);

  game.logistics.jam=false;game.logistics.jamReason='';
  if(!game.logistics.enabled)return;
  const interval=logisticsInterval();

  game.logistics.rawTimer+=dt;
  if(game.logistics.rawTimer>=interval){
    game.logistics.rawTimer=0;
    if(game.giant.output>CFG.logistics.rawReserve){
      if(game.logistics.beltItems.length>=Math.min(CFG.logistics.maxBeltItems,currentReleaseCaps().beltItems)){
        game.logistics.jam=true;game.logistics.jamReason='传送带已满';
      }else if(destinationHasRoom('oven')){
        game.giant.output--;startBeltItem('giantSlice','oven');
      }else{
        game.logistics.jam=true;game.logistics.jamReason='烟熏炉缓存已满';
      }
    }
  }

  game.logistics.cookedTimer+=dt;
  if(game.logistics.cookedTimer>=interval*1.08){
    game.logistics.cookedTimer=0;
    const dest=game.logistics.route;
    if(game.cooked>0){
      if(game.logistics.beltItems.length>=Math.min(CFG.logistics.maxBeltItems,currentReleaseCaps().beltItems)){
        game.logistics.jam=true;game.logistics.jamReason='传送带已满';
      }else if(destinationHasRoom(dest)){
        game.cooked--;startBeltItem('cooked',dest);
      }else{
        game.logistics.jam=true;game.logistics.jamReason=logisticsRouteLabel(dest)+'已满仓';
      }
    }
  }

}


function isHamProduct(type){
  return type==='wrappedHamNormal'||type==='wrappedHamPremium'||type==='wrappedHamPerfect';
}
function hamProductLabel(type){
  if(type==='wrappedHamPerfect')return'完美包裹火腿';
  if(type==='wrappedHamPremium')return'优质包裹火腿';
  return'普通包裹火腿';
}
function hamProductPrice(type){
  if(type==='wrappedHamPerfect')return CFG.ham.prices.perfect;
  if(type==='wrappedHamPremium')return CFG.ham.prices.premium;
  return CFG.ham.prices.normal;
}
function hamWrapInterval(){
  return Math.max(CFG.ham.minimumWrapInterval,CFG.ham.baseWrapInterval*Math.pow(CFG.ham.speedFactor,game.ham.speedLevel));
}
function hamBakeSeconds(){
  return Math.max(CFG.ham.minimumBakeSeconds,CFG.ham.baseBakeSeconds-game.ham.speedLevel*.55);
}
function hamSpeedUpgradeCost(){
  return Math.round(CFG.ham.speedUpgradeCost*Math.pow(1.58,game.ham.speedLevel));
}
function hamQualityUpgradeCost(){
  return Math.round(CFG.ham.qualityUpgradeCost*Math.pow(1.62,game.ham.qualityLevel));
}
function hamRecipeReady(){
  return game.ham.baconBuffer>=CFG.ham.baconRequired&&game.ham.spiceBuffer>=CFG.ham.spiceRequired;
}
function hamChooseQuality(){
  const rule=CFG.ham.qualityRules;
  const perfect=game.ham.speedLevel>=rule.perfectSpeedLevel&&
    game.ham.qualityLevel>=rule.perfectQualityLevel&&
    (!rule.perfectRequiresOrder||game.ham.order.active);
  if(perfect)return'wrappedHamPerfect';
  const premium=game.ham.speedLevel>=rule.premiumSpeedLevel||
    game.ham.qualityLevel>=rule.premiumQualityLevel;
  return premium?'wrappedHamPremium':'wrappedHamNormal';
}
function hamStateLabel(){
  const h=game.ham;
  if(h.state==='inbound')return`火腿胚入场 ${Math.round(clamp(h.inbound/CFG.ham.inboundSeconds,0,1)*100)}%`;
  if(h.state==='loading')return`待配料：肉条 ${h.baconBuffer}/${CFG.ham.baconRequired} · 香料 ${h.spiceBuffer}/${CFG.ham.spiceRequired}`;
  if(h.state==='wrapping')return`包裹 ${h.wrapsDone}/${CFG.ham.baconRequired}`;
  if(h.state==='seasoning')return`香料喷洒 ${Math.round(clamp(h.seasonTimer/CFG.ham.seasonSeconds,0,1)*100)}%`;
  if(h.state==='baking')return`烘烤定型 ${Math.round(clamp(h.bakeTimer/hamBakeSeconds(),0,1)*100)}%`;
  if(h.state==='ready')return`${hamProductLabel(h.outputType)}已完成`;
  return`等待订购火腿胚 $${CFG.ham.blankCost}`;
}
function hamVisualStage(){
  const h=game.ham;
  if(h.state==='empty')return-1;
  if(h.state==='inbound'||h.state==='loading')return 0;
  if(h.state==='wrapping')return Math.min(8,h.wrapsDone);
  if(h.state==='seasoning')return 9;
  if(h.state==='baking')return 10;
  if(h.state==='ready')return h.outputType==='wrappedHamNormal'?10:11;
  return 0;
}
function hamOrderActiveLabel(){
  const order=game.ham.order;
  if(order.active)return`限时订单 ${order.delivered}/${CFG.ham.order.required} · ${Math.ceil(order.remaining)}秒`;
  return`货车将在 ${Math.ceil(Math.max(0,order.timer))}秒后到达`;
}
function startHamTruckOrder(){
  const order=game.ham.order;
  order.active=true;order.remaining=CFG.ham.order.durationSeconds;order.delivered=0;
  game.machine.hamTruckPulse=1;
  popup('雪地货车到达：需要3只火腿','#ff6f7d',2380,2860);
  setCameraCue(2370,2960,1.35,.88);
  particles(2380,2910,'#ff6f7d',28,1.2);addShake(6);chord([392,523,659],.22,.026);
}
function finishHamTruckOrder(){
  const order=game.ham.order;
  order.active=false;order.completed++;order.timer=CFG.ham.order.intervalSeconds;
  game.stats.hamTruckOrdersCompleted++;
  const bonus=CFG.ham.order.completionBonus;
  spawnFlight('cash',2380,2980,zones.cash.x,zones.cash.y,3,{
    duration:.75,height:170,done:'cash',amount:bonus,scale:1.05,stagger:.08
  });
  popup('限时订单完成 +$'+bonus,'#ffd45a',2380,2880);
  queueShowcase('truckComplete',2380,2960,{once:true});
  particles(2380,2950,'#ffd45a',42,1.5);setCameraCue(2380,2960,1.5,.88);
  addShake(9);chord([523,659,784,1046],.3,.035);updateTasks();persistProgress();
}
function failHamTruckOrder(){
  const order=game.ham.order;
  order.active=false;order.failed++;order.timer=CFG.ham.order.intervalSeconds;
  popup('货车订单超时','#ff725e',2380,2910);
  tone(135,.22,'sawtooth',.022);persistProgress();
}

function stationAvailable(id){
  const p=game.player;
  if(id==='raw')return game.raw>0&&(!p.inventoryType||p.inventoryType==='raw')&&p.inventory<p.capacity;
  if(id==='ovenIn')return (p.inventoryType==='raw'||p.inventoryType==='giantSlice')&&p.inventory>0;
  if(id==='ovenOut')return game.cooked>0&&(!p.inventoryType||p.inventoryType==='cooked')&&p.inventory<p.capacity;
  if(id==='counter')return p.inventoryType==='cooked'&&p.inventory>0;
  if(id==='cash')return game.cashPile>0;
  if(id==='packer')return game.regions.packing&&p.inventoryType==='cooked'&&p.inventory>0;
  if(id==='cheeseSupply')return game.regions.cheese&&game.premium.cheeseSupply>0&&(!p.inventoryType||p.inventoryType==='cheese')&&p.inventory<p.capacity;
  if(id==='cheeseMixer')return game.regions.cheese&&p.inventory>0&&(p.inventoryType==='cooked'||p.inventoryType==='cheese');
  if(id==='cheeseOut')return game.regions.cheese&&game.premium.cheese.output>0&&(!p.inventoryType||p.inventoryType==='cheeseSausage')&&p.inventory<p.capacity;
  if(id==='cheeseCounter')return game.regions.cheese&&p.inventoryType==='cheeseSausage'&&p.inventory>0;
  if(id==='chiliSupply')return game.regions.spice&&game.premium.chiliSupply>0&&(!p.inventoryType||p.inventoryType==='chili')&&p.inventory<p.capacity;
  if(id==='spiceMixer')return game.regions.spice&&p.inventory>0&&(p.inventoryType==='cooked'||p.inventoryType==='chili');
  if(id==='spicyOut')return game.regions.spice&&game.premium.spicy.output>0&&(!p.inventoryType||p.inventoryType==='spicyBox')&&p.inventory<p.capacity;
  if(id==='exportDock')return game.regions.spice&&p.inventoryType==='spicyBox'&&p.inventory>0;
  if(id==='hirePorter')return !game.staff.porter.hired&&game.staff.porter.cooldown<=0;
  if(id==='hireChef')return game.regions.cheese&&!game.staff.chef.hired&&game.staff.chef.cooldown<=0;
  if(id==='hireCashier')return game.regions.export&&!game.staff.cashier.hired&&game.staff.cashier.cooldown<=0;
  if(id==='giantOrder')return game.regions.giant&&game.giant.state==='empty';
  if(id==='giantStart')return game.regions.giant&&game.giant.state==='ready';
  if(id==='giantOutput')return game.regions.giant&&game.giant.output>0&&(!p.inventoryType||p.inventoryType==='giantSlice')&&p.inventory<p.capacity;
  if(id==='giantSizeUpgrade')return game.regions.giant&&game.giant.state==='empty'&&game.giant.sizeLevel<5;
  if(id==='giantBladeUpgrade')return game.regions.giant&&game.giant.bladeLevel<5;
  if(id==='beltToggle')return game.regions.logistics;
  if(id==='beltRoute')return game.regions.logistics;
  if(id==='beltSpeedUpgrade')return game.regions.logistics&&game.logistics.speedLevel<5;
  if(id==='beltCapacityUpgrade')return game.regions.logistics&&game.logistics.capacityLevel<5;
  if(id==='hamBaconSupply')return game.regions.ham&&game.ham.state==='loading'&&
    game.ham.baconBuffer<CFG.ham.baconRequired&&game.ham.baconSupply>0&&
    (!p.inventoryType||p.inventoryType==='baconStrip')&&p.inventory<p.capacity;
  if(id==='hamSpiceSupply')return game.regions.ham&&game.ham.state==='loading'&&
    game.ham.spiceBuffer<CFG.ham.spiceRequired&&game.ham.spiceSupply>0&&
    (!p.inventoryType||p.inventoryType==='hamSpice')&&p.inventory<p.capacity;
  if(id==='hamOrderBlank')return game.regions.ham&&game.ham.state==='empty';
  if(id==='hamInput')return game.regions.ham&&game.ham.state==='loading'&&p.inventory>0&&(
    p.inventoryType==='baconStrip'&&game.ham.baconBuffer<CFG.ham.baconRequired||
    p.inventoryType==='hamSpice'&&game.ham.spiceBuffer<CFG.ham.spiceRequired
  );
  if(id==='hamOutput')return game.regions.ham&&game.ham.state==='ready'&&game.ham.outputType&&
    (!p.inventoryType||p.inventoryType===game.ham.outputType)&&p.inventory<p.capacity;
  if(id==='hamExport')return game.regions.ham&&p.inventory>0&&isHamProduct(p.inventoryType);
  if(id==='hamTruck')return game.regions.ham&&game.ham.order.active&&p.inventory>0&&isHamProduct(p.inventoryType);
  if(id==='hamSpeedUpgrade')return game.regions.ham&&game.ham.speedLevel<CFG.ham.maxUpgradeLevel;
  if(id==='hamQualityUpgrade')return game.regions.ham&&game.ham.qualityLevel<CFG.ham.maxUpgradeLevel;
  return false;
}
function nearestAvailableStation(){
  const p=game.player;let best=null,bestDistance=Infinity;
  for(const area of Object.values(stationAreas)){
    if(!stationAvailable(area.id))continue;
    const d=stationDistance(area,p.x,p.y);
    if(d<bestDistance){best=area;bestDistance=d;}
  }
  return best?{area:best,distance:bestDistance}:null;
}
function startAction(type,duration=.46){
  game.player.action=type;game.player.actionTime=0;game.player.actionDuration=duration;
}
function lockToStation(area,duration=.46){
  game.interactionLock={id:area.id,x:area.standX,y:area.standY,elapsed:0,duration};
  setCameraCue(area.standX,area.standY-40,duration+.22,1.09);
}
function spawnFlight(type,x0,y0,x1,y1,count=1,options={}){
  const visible=Math.min(count,options.maxVisible||10);
  for(let i=0;i<visible;i++)spawnFlightItem({
    type,x0,y0,x1,y1,age:-(i*(options.stagger??.035)),
    duration:(options.duration??.38)+Math.random()*.08,
    height:(options.height??80)+Math.random()*30,
    spin:(Math.random()*2-1)*5,scale:options.scale??.9,
    targetKind:options.targetKind||null,targetRef:options.targetRef||null,
    done:i===visible-1?(options.done||null):null,amount:options.amount||0
  });
}
function flightTarget(item){
  if(item.targetKind==='player')return{x:game.player.x,y:game.player.y-75};
  if(item.targetKind==='customer'&&item.targetRef)return{x:item.targetRef.x,y:item.targetRef.y-90};
  return{x:item.x1,y:item.y1};
}
function resolveFlightDone(item){
  if(item.done==='raw'){
    game.pendingRaw=Math.max(0,game.pendingRaw-1);game.raw++;game.machine.slicerPulse=1;
    metalSparkBurst(650,700,6);tone(155,.045,'square',.009);
  }else if(item.done==='cooked'){
    game.pendingCooked=Math.max(0,game.pendingCooked-1);game.cooked++;game.machine.ovenPulse=1;
    steamBurst(1480,820,8);tone(620,.06,'triangle',.012);
  }else if(item.done==='cash'){
    item.amount=Math.round(item.amount*liveOps.incomeMultiplier()*legacyIncomeMultiplier());
    game.cashPile+=item.amount;game.earned+=item.amount;game.score+=item.amount*10;
    game.machine.salePulse=1;game.totalIncome+=item.amount;
    analytics.track('income',{amount:item.amount,totalIncome:game.totalIncome,legacyMultiplier:legacyIncomeMultiplier()});
    addShake(2.4);tone(980,.06,'triangle',.022);
  }
}



function operationsMail(){return CFG.liveops.mail||[];}
function unclaimedMailCount(){return operationsMail().filter(mail=>!game.operations.mailClaimed[mail.id]).length;}
function claimOperationsMail(){
  const mail=operationsMail().find(item=>!game.operations.mailClaimed[item.id]);if(!mail)return;
  game.operations.mailClaimed[mail.id]=true;game.money+=mail.reward||0;
  game.commercial.adMessage=`已领取「${mail.title}」+$${mail.reward||0}`;
  analytics.track('mail_claimed',{id:mail.id,reward:mail.reward||0});
  platformBridge.track('mail_claimed',{id:mail.id,reward:mail.reward||0});persistProgress();
}
function claimAnnouncement(){
  const item=liveOps.activeAnnouncement();if(!item||game.operations.announcementClaimed)return;
  game.operations.announcementClaimed=true;game.money+=item.reward||0;
  game.commercial.adMessage=`公告奖励 +$${item.reward||0}`;
  platformBridge.track('announcement_claimed',{id:item.id,reward:item.reward||0});persistProgress();
}
async function syncCloudSave(){
  game.commercial.adMessage='正在同步云存档…';
  const result=await platformBridge.cloudSave(progressSnapshot());
  game.operations.cloudStatus=result?.ok?'已同步':'仅本地';
  game.commercial.adMessage=result?.ok?'云存档同步成功':'当前渠道未接入云存档';
  platformBridge.track('cloud_save',{ok:!!result?.ok});persistProgress();
}
async function shareFactory(){
  const result=await platformBridge.share({title:'我的雪原香肠工坊',text:`累计营业额 $${game.totalIncome}`,query:`income=${game.totalIncome}`});
  game.commercial.adMessage=result?.ok?(result.copied?'分享链接已复制':'分享成功'):'当前环境无法分享';
  platformBridge.track('share',{ok:!!result?.ok});
}
async function claimStarterPack(){
  const pack=CFG.liveops.starterPack;if(!pack?.enabled||game.operations.starterPackClaimed)return;
  const result=pack.sandboxOnly?{ok:true,sandbox:true}:await platformBridge.purchase(pack);
  if(!result?.ok){game.commercial.adMessage='支付SDK尚未接入';return;}
  game.operations.starterPackClaimed=true;game.money+=pack.reward.money||0;
  if(pack.reward.skin)game.commercial.ownedSkins[pack.reward.skin]=true;
  game.commercial.boostRemaining=Math.max(game.commercial.boostRemaining||0,pack.reward.boostSeconds||0);
  game.commercial.adMessage='沙盒补给包已领取，不会产生真实扣费';
  platformBridge.track('starter_pack_claimed',{sandbox:!!result.sandbox});persistProgress();
}
async function checkContentUpdate(){
  game.operations.lastUpdateCheck=Date.now();game.commercial.adMessage='正在检查内容版本…';
  try{
    const response=await fetch(CFG.liveops.hotUpdate.manifestUrl,{cache:'no-store'});
    const manifest=await response.json(),changed=manifest.contentVersion!==GCFG.contentVersion;
    game.operations.lastUpdateMessage=changed?`发现 ${manifest.contentVersion}`:'当前已是最新内容';
    game.commercial.adMessage=game.operations.lastUpdateMessage;
    platformBridge.track('content_update_check',{changed,remote:manifest.contentVersion,local:GCFG.contentVersion});
  }catch(error){
    game.operations.lastUpdateMessage='检查失败';
    game.commercial.adMessage='内容检查失败，请稍后重试';
  }
  persistProgress();
}
function operationsActiveEvents(){return liveOps.activeEvents();}

function recipePages(){
  const pages=[];
  if(game.regions.cheese)pages.push('cheeseSausage');
  if(game.regions.spice)pages.push('spicyBox');
  if(!pages.length)pages.push('cheeseSausage');
  return pages;
}
function openRecipeGuide(recipeId=null){
  const pages=recipePages();
  const index=recipeId?pages.indexOf(recipeId):-1;
  game.guide.active=true;game.guide.page=index>=0?index:0;
  game.joy.active=false;game.player.vx=0;game.player.vy=0;
}
function closeRecipeGuide(){
  game.guide.active=false;persistProgress();
}
function currentRecipeGuide(){
  const pages=recipePages();
  return CFG.recipes[pages[clamp(game.guide.page,0,pages.length-1)]];
}
function premiumContext(){
  const p=game.player;
  if(p.y<2520)return null;
  if(p.x<900&&game.regions.cheese){
    const line=game.premium.cheese;
    if(p.inventoryType==='cooked')return{title:'芝士香肠',text:'把熟香肠投入芝士工坊',color:'#ffd45a'};
    if(p.inventoryType==='cheese')return{title:'芝士香肠',text:'把芝士投入芝士工坊',color:'#ffd45a'};
    if(p.inventoryType==='cheeseSausage')return{title:'芝士香肠',text:'送到下方芝士柜台，每份 $12',color:'#ffd45a'};
    if(line.output>0)return{title:'芝士香肠',text:'到工坊右侧领取成品',color:'#ffd45a'};
    if(line.meat>0&&line.ingredient>0)return{title:'芝士香肠',text:`加工中：熟 ${line.meat} / 芝士 ${line.ingredient}`,color:'#ffd45a'};
    if(line.meat<=line.ingredient)return{title:'芝士香肠',text:'先去烟熏炉领取熟香肠',color:'#ffd45a'};
    return{title:'芝士香肠',text:'到区域左上领取芝士',color:'#ffd45a'};
  }
  if(p.x>=900&&game.regions.spice){
    const line=game.premium.spicy;
    const sale=game.regions.export?25:18;
    if(p.inventoryType==='cooked')return{title:'辣味礼盒',text:'把熟香肠投入辣味工坊',color:'#ff745d'};
    if(p.inventoryType==='chili')return{title:'辣味礼盒',text:'把辣椒酱投入辣味工坊',color:'#ff745d'};
    if(p.inventoryType==='spicyBox')return{title:'辣味礼盒',text:`送到出口台，每份 $${sale}`,color:'#ff745d'};
    if(line.output>0)return{title:'辣味礼盒',text:'到工坊右侧领取礼盒',color:'#ff745d'};
    if(line.meat>0&&line.ingredient>0)return{title:'辣味礼盒',text:`加工中：熟 ${line.meat} / 辣酱 ${line.ingredient}`,color:'#ff745d'};
    if(line.meat<=line.ingredient)return{title:'辣味礼盒',text:'先去烟熏炉领取熟香肠',color:'#ff745d'};
    return{title:'辣味礼盒',text:'到区域左上领取辣椒酱',color:'#ff745d'};
  }
  return null;
}

function regionDefinition(id){return CFG.progression.regions.find(region=>region.id===id);}
function unlockProgressRegion(id){
  if(game.regions[id])return;
  const def=regionDefinition(id);if(!def)return;
  game.regions[id]=true;analytics.track('region_unlock',{id,totalIncome:game.totalIncome});
  const regionDef=CFG.progression.regions.find(region=>region.id===id);
  if(regionDef)queueShowcase('regionUnlock',regionDef.focus[0],regionDef.focus[1],{
    title:regionDef.label+'建成',subtitle:'新设备已投入生产',once:false
  });
  if(id==='giant'){
    game.stats.giantUnlocked=1;
    game.giant.helpOpen=true;game.giant.helpSeen=true;
    setCameraCue(2180,650,1.8,.82);
  }
  if(id==='logistics'){
    game.stats.logisticsUnlocked=1;
    game.logistics.enabled=true;game.logistics.helpOpen=true;game.logistics.helpSeen=true;
    setCameraCue(1480,1160,1.8,.88);
  }
  if(id==='ham'){
    game.stats.hamUnlocked=1;
    game.ham.helpOpen=true;game.ham.helpSeen=true;
    game.ham.order.timer=CFG.ham.order.firstDelaySeconds;
    setCameraCue(2165,2220,1.85,.84);
  }
  if((id==='cheese'||id==='spice'||id==='export')&&!game.guide.autoOpened[id]){
    game.guide.autoOpened[id]=true;
    setTimeout(()=>openRecipeGuide(id==='cheese'?'cheeseSausage':'spicyBox'),180);
  }
  if(id==='packing'){
    game.region.unlocked=true;game.region.unlocking=false;game.region.gateAlpha=0;
  }
  popup(def.label+'开放！',id==='spice'?'#ff745d':'#ffd45a',def.focus[0],def.focus[1]);
  particles(def.focus[0],def.focus[1],id==='spice'?'#ff745d':'#ffd45a',34,1.35);
  setCameraCue(def.focus[0],def.focus[1],1.5,.92);
  addShake(8);game.flash=.18;chord([523,659,784],.24,.03);persistProgress();
}

function retentionSnapshot(){
  const data=clone(game.retention);
  data.modal=false;data.banner=null;data.bannerQueue=[];data.updateTimer=0;
  delete data.contractButtons;
  return data;
}
function retentionStat(stat){
  if(stat==='totalIncome')return game.totalIncome;
  if(stat==='money')return game.money;
  if(stat==='dailyBestCombo')return game.retention.dailyBestCombo||0;
  return game.stats[stat]||0;
}
function daySeed(key){
  let hash=2166136261;
  for(let i=0;i<key.length;i++){hash^=key.charCodeAt(i);hash=Math.imul(hash,16777619);}
  return hash>>>0;
}
function seededRandom(seed){
  let value=seed>>>0;
  return()=>{
    value+=0x6D2B79F5;
    let t=value;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);
    return((t^t>>>14)>>>0)/4294967296;
  };
}
function ensureDailyContracts(force=false){
  const today=localDateKey();
  if(!force&&game.retention.dayKey===today&&game.retention.contracts.length)return;
  if(game.retention.completedDay&&daysBetween(game.retention.completedDay,today)>1)game.retention.streak=0;
  const eligible=CFG.retention.daily.templates.filter(template=>!template.requires||game.regions[template.requires]);
  const pool=eligible.length>=CFG.retention.daily.contractsPerDay?eligible:CFG.retention.daily.templates.filter(template=>!template.requires);
  const random=seededRandom(daySeed(today)+game.retention.newGamePlus*97);
  const shuffled=[...pool];
  for(let i=shuffled.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];
  }
  game.retention.dayKey=today;game.retention.dailyBestCombo=0;
  game.retention.contracts=shuffled.slice(0,CFG.retention.daily.contractsPerDay).map(template=>({
    id:template.id,label:template.label,stat:template.stat,target:template.target,
    reward:template.reward,mode:template.mode||'delta',
    baseline:template.mode==='peak'?0:retentionStat(template.stat),
    claimed:false
  }));
}
function dailyContractProgress(contract){
  const value=retentionStat(contract.stat);
  return contract.mode==='peak'?Math.min(contract.target,value):Math.min(contract.target,Math.max(0,value-contract.baseline));
}
function dailyCompletedCount(){
  return game.retention.contracts.filter(contract=>dailyContractProgress(contract)>=contract.target).length;
}
function dailyClaimedCount(){
  return game.retention.contracts.filter(contract=>contract.claimed).length;
}
function claimDailyContract(index){
  ensureDailyContracts();
  const contract=game.retention.contracts[index];
  if(!contract||contract.claimed||dailyContractProgress(contract)<contract.target)return;
  contract.claimed=true;game.money+=contract.reward;
  popup(`每日订单 +$${contract.reward}`,'#5ee8f2',game.player.x,game.player.y-95);
  particles(game.player.x,game.player.y-70,'#5ee8f2',18,.9);
  chord([523,659,784],.15,.02);
  if(dailyClaimedCount()===game.retention.contracts.length)completeDailySet();
  persistProgress();
}
function pushRetentionBanner(data){
  if(!game.retention.banner)game.retention.banner=data;
  else{
    game.retention.bannerQueue=game.retention.bannerQueue||[];
    game.retention.bannerQueue.push(data);
    if(game.retention.bannerQueue.length>6)game.retention.bannerQueue.shift();
  }
}
function completeDailySet(){
  const today=game.retention.dayKey;
  if(game.retention.completedDay===today)return;
  const previous=game.retention.completedDay;
  game.retention.streak=previous&&daysBetween(previous,today)===1?game.retention.streak+1:1;
  game.retention.completedDay=today;
  const chest=CFG.retention.daily.completionChest;
  game.money+=chest.money;game.retention.medals+=chest.medals;
  pushRetentionBanner({title:'每日订单全部完成',subtitle:`宝箱 +$${chest.money} · 雪花勋章 +${chest.medals}`,color:'#5ee8f2',time:3.2});
  if(game.retention.streak>=7){
    const weekly=CFG.retention.daily.weeklyChest;
    game.money+=weekly.money;game.retention.medals+=weekly.medals;
    game.retention.weeklyChests++;game.retention.streak=0;
    pushRetentionBanner({title:'七日经营宝箱',subtitle:`+$${weekly.money} · 雪花勋章 +${weekly.medals}`,color:'#c895ff',time:4});
  }
}
function factoryScore(){
  const current=Math.floor(
    game.totalIncome+
    game.stats.baseSold*5+game.stats.cheeseMade*12+game.stats.spicyMade*18+
    game.stats.giantCycles*120+game.stats.beltTransfers*4+
    game.stats.hamsCompleted*180+game.stats.bestCombo*20+
    game.retention.chapterCompletions*300+game.retention.medals*150
  );
  return Math.max(game.retention.bestFactoryScore||0,current);
}
function currentFactoryRank(){
  const score=factoryScore();let index=0;
  for(let i=0;i<CFG.retention.ranks.length;i++)if(score>=CFG.retention.ranks[i].threshold)index=i;
  return{...CFG.retention.ranks[index],index,score,next:CFG.retention.ranks[index+1]||null};
}
function checkRankRewards(){
  const rank=currentFactoryRank();
  game.retention.bestFactoryScore=Math.max(game.retention.bestFactoryScore||0,rank.score);
  game.retention.rankId=rank.id;game.retention.rankIndex=rank.index;
  for(let i=1;i<=rank.index;i++){
    const item=CFG.retention.ranks[i];
    if(game.retention.rankRewards[item.id])continue;
    game.retention.rankRewards[item.id]=true;
    game.money+=item.reward.money;game.retention.medals+=item.reward.medals;
    pushRetentionBanner({
      title:`评级晋升 · ${item.label}`,
      subtitle:`+$${item.reward.money} · 雪花勋章 +${item.reward.medals}`,
      color:item.color,time:3.5
    });
    queueShowcase('upgrade',game.player.x,game.player.y-40,{
      title:item.label,subtitle:'工厂综合评级提升',color:item.color,once:false
    });
    persistProgress();
  }
}
function currentChapter(){
  for(let index=0;index<CFG.retention.chapters.length;index++){
    const chapter=CFG.retention.chapters[index];
    const endIndex=CFG.tasks.findIndex(task=>task.id===chapter.endTask);
    if(game.task.index<=endIndex)return{...chapter,index,endIndex};
  }
  const last=CFG.retention.chapters[CFG.retention.chapters.length-1];
  return{...last,index:CFG.retention.chapters.length-1,endIndex:CFG.tasks.length-1,complete:true};
}
function checkChapterRewards(){
  for(let index=0;index<CFG.retention.chapters.length;index++){
    const chapter=CFG.retention.chapters[index];
    const endIndex=CFG.tasks.findIndex(task=>task.id===chapter.endTask);
    if(game.task.index<=endIndex||game.retention.chapterRewards[chapter.id])continue;
    game.retention.chapterRewards[chapter.id]=true;
    game.money+=chapter.reward.money;game.retention.medals+=chapter.reward.medals;
    pushRetentionBanner({
      title:`${chapter.label}完成`,
      subtitle:`章节奖励 +$${chapter.reward.money} · 勋章 +${chapter.reward.medals}`,
      color:index===CFG.retention.chapters.length-1?'#c895ff':'#ffd45a',time:4
    });
    persistProgress();
  }
}
function seasonGrade(){
  const elapsed=Math.max(1,game.retention.activeSeasonSeconds||0);
  const regionCount=Object.values(game.regions).filter(Boolean).length;
  return CFG.retention.season.grades.find(grade=>
    elapsed<=grade.maxSeconds&&regionCount>=grade.minRegions&&
    game.stats.bestCombo>=grade.minCombo&&game.stats.perfectHams>=grade.minPerfectHams
  )||CFG.retention.season.grades[CFG.retention.season.grades.length-1];
}
function completeSeason(){
  if(game.retention.seasonComplete)return;
  const grade=seasonGrade();
  game.retention.seasonComplete=true;
  game.retention.chapterCompletions++;
  game.retention.lastGrade=grade.id;
  game.retention.lastGradeMedals=grade.medals;
  game.retention.medals+=grade.medals;
  checkRankRewards();
  pushRetentionBanner({title:'首发赛季完成',subtitle:`评级 ${grade.label} · 勋章 +${grade.medals}`,color:'#ffd45a',time:4});
  persistProgress();setMode('end');chord([523,659,784,1046],.36,.04);
}
function continueEndlessFactory(){
  game.retention.seasonComplete=false;game.retention.endlessRuns++;
  game.retention.seasonStartedAt=Date.now();game.retention.activeSeasonSeconds=0;game.retention.lastGrade=null;game.retention.lastGradeMedals=0;
  game.goal+=CFG.retention.season.endlessGoalStep;
  setMode('play');
  pushRetentionBanner({title:'扩张经营开始',subtitle:`下一目标 $${game.goal}`,color:'#43dc82',time:3});
  persistProgress();
}
function startNewGamePlus(){
  const meta=retentionSnapshot(),settings=clone(game.settings),commercial=clone(game.commercial),operations=clone(game.operations);
  meta.newGamePlus++;meta.seasonComplete=false;meta.lastGrade=null;meta.lastGradeMedals=0;
  meta.seasonStartedAt=Date.now();meta.activeSeasonSeconds=0;meta.banner=null;meta.modal=false;
  for(const contract of meta.contracts)if(!contract.claimed)contract.baseline=0;
  resetGame('preserveMeta');
  game.settings=settings;game.commercial=mergeCommercial(commercial);game.operations=operations;game.retention=meta;
  game.goal=CFG.retention.season.baseGoal+meta.newGamePlus*CFG.retention.season.newGamePlusGoalStep;
  game.money=Math.min(
    CFG.retention.season.maximumStartingCash,
    Math.round(meta.medals*CFG.retention.season.startingCashPerMedal)
  );
  game.raw=10+Math.min(20,meta.newGamePlus*2);
  pushRetentionBanner({
    title:`二周目 Lv.${meta.newGamePlus}`,
    subtitle:`启动资金 $${game.money} · 永久收入加成 ${Math.round((legacyIncomeMultiplier()-1)*100)}%`,
    color:'#c895ff',time:4
  });
  ensureDailyContracts();persistProgress();
}
function updateRetention(dt){
  ensureDailyContracts();
  game.retention.dailyBestCombo=Math.max(game.retention.dailyBestCombo||0,game.showcase.combo||0);
  game.retention.activeSeasonSeconds=(game.retention.activeSeasonSeconds||0)+dt;
  game.retention.updateTimer+=dt;
  if(game.retention.banner){
    game.retention.banner.time-=dt;
    if(game.retention.banner.time<=0){
      game.retention.banner=(game.retention.bannerQueue||[]).shift()||null;
    }
  }
  if(game.retention.updateTimer<.5)return;
  game.retention.updateTimer=0;
  checkChapterRewards();checkRankRewards();
}

function taskStat(task){
  if(task.stat==='porterHired')return game.staff.porter.hired?1:0;
  if(task.stat==='chefHired')return game.staff.chef.hired?1:0;
  if(task.stat==='cashierHired')return game.staff.cashier.hired?1:0;
  if(task.stat==='exportUnlocked')return game.regions.export?1:0;
  if(task.stat==='totalIncome')return game.totalIncome;
  return game.stats[task.stat]||0;
}
function currentTask(){
  return CFG.tasks[game.task.index]||null;
}
function updateTasks(){
  let safety=0;
  while(safety++<3){
    const task=currentTask();if(!task)return;
    if(taskStat(task)<task.target)return;
    game.money+=task.reward;
    popup('任务完成 +$'+task.reward,'#ffd45a',game.player.x,game.player.y-95);
    particles(game.player.x,game.player.y-70,'#ffd45a',24,1.1);
    game.task.index++;
    game.task.flash=1;addShake(5);chord([660,880,1040],.18,.025);persistProgress();
  }
}
function hireStaff(type){
  const config=CFG.staff[type],state=game.staff[type];
  if(!config||state.hired)return;
  state.cooldown=1.15;
  const area=stationAreas[type==='porter'?'hirePorter':type==='chef'?'hireChef':'hireCashier'];
  startAction('upgrade',.4);lockToStation(area,.44);
  if(game.money<config.cost){
    popup('需要 $'+config.cost,'#ff737b',game.player.x,game.player.y-80);tone(110,.16,'square',.025);return;
  }
  game.money-=config.cost;state.hired=true;analytics.track('staff_hire',{type,cost:config.cost});state.timer=0;game.stats.staffHired++;
  popup(config.label+'加入工坊','#5ee8f2',game.player.x,game.player.y-90);
  particles(game.player.x,game.player.y-65,'#5ee8f2',26,1.1);addShake(6);chord([520,780,1040],.2,.03);
  ensureStaffActors();updateTasks();persistProgress();
}
function ensureStaffActors(){
  for(const type of Object.keys(CFG.staff)){
    if(!game.staff[type].hired)continue;
    if(game.staffActors.some(actor=>actor.type===type))continue;
    const path=CFG.staff[type].path;
    game.staffActors.push({
      type,x:path[0][0],y:path[0][1],prevX:path[0][0],prevY:path[0][1],
      pathIndex:1,direction:0,walkClock:Math.random()*8
    });
  }
}
function updateStaff(dt){
  for(const type of Object.keys(game.staff))game.staff[type].cooldown=Math.max(0,(game.staff[type].cooldown||0)-dt);
  ensureStaffActors();
  for(const actor of game.staffActors){
    actor.prevX=actor.x;actor.prevY=actor.y;
    const path=CFG.staff[actor.type].path,target=path[actor.pathIndex%path.length];
    const dx=target[0]-actor.x,dy=target[1]-actor.y,dist=Math.hypot(dx,dy);
    const speed=175;
    if(dist<8)actor.pathIndex=(actor.pathIndex+1)%path.length;
    else{
      actor.x+=dx/dist*speed*dt;actor.y+=dy/dist*speed*dt;
      actor.direction=directionIndex(dx,dy,actor.direction);actor.walkClock+=dt*6;
    }
  }
  if(game.staff.porter.hired){
    game.staff.porter.timer+=dt;
    if(game.staff.porter.timer>=CFG.staff.porter.interval){
      game.staff.porter.timer=0;
      const n=Math.min(3,game.raw);
      if(n>0){
        game.raw-=n;game.ovenQueue+=n;
        spawnFlight('raw',zones.raw.x,zones.raw.y,1310,760,n,{maxVisible:3,height:95});
        popup('搬运员 +'+n,'#ffd45a',zones.ovenIn.x,zones.ovenIn.y-60);
      }
    }
  }
  if(game.staff.chef.hired){
    game.staff.chef.timer+=dt;
    if(game.staff.chef.timer>=CFG.staff.chef.interval){
      game.staff.chef.timer=0;
      if(game.cooked>0&&game.regions.cheese&&game.premium.cheeseSupply>0&&game.premium.cheese.meat<8){
        game.cooked--;game.premium.cheeseSupply--;game.premium.cheese.meat++;game.premium.cheese.ingredient++;
        spawnFlight('cooked',zones.ovenOut.x,zones.ovenOut.y,zones.cheeseMixer.x,zones.cheeseMixer.y,1,{height:130});
        spawnFlight('cheese',zones.cheeseSupply.x,zones.cheeseSupply.y,zones.cheeseMixer.x,zones.cheeseMixer.y,1,{height:85});
      }else if(game.cooked>0&&game.regions.spice&&game.premium.chiliSupply>0&&game.premium.spicy.meat<8){
        game.cooked--;game.premium.chiliSupply--;game.premium.spicy.meat++;game.premium.spicy.ingredient++;
        spawnFlight('cooked',zones.ovenOut.x,zones.ovenOut.y,zones.spiceMixer.x,zones.spiceMixer.y,1,{height:130});
        spawnFlight('chili',zones.chiliSupply.x,zones.chiliSupply.y,zones.spiceMixer.x,zones.spiceMixer.y,1,{height:85});
      }
    }
  }
  if(game.staff.cashier.hired){
    game.staff.cashier.timer+=dt;
    if(game.staff.cashier.timer>=CFG.staff.cashier.interval){
      game.staff.cashier.timer=0;
      if(game.cashPile>0){
        const n=game.cashPile;game.cashPile=0;game.money+=n;
        popup('收银员 +$'+n,'#43dc82',zones.cash.x,zones.cash.y-55);
        particles(zones.cash.x,zones.cash.y,'#43dc82',15,.8);persistProgress();
      }
    }
  }
}

function beginUnlock(){
  if(game.region.unlocked||game.region.unlocking)return;
  game.region.unlocking=true;game.region.unlockTime=0;game.region.announced=true;
  setCameraCue(1390,2050,1.7,.91);
  popup('新区域解锁！','#ffd44e',1390,2015);
  particles(1390,2015,'#ffd44e',42,1.5);
  addShake(10);game.flash=.28;chord([523,659,784,1046],.28,.035);
}
function updateRegion(dt){
  for(const def of CFG.progression.regions){
    if(game.totalIncome>=def.threshold&&!game.regions[def.id])unlockProgressRegion(def.id);
  }
  if(game.regions.packing){
    game.region.unlocked=true;game.region.gateAlpha=0;
  }
}
function physicsStep(dt){
  const p=game.player;
  p.prevX=p.x;p.prevY=p.y;
  game.camera.prevX=game.camera.x;game.camera.prevY=game.camera.y;

  if(p.action){
    p.actionTime+=dt;
    if(p.actionTime>=p.actionDuration){p.action=null;p.actionTime=0;p.actionCargoType=null;p.actionCargoCount=0;}
  }
  if(game.cameraCue){
    game.cameraCue.time+=dt;
    if(game.cameraCue.time>=game.cameraCue.duration)game.cameraCue=null;
  }

  if(game.interactionLock){
    const lock=game.interactionLock;
    lock.elapsed+=dt;
    p.x=expApproach(p.x,lock.x,15,dt);p.y=expApproach(p.y,lock.y,15,dt);
    p.vx=expApproach(p.vx,0,18,dt);p.vy=expApproach(p.vy,0,18,dt);p.moving=false;
    if(lock.elapsed>=lock.duration)game.interactionLock=null;
  }else{
    const input=readInput();
    const handling=!!(p.action&&(p.action.includes('pickup')||p.action.includes('drop')));
    const moveFactor=handling?.28:1;
    const targetVX=input.x*p.maxSpeed*moveFactor,targetVY=input.y*p.maxSpeed*moveFactor;
    const response=input.magnitude>.03?p.accel:p.accel*.75;
    const dvx=targetVX-p.vx,dvy=targetVY-p.vy,maxDelta=response*dt,dm=Math.hypot(dvx,dvy);
    if(dm>maxDelta){p.vx+=dvx/dm*maxDelta;p.vy+=dvy/dm*maxDelta;}
    else{p.vx=targetVX;p.vy=targetVY;}
    if(input.magnitude<.03){const damp=Math.exp(-p.drag*dt);p.vx*=damp;p.vy*=damp;}
    const speed=Math.hypot(p.vx,p.vy);
    p.moving=speed>18;
    const nextDirection=directionIndex(p.vx,p.vy,p.direction);
    if(nextDirection!==p.direction){
      p.turnTimer+=dt;
      if(p.turnTimer>=.045){p.direction=nextDirection;p.turnTimer=0;}
    }else p.turnTimer=0;
    p.walkClock+=dt*(4.5+speed/60);
    p.footstepTimer-=dt;
    if(p.moving&&p.footstepTimer<=0){
      footstepBurst(p.x,p.y+4,p.vx,p.vy);
      p.footstepTimer=clamp(.34-speed/1500,.17,.31);
      if(speed>120)tone(95+Math.random()*20,.035,'sine',.006);
    }
    moveWithCollisions(p.vx*dt,p.vy*dt);
  }

  let sp=spring(p.cargoLean,p.cargoLeanV,clamp(p.vx/260,-1,1)*12,3.4,dt);
  p.cargoLean=sp.value;p.cargoLeanV=sp.velocity;
  sp=spring(p.cargoLift,p.cargoLiftV,p.moving?Math.sin(p.walkClock*Math.PI)*3.5:0,4.2,dt);
  p.cargoLift=sp.value;p.cargoLiftV=sp.velocity;

  handleStations(dt);updateUpgradePads();updateRegion(dt);

  const speed=Math.hypot(p.vx,p.vy);
  const towerShown=Math.min(p.inventory||0,40),towerHeight=towerShown*(towerShown>=34?8.7:towerShown>=24?8.1:7.35);
  const cameraCfg=CFG.visual?.camera||{};
  const closeCamera=game.settings.closeCamera!==false&&cameraCfg.enabled!==false;
  const focusLead=closeCamera?(cameraCfg.focusLead||.38):.42;
  const focusHeight=closeCamera?(cameraCfg.focusHeight||92):85;
  let focusX=p.x+p.vx*focusLead,focusY=p.y+p.vy*.24-focusHeight-Math.min(118,towerHeight*.34);
  let zoomTarget=closeCamera?(
    p.inventory>=35?(cameraCfg.cargo35Zoom||.835):
    p.inventory>=25?(cameraCfg.cargo25Zoom||.895):
    p.inventory>=16?(cameraCfg.cargo16Zoom||.955):
    speed>240?(cameraCfg.movingZoom||1.045):(cameraCfg.baseZoom||1.125)
  ):(p.inventory>=35?.80:p.inventory>=25?.85:p.inventory>=16?.91:(speed>240?.985:1.055));
  if(game.interactionLock){
    focusX=lerp(p.x,game.interactionLock.x,.54);focusY=lerp(p.y,game.interactionLock.y,.54)-80;
    zoomTarget=closeCamera?(cameraCfg.interactionZoom||1.17):1.085;
  }
  if(game.cameraCue){
    const cue=game.cameraCue;
    const inT=clamp(cue.time/.22,0,1),outT=clamp((cue.duration-cue.time)/.28,0,1);
    const weight=Math.min(smooth(inT),smooth(outT));
    focusX=lerp(focusX,cue.x,weight);focusY=lerp(focusY,cue.y,weight);
    zoomTarget=lerp(zoomTarget,cue.zoom,weight);
  }
  const halfW=W/(2*game.camera.zoom),halfH=H/(2*game.camera.zoom);
  focusX=clamp(focusX,halfW,WORLD_W-halfW);focusY=clamp(focusY,halfH,WORLD_H-halfH);
  sp=spring(game.camera.x,game.camera.vx,focusX,1.4,dt);game.camera.x=sp.value;game.camera.vx=sp.velocity;
  sp=spring(game.camera.y,game.camera.vy,focusY,1.4,dt);game.camera.y=sp.value;game.camera.vy=sp.velocity;
  sp=spring(game.camera.zoom,game.camera.zoomV,zoomTarget,1.85,dt);game.camera.zoom=sp.value;game.camera.zoomV=sp.velocity;

  game.shake=Math.max(0,game.shake-dt*24);game.flash=Math.max(0,game.flash-dt);game.task.flash=Math.max(0,game.task.flash-dt*2);game.commercial.boostRemaining=Math.max(0,game.commercial.boostRemaining-dt);
  updateProduction(dt);updateCustomers(dt);updateEffects(dt);updateRetention(dt);V25Visual.update(dt,game);
  for(const key of Object.keys(game.machine))game.machine[key]=Math.max(0,game.machine[key]-dt*1.55);
  game.autosaveTimer+=dt;
  if(game.autosaveTimer>=GCFG.autosaveSeconds){game.autosaveTimer=0;persistProgress();}
  if(game.totalIncome>=game.goal&&!game.retention.seasonComplete)completeSeason();
}
function addInventory(type,available){
  const p=game.player;
  if(p.inventoryType&&p.inventoryType!==type)return 0;
  const amount=Math.min(available,p.capacity-p.inventory);
  if(amount<=0)return 0;p.inventoryType=type;p.inventory+=amount;return amount;
}
function removeInventory(){
  const p=game.player,n=p.inventory;
  p.actionCargoType=p.inventoryType;p.actionCargoCount=n;
  p.inventory=0;p.inventoryType=null;return n;
}
function removeInventoryAmount(amount){
  const p=game.player,n=Math.min(Math.max(0,amount),p.inventory);
  if(n<=0)return 0;
  p.actionCargoType=p.inventoryType;p.actionCargoCount=n;
  p.inventory-=n;
  if(p.inventory<=0){p.inventory=0;p.inventoryType=null;}
  return n;
}
function handleStations(dt){
  const p=game.player;
  if(game.interactionLock||p.action){
    game.interactionDwell.id=null;game.interactionDwell.time=0;return;
  }
  const candidates=Object.values(stationAreas)
    .filter(area=>stationAvailable(area.id)&&insideStation(area,p.x,p.y))
    .sort((a,b)=>stationDistance(a,p.x,p.y)-stationDistance(b,p.x,p.y));
  if(!candidates.length){
    game.interactionDwell.id=null;game.interactionDwell.time=0;game.interactionDwell.required=0;return;
  }
  const area=candidates[0];
  const required=area.holdTime||0;
  if(required>0){
    const speed=Math.hypot(p.vx,p.vy),input=readInput();
    if(speed>52||input.magnitude>.24){
      game.interactionDwell.id=area.id;game.interactionDwell.time=0;game.interactionDwell.required=required;
      return;
    }
    if(game.interactionDwell.id!==area.id){
      game.interactionDwell.id=area.id;game.interactionDwell.time=0;game.interactionDwell.required=required;
    }
    game.interactionDwell.time+=dt;
    if(game.interactionDwell.time<required)return;
  }
  game.interactionDwell.id=null;game.interactionDwell.time=0;game.interactionDwell.required=0;

  if(area.id==='raw'){
    const n=addInventory('raw',game.raw);
    if(n){
      game.raw-=n;startAction('pickup_raw');lockToStation(area,.46);
      spawnFlight('raw',zones.raw.x,zones.raw.y,p.x,p.y-70,n,{targetKind:'player',maxVisible:10,height:65});
      popup('生肉 +'+n,'#ff737b',zones.raw.x,zones.raw.y-35);addShake(2);tone(420,.07,'square',.02);
    }
  }else if(area.id==='ovenIn'){
    const type=p.inventoryType,n=removeInventory();
    if(n){
      game.ovenQueue+=n;startAction('drop_'+type);lockToStation(area,.5);
      spawnFlight(type,p.x,p.y-70,1310,760,n,{maxVisible:12,height:80,scale:type==='giantSlice'?.82:1});
      popup(type==='giantSlice'?'巨型切片投入 '+n:'投入 '+n,'#ffd44e',zones.ovenIn.x,zones.ovenIn.y-45);
      game.machine.ovenPulse=1;addShake(3);tone(310,.1,'triangle',.035);
    }
  }else if(area.id==='ovenOut'){
    const n=addInventory('cooked',game.cooked);
    if(n){
      game.cooked-=n;startAction('pickup_cooked');lockToStation(area,.46);
      spawnFlight('cooked',zones.ovenOut.x,zones.ovenOut.y,p.x,p.y-70,n,{targetKind:'player',maxVisible:10,height:65});
      popup('熟食 +'+n,'#ffc15a',zones.ovenOut.x,zones.ovenOut.y-40);addShake(2);tone(610,.07,'square',.02);
    }
  }else if(area.id==='counter'){
    const n=removeInventory();
    if(n){
      game.counterStock+=n;startAction('drop_cooked');lockToStation(area,.5);
      spawnFlight('cooked',p.x,p.y-70,1075,1370,n,{maxVisible:10,height:75});
      popup('上架 '+n,'#5de1ef',zones.counter.x,zones.counter.y-55);
      game.machine.counterPulse=1;addShake(3);tone(340,.1,'triangle',.035);
    }
  }else if(area.id==='cash'){
    const n=game.cashPile;game.cashPile=0;game.money+=n;persistProgress();
    startAction('collect',.35);lockToStation(area,.36);
    popup('+$'+n,'#43dc82',zones.cash.x,zones.cash.y-42);
    particles(zones.cash.x,zones.cash.y,'#43dc82',22,1.15);
    addShake(4);chord([880,1100,1320],.14,.025);
  }else if(area.id==='packer'){
    const n=removeInventory();
    if(n){
      startAction('drop_cooked');lockToStation(area,.52);
      const value=n*9;
      game.region.bonusSales+=value;
      spawnFlight('cooked',p.x,p.y-70,1375,2305,n,{maxVisible:10,height:82});
      spawnFlight('package',1490,2350,zones.cash.x,zones.cash.y,Math.min(n,8),{
        duration:.62,height:128,done:'cash',amount:value,scale:.92,stagger:.06
      });
      popup('高级包装 +$'+value,'#ffd44e',zones.packer.x,zones.packer.y-70);
      game.machine.packerPulse=1;addShake(6);chord([660,880,1100],.18,.03);
    }
  }else if(area.id==='cheeseSupply'){
    const n=addInventory('cheese',game.premium.cheeseSupply);
    if(n){game.premium.cheeseSupply-=n;startAction('pickup_cheese');lockToStation(area,.44);
      spawnFlight('cheese',zones.cheeseSupply.x,zones.cheeseSupply.y,p.x,p.y-70,n,{targetKind:'player',maxVisible:8,height:60});
      popup('芝士 +'+n,'#ffd45a',zones.cheeseSupply.x,zones.cheeseSupply.y-45);}
  }else if(area.id==='cheeseMixer'){
    const type=p.inventoryType,n=removeInventory();
    if(n){
      if(type==='cooked')game.premium.cheese.meat+=n;else game.premium.cheese.ingredient+=n;
      startAction('drop_'+type);lockToStation(area,.48);
      spawnFlight(type,p.x,p.y-70,zones.cheeseMixer.x,zones.cheeseMixer.y,n,{maxVisible:8,height:78});
      popup(type==='cooked'?'加入熟食 '+n:'加入芝士 '+n,'#ffd45a',zones.cheeseMixer.x,zones.cheeseMixer.y-65);
      game.machine.cheeseMixerPulse=1;
    }
  }else if(area.id==='cheeseOut'){
    const n=addInventory('cheeseSausage',game.premium.cheese.output);
    if(n){game.premium.cheese.output-=n;startAction('pickup_cheeseSausage');lockToStation(area,.44);
      spawnFlight('cheeseSausage',zones.cheeseOut.x,zones.cheeseOut.y,p.x,p.y-70,n,{targetKind:'player',maxVisible:8,height:65});}
  }else if(area.id==='cheeseCounter'){
    const n=removeInventory();
    if(n){game.premium.cheese.stock+=n;startAction('drop_cheeseSausage');lockToStation(area,.48);
      spawnFlight('cheeseSausage',p.x,p.y-70,zones.cheeseCounter.x,zones.cheeseCounter.y,n,{maxVisible:8,height:78});
      game.machine.cheeseCounterPulse=1;}
  }else if(area.id==='chiliSupply'){
    const n=addInventory('chili',game.premium.chiliSupply);
    if(n){game.premium.chiliSupply-=n;startAction('pickup_chili');lockToStation(area,.44);
      spawnFlight('chili',zones.chiliSupply.x,zones.chiliSupply.y,p.x,p.y-70,n,{targetKind:'player',maxVisible:8,height:60});}
  }else if(area.id==='spiceMixer'){
    const type=p.inventoryType,n=removeInventory();
    if(n){
      if(type==='cooked')game.premium.spicy.meat+=n;else game.premium.spicy.ingredient+=n;
      startAction('drop_'+type);lockToStation(area,.48);
      spawnFlight(type,p.x,p.y-70,zones.spiceMixer.x,zones.spiceMixer.y,n,{maxVisible:8,height:78});
      game.machine.spiceMixerPulse=1;
    }
  }else if(area.id==='spicyOut'){
    const n=addInventory('spicyBox',game.premium.spicy.output);
    if(n){game.premium.spicy.output-=n;startAction('pickup_spicyBox');lockToStation(area,.44);
      spawnFlight('spicyBox',zones.spicyOut.x,zones.spicyOut.y,p.x,p.y-70,n,{targetKind:'player',maxVisible:8,height:65});}
  }else if(area.id==='exportDock'){
    const n=removeInventory();
    if(n){game.premium.spicy.stock+=n;startAction('drop_spicyBox');lockToStation(area,.48);
      spawnFlight('spicyBox',p.x,p.y-70,zones.exportDock.x,zones.exportDock.y,n,{maxVisible:8,height:78});
      game.machine.exportDockPulse=1;}
  }else if(area.id==='hirePorter'){hireStaff('porter');}
  else if(area.id==='hireChef'){hireStaff('chef');}
  else if(area.id==='hireCashier'){hireStaff('cashier');}
  else if(area.id==='giantOrder'){
    const cost=giantOrderCost();
    if(game.money<cost){
      popup('订货需要 $'+cost,'#ff737b',zones.giantOrder.x,zones.giantOrder.y-55);
      tone(110,.16,'square',.025);
    }else{
      game.money-=cost;
      game.giant.state='inbound';game.giant.inbound=0;
      queueShowcase('giantArrival',2180,650,{once:true});
      game.giant.total=giantTotalSlices();game.giant.remaining=game.giant.total;game.giant.cutTimer=0;
      game.stats.giantOrders++;
      startAction('upgrade',.46);lockToStation(area,.54);
      popup('整根香肠正在入场','#5ee8f2',zones.giantOrder.x,zones.giantOrder.y-65);
      setCameraCue(2180,610,1.55,.88);particles(1945,1060,'#5ee8f2',22,1.05);
      addShake(4);chord([390,520,660],.2,.025);persistProgress();
    }
  }else if(area.id==='giantStart'){
    game.giant.state='processing';game.giant.cutTimer=0;
    startAction('upgrade',.42);lockToStation(area,.5);
    popup('巨型切片线启动！','#ff725e',zones.giantStart.x,zones.giantStart.y-65);
    setCameraCue(2180,620,1.2,.86);addShake(7);chord([330,495,660],.2,.032);
  }else if(area.id==='giantOutput'){
    const n=addInventory('giantSlice',game.giant.output);
    if(n){
      game.giant.output-=n;game.stats.giantSlicesCollected+=n;
      startAction('pickup_raw');lockToStation(area,.44);
      spawnFlight('giantSlice',zones.giantOutput.x,zones.giantOutput.y,p.x,p.y-70,n,{targetKind:'player',maxVisible:12,height:70,scale:.82});
      popup('巨型切片 +'+n,'#ff8a75',zones.giantOutput.x,zones.giantOutput.y-55);
      addShake(2.5);tone(470,.07,'square',.018);
    }
  }else if(area.id==='giantSizeUpgrade'){
    const cost=giantSizeUpgradeCost();
    if(game.money<cost){
      popup('升级需要 $'+cost,'#ff737b',zones.giantSizeUpgrade.x,zones.giantSizeUpgrade.y-55);
    }else{
      game.money-=cost;game.giant.sizeLevel++;game.stats.upgradesBought++;
      startAction('celebrate',.5);lockToStation(area,.48);
      popup('整根产量 +'+GCFG.giantLine.slicesPerSizeLevel,'#ffd45a',zones.giantSizeUpgrade.x,zones.giantSizeUpgrade.y-60);
      particles(zones.giantSizeUpgrade.x,zones.giantSizeUpgrade.y,'#ffd45a',24,1.1);
      startUpgradeTransformation('巨型原料夹具',2180,650,game.giant.sizeLevel,'#ffd45a');addShake(4);persistProgress();
    }
  }else if(area.id==='giantBladeUpgrade'){
    const cost=giantBladeUpgradeCost();
    if(game.money<cost){
      popup('升级需要 $'+cost,'#ff737b',zones.giantBladeUpgrade.x,zones.giantBladeUpgrade.y-55);
    }else{
      game.money-=cost;game.giant.bladeLevel++;game.stats.upgradesBought++;
      startAction('celebrate',.5);lockToStation(area,.48);
      popup('切片速度提升','#5ee8f2',zones.giantBladeUpgrade.x,zones.giantBladeUpgrade.y-60);
      particles(zones.giantBladeUpgrade.x,zones.giantBladeUpgrade.y,'#5ee8f2',24,1.1);
      startUpgradeTransformation('多刀切片机',2180,650,game.giant.bladeLevel,'#5ee8f2');addShake(4);persistProgress();
    }
  }else if(area.id==='beltToggle'){
    game.logistics.enabled=!game.logistics.enabled;
    startAction('upgrade',.38);lockToStation(area,.46);
    popup(game.logistics.enabled?'自动传送已启动':'自动传送已暂停',
      game.logistics.enabled?'#5ee8f2':'#ff9b55',zones.beltToggle.x,zones.beltToggle.y-58);
    game.machine.beltRouterPulse=1;addShake(3);tone(game.logistics.enabled?620:210,.1,'square',.02);persistProgress();
  }else if(area.id==='beltRoute'){
    cycleLogisticsRoute();
    startAction('upgrade',.38);lockToStation(area,.44);
    popup('熟食去向：'+logisticsRouteLabel(),'#ffd45a',zones.beltRoute.x,zones.beltRoute.y-62);
    game.machine.beltRouterPulse=1;addShake(3);chord([440,660,880],.13,.018);persistProgress();
  }else if(area.id==='beltSpeedUpgrade'){
    const cost=beltSpeedUpgradeCost();
    if(game.money<cost){
      popup('升级需要 $'+cost,'#ff737b',zones.beltSpeedUpgrade.x,zones.beltSpeedUpgrade.y-55);
    }else{
      game.money-=cost;game.logistics.speedLevel++;game.stats.upgradesBought++;
      startAction('celebrate',.48);lockToStation(area,.48);
      popup('传送速度提升','#5ee8f2',zones.beltSpeedUpgrade.x,zones.beltSpeedUpgrade.y-60);
      particles(zones.beltSpeedUpgrade.x,zones.beltSpeedUpgrade.y,'#5ee8f2',22,1.0);
      startUpgradeTransformation('自动传送网络',1480,1160,game.logistics.speedLevel,'#5ee8f2');persistProgress();
    }
  }else if(area.id==='beltCapacityUpgrade'){
    const cost=beltCapacityUpgradeCost();
    if(game.money<cost){
      popup('升级需要 $'+cost,'#ff737b',zones.beltCapacityUpgrade.x,zones.beltCapacityUpgrade.y-55);
    }else{
      game.money-=cost;game.logistics.capacityLevel++;game.stats.upgradesBought++;
      startAction('celebrate',.48);lockToStation(area,.48);
      popup('缓存容量提升','#ffd45a',zones.beltCapacityUpgrade.x,zones.beltCapacityUpgrade.y-60);
      particles(zones.beltCapacityUpgrade.x,zones.beltCapacityUpgrade.y,'#ffd45a',22,1.0);
      startUpgradeTransformation('工业缓存仓',1480,1160,game.logistics.capacityLevel,'#ffd45a');persistProgress();
    }
  }else if(area.id==='hamBaconSupply'){
    const available=Math.min(game.ham.baconSupply,CFG.ham.baconRequired-game.ham.baconBuffer);
    const n=addInventory('baconStrip',available);
    if(n){
      game.ham.baconSupply-=n;startAction('pickup_baconStrip');lockToStation(area,.42);
      spawnFlight('baconStrip',zones.hamBaconSupply.x,zones.hamBaconSupply.y,p.x,p.y-70,n,{
        targetKind:'player',maxVisible:12,height:65,scale:.82
      });
      popup('长肉条 +'+n,'#ff8a75',zones.hamBaconSupply.x,zones.hamBaconSupply.y-55);
    }
  }else if(area.id==='hamSpiceSupply'){
    const available=Math.min(game.ham.spiceSupply,CFG.ham.spiceRequired-game.ham.spiceBuffer);
    const n=addInventory('hamSpice',available);
    if(n){
      game.ham.spiceSupply-=n;startAction('pickup_hamSpice');lockToStation(area,.42);
      spawnFlight('hamSpice',zones.hamSpiceSupply.x,zones.hamSpiceSupply.y,p.x,p.y-70,n,{
        targetKind:'player',maxVisible:8,height:62,scale:.78
      });
      popup('火腿香料 +'+n,'#ffd45a',zones.hamSpiceSupply.x,zones.hamSpiceSupply.y-55);
    }
  }else if(area.id==='hamOrderBlank'){
    const cost=CFG.ham.blankCost;
    if(game.money<cost){
      popup('订购火腿胚需要 $'+cost,'#ff737b',zones.hamOrderBlank.x,zones.hamOrderBlank.y-58);
      tone(110,.16,'square',.025);
    }else{
      game.money-=cost;game.ham.state='inbound';game.ham.inbound=0;
      game.ham.baconBuffer=0;game.ham.spiceBuffer=0;game.ham.wrapsDone=0;
      game.ham.wrapTimer=0;game.ham.seasonTimer=0;game.ham.bakeTimer=0;game.ham.outputType=null;
      game.stats.hamBlanksOrdered++;
      startAction('upgrade',.46);lockToStation(area,.54);
      popup('巨型火腿胚正在入场','#5ee8f2',zones.hamOrderBlank.x,zones.hamOrderBlank.y-65);
      setCameraCue(2165,2200,1.45,.86);particles(1915,2920,'#5ee8f2',24,1.1);
      addShake(4);chord([392,523,659],.2,.026);persistProgress();
    }
  }else if(area.id==='hamInput'){
    const type=p.inventoryType;
    if(type==='baconStrip'){
      const need=Math.max(0,CFG.ham.baconRequired-game.ham.baconBuffer);
      const n=removeInventoryAmount(need);
      if(n){
        game.ham.baconBuffer+=n;game.stats.hamBaconLoaded+=n;
        startAction('drop_baconStrip');lockToStation(area,.46);
        spawnFlight('baconStrip',p.x,p.y-70,2165,2220,n,{maxVisible:12,height:105,scale:.82});
        popup(`肉条 ${game.ham.baconBuffer}/${CFG.ham.baconRequired}`,'#ff8a75',zones.hamInput.x,zones.hamInput.y-62);
        game.machine.hamWrapperPulse=1;
      }
    }else if(type==='hamSpice'){
      const need=Math.max(0,CFG.ham.spiceRequired-game.ham.spiceBuffer);
      const n=removeInventoryAmount(need);
      if(n){
        game.ham.spiceBuffer+=n;game.stats.hamSpiceLoaded+=n;
        startAction('drop_hamSpice');lockToStation(area,.46);
        spawnFlight('hamSpice',p.x,p.y-70,2165,2220,n,{maxVisible:6,height:92,scale:.75});
        popup(`香料 ${game.ham.spiceBuffer}/${CFG.ham.spiceRequired}`,'#ffd45a',zones.hamInput.x,zones.hamInput.y-62);
        game.machine.hamWrapperPulse=1;
      }
    }
  }else if(area.id==='hamOutput'){
    const type=game.ham.outputType;
    const n=addInventory(type,1);
    if(n){
      game.ham.state='empty';game.ham.outputType=null;
      startAction('pickup_'+type);lockToStation(area,.46);
      spawnFlight(type,zones.hamOutput.x,zones.hamOutput.y,p.x,p.y-70,1,{
        targetKind:'player',height:90,scale:.90
      });
      popup(hamProductLabel(type)+'已领取',type==='wrappedHamPerfect'?'#c895ff':type==='wrappedHamPremium'?'#ffd45a':'#5ee8f2',
        zones.hamOutput.x,zones.hamOutput.y-65);
      addShake(3);chord([523,659,784],.16,.022);persistProgress();
    }
  }else if(area.id==='hamExport'){
    const type=p.inventoryType,price=hamProductPrice(type);
    const n=removeInventory();
    if(n){
      const value=n*price;
      startAction('drop_'+type);lockToStation(area,.48);
      spawnFlight(type,p.x,p.y-70,zones.hamExport.x,zones.hamExport.y,n,{maxVisible:5,height:105,scale:.84});
      spawnFlight('cash',zones.hamExport.x,zones.hamExport.y,zones.cash.x,zones.cash.y,Math.min(4,n),{
        duration:.68,height:155,done:'cash',amount:value,scale:.95,stagger:.07
      });
      popup(`${hamProductLabel(type)} +$${value}`,'#43dc82',zones.hamExport.x,zones.hamExport.y-70);
      addShake(5);chord([660,880,1040],.17,.025);
    }
  }else if(area.id==='hamTruck'){
    const type=p.inventoryType,needed=Math.max(0,CFG.ham.order.required-game.ham.order.delivered);
    const n=removeInventoryAmount(needed);
    if(n){
      const value=n*hamProductPrice(type);
      game.ham.order.delivered+=n;game.machine.hamTruckPulse=1;
      startAction('drop_'+type);lockToStation(area,.48);
      spawnFlight(type,p.x,p.y-70,zones.hamTruck.x,zones.hamTruck.y,n,{maxVisible:4,height:120,scale:.88});
      spawnFlight('cash',zones.hamTruck.x,zones.hamTruck.y,zones.cash.x,zones.cash.y,Math.min(3,n),{
        duration:.72,height:170,done:'cash',amount:value,scale:.96,stagger:.08
      });
      popup(`货车 ${game.ham.order.delivered}/${CFG.ham.order.required}`,'#ff7180',zones.hamTruck.x,zones.hamTruck.y-72);
      if(game.ham.order.delivered>=CFG.ham.order.required)finishHamTruckOrder();
    }
  }else if(area.id==='hamSpeedUpgrade'){
    const cost=hamSpeedUpgradeCost();
    if(game.money<cost){
      popup('升级需要 $'+cost,'#ff737b',zones.hamSpeedUpgrade.x,zones.hamSpeedUpgrade.y-55);
    }else{
      game.money-=cost;game.ham.speedLevel++;game.stats.upgradesBought++;
      startAction('celebrate',.48);lockToStation(area,.48);
      popup('包裹与烘烤速度提升','#5ee8f2',zones.hamSpeedUpgrade.x,zones.hamSpeedUpgrade.y-62);
      particles(zones.hamSpeedUpgrade.x,zones.hamSpeedUpgrade.y,'#5ee8f2',25,1.1);
      startUpgradeTransformation('火腿包裹机械臂',2165,2220,game.ham.speedLevel,'#5ee8f2');
      addShake(4);persistProgress();
    }
  }else if(area.id==='hamQualityUpgrade'){
    const cost=hamQualityUpgradeCost();
    if(game.money<cost){
      popup('升级需要 $'+cost,'#ff737b',zones.hamQualityUpgrade.x,zones.hamQualityUpgrade.y-55);
    }else{
      game.money-=cost;game.ham.qualityLevel++;game.stats.upgradesBought++;
      startAction('celebrate',.48);lockToStation(area,.48);
      popup('火腿品质等级提升','#c895ff',zones.hamQualityUpgrade.x,zones.hamQualityUpgrade.y-62);
      particles(zones.hamQualityUpgrade.x,zones.hamQualityUpgrade.y,'#c895ff',25,1.1);
      startUpgradeTransformation('火腿品质工艺',2165,2220,game.ham.qualityLevel,'#c895ff');
      addShake(4);persistProgress();
    }
  }
  updateTasks();
}
function updateUpgradePads(){
  const p=game.player;
  const map={speed:zones.speed,capacity:zones.capacity,slice:zones.slice,oven:zones.oven};
  for(const [key,pad] of Object.entries(map)){
    const inside=pointInEllipse(p.x,p.y,pad);
    if(inside&&!game.padInside[key]&&!game.interactionLock&&!p.action)purchaseUpgrade(key,pad);
    game.padInside[key]=inside;
  }
}
function purchaseUpgrade(key,pad){
  const up=game.upgrades[key];
  if(game.money<up.cost){
    popup('金币不足','#ff737b',pad.x,pad.y-45);tone(110,.16,'square',.025);return;
  }
  game.money-=up.cost;up.level++;up.cost=Math.ceil(up.cost*1.55/5)*5;startAction('upgrade',.4);
  if(key==='speed')game.player.maxSpeed+=28;
  if(key==='capacity')game.player.capacity+=5;
  if(key==='slice')game.rawRate=Math.max(.31,game.rawRate*.78);
  if(key==='oven')game.ovenRate=Math.max(.37,game.ovenRate*.77);
  game.stats.upgradesBought++;analytics.track('upgrade_buy',{key,level:up.level,cost:up.cost});popup('升级成功','#ffd44e',pad.x,pad.y-45);particles(pad.x,pad.y,'#ffd44e',24,1.25);
  const upgradeLabels={speed:'移动动力',capacity:'搬运托盘',slice:'切片设备',oven:'烟熏设备'};
  startUpgradeTransformation(upgradeLabels[key]||'设备',pad.x,pad.y-25,up.level,key==='capacity'?'#ffd45a':'#5ee8f2');
  setCameraCue(pad.x,pad.y-30,.55,1.11);addShake(4);game.flash=.1;chord([520,780,1040],.18,.03);updateTasks();persistProgress();
}

function updateHam(dt,pdt){
  if(!game.regions.ham)return;
  const h=game.ham;

  // Supplies continue to refill while the player works elsewhere.
  h.baconRestock+=pdt;
  while(h.baconRestock>=CFG.ham.baconRestockSeconds&&h.baconSupply<CFG.ham.baconSupplyCap){
    h.baconRestock-=CFG.ham.baconRestockSeconds;h.baconSupply++;
  }
  h.spiceRestock+=pdt;
  while(h.spiceRestock>=CFG.ham.spiceRestockSeconds&&h.spiceSupply<CFG.ham.spiceSupplyCap){
    h.spiceRestock-=CFG.ham.spiceRestockSeconds;h.spiceSupply++;
  }

  // Recurring limited truck order uses real time, not production boost time.
  if(h.order.active){
    h.order.remaining-=dt;game.machine.hamTruckPulse=Math.max(game.machine.hamTruckPulse,.12);
    if(h.order.remaining<=0)failHamTruckOrder();
  }else{
    h.order.timer-=dt;
    if(h.order.timer<=0)startHamTruckOrder();
  }

  if(h.state==='inbound'){
    h.inbound+=pdt;game.machine.hamWrapperPulse=Math.max(game.machine.hamWrapperPulse,.18);
    if(h.inbound>=CFG.ham.inboundSeconds){
      h.inbound=CFG.ham.inboundSeconds;h.state='loading';
      popup('火腿胚已固定，请投入8份肉条和2份香料','#5ee8f2',2165,2480);
      particles(2165,2220,'#5ee8f2',25,1.1);addShake(5);chord([440,660,880],.18,.025);
    }
  }else if(h.state==='loading'){
    if(hamRecipeReady()){
      h.baconBuffer-=CFG.ham.baconRequired;h.spiceBuffer-=CFG.ham.spiceRequired;
      h.state='wrapping';h.wrapsDone=0;h.wrapTimer=0;h.seasonTimer=0;h.bakeTimer=0;
      popup('配方齐全，机械臂开始包裹','#ff8a75',2165,2480);
      setCameraCue(2165,2200,1.15,.86);game.machine.hamWrapperPulse=1;
      addShake(5);chord([392,523,659],.16,.024);
    }
  }else if(h.state==='wrapping'){
    h.wrapTimer+=pdt;game.machine.hamWrapperPulse=Math.max(game.machine.hamWrapperPulse,.48);
    const interval=hamWrapInterval();
    while(h.wrapTimer>=interval&&h.wrapsDone<CFG.ham.baconRequired){
      h.wrapTimer-=interval;h.wrapsDone++;
      spawnFlight('baconStrip',1945,2130,2165,2210,1,{duration:.34,height:72,scale:.82});
      particles(2165,2200,'#ff8a75',7,.6);addShake(1.5);tone(185,.04,'square',.008);
      if(h.wrapsDone>=CFG.ham.baconRequired){
        h.state='seasoning';h.seasonTimer=0;
        popup('肉条覆盖完成，开始喷洒香料','#ffd45a',2165,2460);
        break;
      }
    }
  }else if(h.state==='seasoning'){
    h.seasonTimer+=pdt;game.machine.hamWrapperPulse=Math.max(game.machine.hamWrapperPulse,.42);
    if(Math.floor(h.seasonTimer*5)%3===0)particles(2225,2110,'#d6a33c',2,.35);
    if(h.seasonTimer>=CFG.ham.seasonSeconds){
      h.state='baking';h.bakeTimer=0;
      popup('进入烘烤定型','#ff9355',2260,2350);
      steamBurst(2260,2250,12);addShake(4);tone(340,.13,'triangle',.018);
    }
  }else if(h.state==='baking'){
    h.bakeTimer+=pdt;game.machine.hamWrapperPulse=Math.max(game.machine.hamWrapperPulse,.34);
    if(h.bakeTimer>=hamBakeSeconds()){
      h.outputType=hamChooseQuality();h.state='ready';h.cycles++;
      game.stats.hamsCompleted++;
      if(h.outputType!=='wrappedHamNormal')game.stats.highQualityHams++;
      if(h.outputType==='wrappedHamPerfect'){
        game.stats.perfectHams++;
        queueShowcase('perfectHam',2240,2320,{once:true});
      }
      const color=h.outputType==='wrappedHamPerfect'?'#c895ff':h.outputType==='wrappedHamPremium'?'#ffd45a':'#5ee8f2';
      popup(hamProductLabel(h.outputType)+'完成！',color,2380,2480);
      particles(2165,2200,color,38,1.45);setCameraCue(2240,2320,1.45,.86);
      addShake(8);chord(h.outputType==='wrappedHamPerfect'?[523,659,784,1046]:[523,659,784],.28,.034);
      updateTasks();persistProgress();
    }
  }
}

function updateProduction(dt){
  const pdt=dt*productionMultiplier();
  game.rawTimer+=pdt;
  if(game.rawTimer>=game.rawRate&&game.raw+game.pendingRaw<(GCFG.rawStockCap||90)){
    game.rawTimer=0;game.pendingRaw++;game.machine.slicerPulse=1;
    spawnFlight('raw',650,700,zones.raw.x,zones.raw.y,1,{duration:.42,height:70,done:'raw'});
  }
  if(game.ovenQueue>0){
    game.ovenTimer+=pdt;
    if(game.ovenTimer>=game.ovenRate){
      game.ovenTimer=0;game.ovenQueue--;game.pendingCooked++;game.machine.ovenPulse=1;
      spawnFlight('cooked',1480,820,zones.ovenOut.x,zones.ovenOut.y,1,{duration:.46,height:85,done:'cooked'});
    }
  }

  game.premium.cheeseSupplyTimer+=pdt;
  if(game.premium.cheeseSupplyTimer>=3.2&&game.premium.cheeseSupply<28){
    game.premium.cheeseSupplyTimer=0;game.premium.cheeseSupply++;
  }
  game.premium.chiliSupplyTimer+=pdt;
  if(game.premium.chiliSupplyTimer>=4.0&&game.premium.chiliSupply<24){
    game.premium.chiliSupplyTimer=0;game.premium.chiliSupply++;
  }

  const cheese=game.premium.cheese;
  if(game.regions.cheese&&cheese.meat>0&&cheese.ingredient>0){
    cheese.timer+=pdt;game.machine.cheeseMixerPulse=Math.max(game.machine.cheeseMixerPulse,.25);
    if(cheese.timer>=cheese.rate){
      cheese.timer=0;cheese.meat--;cheese.ingredient--;cheese.output++;game.stats.cheeseMade++;
      spawnFlight('cheeseSausage',zones.cheeseMixer.x,zones.cheeseMixer.y,zones.cheeseOut.x,zones.cheeseOut.y,1,{height:80});
      particles(zones.cheeseOut.x,zones.cheeseOut.y,'#ffd45a',8,.7);updateTasks();
    }
  }
  if(game.regions.cheese&&cheese.stock>0){
    cheese.saleTimer+=pdt;
    if(cheese.saleTimer>=2.35){
      cheese.saleTimer=0;cheese.stock--;game.machine.cheeseCounterPulse=1;
      spawnFlight('cash',zones.cheeseCounter.x,zones.cheeseCounter.y,zones.cash.x,zones.cash.y,1,{duration:.58,height:130,done:'cash',amount:CFG.products.cheeseSausage.value+liveOps.productBonus('cheeseSausage')});
    }
  }

  const spicy=game.premium.spicy;
  if(game.regions.spice&&spicy.meat>0&&spicy.ingredient>0){
    spicy.timer+=pdt;game.machine.spiceMixerPulse=Math.max(game.machine.spiceMixerPulse,.25);
    if(spicy.timer>=spicy.rate){
      spicy.timer=0;spicy.meat--;spicy.ingredient--;spicy.output++;game.stats.spicyMade++;
      spawnFlight('spicyBox',zones.spiceMixer.x,zones.spiceMixer.y,zones.spicyOut.x,zones.spicyOut.y,1,{height:85});
      particles(zones.spicyOut.x,zones.spicyOut.y,'#ff745d',9,.8);updateTasks();
    }
  }
  if(game.regions.spice&&spicy.stock>0){
    spicy.saleTimer+=pdt;
    const interval=game.regions.export?1.55:2.75;
    if(spicy.saleTimer>=interval){
      spicy.saleTimer=0;spicy.stock--;game.machine.exportDockPulse=1;
      const value=game.regions.export?CFG.products.spicyBox.exportValue:CFG.products.spicyBox.value;
      spawnFlight('cash',zones.exportDock.x,zones.exportDock.y,zones.cash.x,zones.cash.y,1,{duration:.65,height:145,done:'cash',amount:value});
    }
  }

  if(game.regions.giant){
    if(game.giant.state==='inbound'){
      game.giant.inbound+=pdt;
      game.machine.giantSlicerPulse=Math.max(game.machine.giantSlicerPulse,.16);
      if(game.giant.inbound>=GCFG.giantLine.inboundSeconds){
        game.giant.inbound=GCFG.giantLine.inboundSeconds;
        game.giant.state='ready';
        popup('整根香肠已就位','#5ee8f2',2180,880);
        particles(2180,650,'#5ee8f2',24,1.1);addShake(5);chord([440,660,880],.18,.026);
      }
    }else if(game.giant.state==='processing'){
      const rate=giantCutRate();
      game.giant.cutTimer+=pdt;
      game.machine.giantSlicerPulse=Math.max(game.machine.giantSlicerPulse,.35);
      while(game.giant.cutTimer>=rate&&game.giant.remaining>0){
        game.giant.cutTimer-=rate;
        game.giant.remaining--;game.giant.output++;
        spawnFlight('giantSlice',2250,700,zones.giantOutput.x,zones.giantOutput.y,1,{duration:.42,height:75,scale:.86});
        metalSparkBurst(2180,650,5);addShake(1.7);tone(165,.035,'square',.008);
        if(game.giant.remaining<=0){
          game.giant.state='empty';game.giant.cycles++;game.stats.giantCycles++;
          popup('整根切片完成！','#ffd45a',2180,835);
          queueShowcase('giantComplete',2280,760,{once:true});
          particles(2180,700,'#ffd45a',34,1.35);setCameraCue(2280,760,1.25,.86);
          addShake(8);chord([523,659,784,1046],.28,.034);updateTasks();persistProgress();
          break;
        }
      }
    }
  }

  updateHam(dt,pdt);
  updateLogistics(pdt);

  game.customerTimer-=dt;
  if(game.customerTimer<=0){
    if(game.customers.filter(c=>c.state!=='leave').length<Math.min(CFG.customers.maxCustomers,currentQuality().maxCustomers))spawnCustomer();
    game.customerTimer=1.85+Math.random()*1.15;
  }
  updateStaff(dt);updateTasks();
}
function spawnCustomer(vip=false){
  if(game.customers.filter(customer=>customer.state!=='leave').length>=currentReleaseCaps().customers)return false;
  game.customers.push({
    x:customerPath[0].x,y:customerPath[0].y,prevX:customerPath[0].x,prevY:customerPath[0].y,
    vx:0,vy:0,pathIndex:1,targetX:customerPath[1].x,targetY:customerPath[1].y,
    state:'path',wait:0,kind:(Math.random()*(CFG.customers.variants||6))|0,order:Math.random(),
    direction:4,walkClock:Math.random()*8,action:0,slot:-1,vip:!!vip
  });
  return true;
}
function targetCustomer(c,x,y,dt,sharpness=4.8){
  const ox=c.x,oy=c.y;
  c.x=expApproach(c.x,x,sharpness,dt);c.y=expApproach(c.y,y,sharpness,dt);
  c.vx=(c.x-ox)/dt;c.vy=(c.y-oy)/dt;
  c.direction=directionIndex(c.vx,c.vy,c.direction);
  c.walkClock+=dt*(4+Math.hypot(c.vx,c.vy)/65);
  return Math.hypot(c.x-x,c.y-y)<5;
}

function separateCustomers(){
  for(let i=0;i<game.customers.length;i++){
    const a=game.customers[i];
    if(a.state==='leave')continue;
    for(let j=i+1;j<game.customers.length;j++){
      const b=game.customers[j];
      if(b.state==='leave')continue;
      let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
      const min=48;
      if(d>0&&d<min){
        const push=(min-d)*.22, nx=dx/d,ny=dy/d;
        if(a.state==='path'){a.x-=nx*push;a.y-=ny*push;}
        if(b.state==='path'){b.x+=nx*push;b.y+=ny*push;}
      }
    }
  }
}

function updateCustomers(dt){
  const queue=game.customers.filter(c=>c.state==='queue'||c.state==='buy'||c.state==='take');
  queue.sort((a,b)=>a.order-b.order);
  queue.forEach((c,index)=>c.slot=Math.min(index,queueSlots.length-1));

  for(const c of game.customers){
    c.prevX=c.x;c.prevY=c.y;
    if(c.state==='path'){
      const target=customerPath[c.pathIndex];
      if(targetCustomer(c,target.x,target.y,dt)){
        c.pathIndex++;
        if(c.pathIndex>=customerPath.length)c.state='queue';
        else{c.targetX=customerPath[c.pathIndex].x;c.targetY=customerPath[c.pathIndex].y;}
      }
    }else if(c.state==='queue'){
      const slot=queueSlots[c.slot];
      if(targetCustomer(c,slot.x,slot.y,dt)&&c.slot===0){
        c.state='buy';c.wait=.36;c.action=0;
      }
    }else if(c.state==='buy'){
      c.vx=c.vy=0;c.wait-=dt;c.action=Math.min(1,c.action+dt*3.2);
      if(c.wait<=0){
        if(game.counterStock>0){
          game.counterStock--;c.state='take';c.wait=.46;c.action=0;game.machine.counterPulse=1;
          spawnFlight('cooked',1075,1370,c.x,c.y-85,1,{targetKind:'customer',targetRef:c,duration:.34,height:55});
        }else c.wait=.45;
      }
    }else if(c.state==='take'){
      c.vx=c.vy=0;c.wait-=dt;c.action=Math.min(1,c.action+dt*3);
      if(c.wait<=0){
        const saleValue=registerCustomerSale(c);
        spawnFlight('cash',c.x,c.y-90,zones.cash.x,zones.cash.y,1,{
          duration:.46,height:95,done:'cash',amount:saleValue,scale:c.vip?1.05:.85
        });
        if(c.vip)popup('VIP小费 +$'+CFG.showcase.rush.vipTip,'#ffd45a',c.x,c.y-105);
        game.stats.baseSold++;updateTasks();
        c.state='leave';c.targetX=165;c.targetY=1500;
      }
    }else if(c.state==='leave'){
      if(targetCustomer(c,c.targetX,c.targetY,dt,3.8)){
        c.x=-180;c.y=1500;
      }
    }
  }
  separateCustomers();
  game.customers=game.customers.filter(c=>c.x>-150&&c.y<WORLD_H+150);
}
function updateEffects(dt){
  for(let i=game.particles.length-1;i>=0;i--){
    const p=game.particles[i];
    p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=210*dt;
    if(p.life<=0){particlePool.release(p);game.particles.splice(i,1);}
  }
  for(let i=game.popups.length-1;i>=0;i--){
    const p=game.popups[i];p.life-=dt;p.y-=45*dt;
    if(p.life<=0){popupPool.release(p);game.popups.splice(i,1);}
  }
  for(let i=game.flyItems.length-1;i>=0;i--){
    const item=game.flyItems[i];item.age+=dt;
    if(item.age>=item.duration&&!item.resolved){
      item.resolved=true;if(item.done)resolveFlightDone(item);
    }
    if(item.age>=item.duration+.05){flightPool.release(item);game.flyItems.splice(i,1);}
  }
}
function worldToScreen(x,y,camX,camY,zoom){return{x:(x-camX)*zoom+W/2,y:(y-camY)*zoom+H/2};}
function drawWorldSprite(image,x,y,w,h,anchorX,anchorY,camX,camY,zoom,offsetY=0,scale=1){
  const p=worldToScreen(x,y,camX,camY,zoom),z=zoom*scale;
  ctx.drawImage(image,p.x-w*anchorX*z,p.y-h*anchorY*z+offsetY*zoom,w*z,h*z);
}
function productImage(type){return assets[type]||assets.cooked;}
function inventoryStage(count){
  if(count<=10)return{level:1,label:'小托盘',shown:Math.min(count,10),cols:2};
  if(count<=30)return{level:2,label:'整齐货堆',shown:Math.min(count,18),cols:3};
  if(count<=60)return{level:3,label:'大型储料',shown:Math.min(count,26),cols:5};
  return{level:4,label:'爆仓肉山',shown:Math.min(count,34),cols:7};
}
function drawFoodStack(worldX,worldY,count,type,camX,camY,zoom,spacing=8,scale=1){
  if(count<=0)return;
  const image=productImage(type),p=worldToScreen(worldX,worldY,camX,camY,zoom);
  const compact=scale<.66;
  if(compact){
    const shown=Math.min(count,18);
    for(let i=0;i<shown;i++){
      const rowOffset=Math.sin(i*.9+game.time*2)*.8,itemScale=scale*zoom;
      ctx.drawImage(image,p.x-image.width*itemScale/2+rowOffset,
        p.y-i*spacing*zoom-image.height*itemScale*.72,
        image.width*itemScale,image.height*itemScale);
    }
    if(count>shown)text3D(String(count),p.x+30*zoom,p.y-shown*spacing*zoom,17*zoom,'#fff','#183148',3);
    return;
  }

  const stage=inventoryStage(count);
  const pallet=assets.inventoryPalletV16;
  const palletScale=zoom*(stage.level>=3?1.0:.86);
  ctx.drawImage(pallet,p.x-pallet.width*palletScale/2,p.y-pallet.height*palletScale*.48,
    pallet.width*palletScale,pallet.height*palletScale);

  const cols=stage.cols,rows=Math.ceil(stage.shown/cols);
  const itemScale=zoom*scale*(stage.level===4?.66:stage.level===3?.72:.78);
  const xStep=Math.max(20,image.width*itemScale*.28);
  const yStep=stage.level>=3?12*zoom:10*zoom;
  for(let i=0;i<stage.shown;i++){
    const row=Math.floor(i/cols),col=i%cols;
    const centered=col-(Math.min(cols,stage.shown-row*cols)-1)/2;
    const mound=stage.level>=3?Math.abs(centered)*3.2*zoom:0;
    const sway=Math.sin(i*1.73+game.time*.9)*.65;
    const x=p.x+centered*xStep+sway;
    const y=p.y-row*yStep-mound-image.height*itemScale*.67;
    ctx.drawImage(image,x-image.width*itemScale/2,y,image.width*itemScale,image.height*itemScale);
  }

  const labelColor=stage.level===4?'#ff725e':stage.level===3?'#ffd45a':'#5ee8f2';
  roundedRect(p.x-58*zoom,p.y-(rows*yStep+image.height*itemScale*.7)-34*zoom,116*zoom,29*zoom,11*zoom);
  ctx.fillStyle='rgba(17,44,66,.82)';ctx.fill();
  ctx.fillStyle=labelColor;ctx.font=`900 ${12*zoom}px Arial`;ctx.textAlign='center';
  ctx.fillText(`${stage.label} · ${count}`,p.x,p.y-(rows*yStep+image.height*itemScale*.7)-14*zoom);
  if(stage.level===4){
    ctx.save();ctx.globalAlpha=.25+.12*Math.sin(game.time*5);
    ctx.strokeStyle='#ff725e';ctx.lineWidth=5*zoom;
    ctx.beginPath();ctx.ellipse(p.x,p.y-25*zoom,95*zoom,42*zoom,0,0,TAU);ctx.stroke();ctx.restore();
  }
}
function drawCashPile(camX,camY,zoom){
  const amount=game.cashPile;if(amount<=0)return;
  const p=worldToScreen(zones.cash.x,zones.cash.y,camX,camY,zoom),img=assets.cashBundleV16;
  const shown=amount<=40?1:amount<=120?6:amount<=300?12:20;
  const cols=amount<=40?1:amount<=120?3:4;
  const pallet=assets.inventoryPalletV16;
  const ps=.72*zoom;
  ctx.drawImage(pallet,p.x-pallet.width*ps/2,p.y-pallet.height*ps*.44,pallet.width*ps,pallet.height*ps);
  for(let i=0;i<shown;i++){
    const row=Math.floor(i/cols),col=i%cols,center=col-(Math.min(cols,shown-row*cols)-1)/2;
    const sc=.68*zoom;
    ctx.drawImage(img,p.x+center*34*zoom-img.width*sc/2,p.y-row*12*zoom-img.height*sc*.66,img.width*sc,img.height*sc);
  }
  text3D('$'+amount,p.x,p.y-(Math.ceil(shown/cols)*12+58)*zoom,19*zoom,'#43dc82','#17643b',3);
  if(amount>300)text3D('现金墙',p.x,p.y+20*zoom,14*zoom,'#ffd45a','#6b4a00',2);
}
function drawFlight(item,camX,camY,zoom){
  if(item.age<0)return;
  const t=clamp(item.age/item.duration,0,1),e=smooth(t),target=flightTarget(item);
  const xw=lerp(item.x0,target.x,e),yw=lerp(item.y0,target.y,e)-Math.sin(Math.PI*t)*item.height;
  const p=worldToScreen(xw,yw,camX,camY,zoom),image=assets[item.type==='cash'?'cash':item.type==='package'?'packageV7':item.type];
  const pulse=.78+Math.sin(Math.PI*t)*.25,scale=zoom*item.scale*pulse;
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(item.spin*t);
  ctx.drawImage(image,-image.width*scale/2,-image.height*scale/2,image.width*scale,image.height*scale);
  ctx.restore();
}
function machineAnimationFrame(machineType){
  if(machineType==='slicer'){
    if(game.raw+game.pendingRaw>=(GCFG.rawStockCap||90))return 0;
    return Math.min(MACHINE_FRAMES-1,Math.floor(clamp(game.rawTimer/game.rawRate,0,.999)*MACHINE_FRAMES));
  }
  if(machineType==='oven'){
    if(game.ovenQueue>0)return Math.min(MACHINE_FRAMES-1,Math.floor(clamp(game.ovenTimer/game.ovenRate,0,.999)*MACHINE_FRAMES));
    return Math.floor(game.time*1.5)%2;
  }
  if(machineType==='counter'){
    const pulse=Math.max(game.machine.counterPulse,game.machine.salePulse);
    if(pulse>0)return Math.min(MACHINE_FRAMES-1,Math.floor((1-pulse)*MACHINE_FRAMES));
    return game.counterStock>0?Math.floor(game.time*1.8)%3:0;
  }
  if(machineType==='packer'){
    if(game.machine.packerPulse>0)return Math.min(MACHINE_FRAMES-1,Math.floor((1-game.machine.packerPulse)*MACHINE_FRAMES));
    return 0;
  }
  if(machineType==='cheeseMixer'){
    const p=game.premium.cheese;
    return p.meat>0&&p.ingredient>0?Math.min(11,Math.floor(clamp(p.timer/p.rate,0,.999)*12)):0;
  }
  if(machineType==='cheeseCounter')return game.machine.cheeseCounterPulse>0?Math.min(11,Math.floor((1-game.machine.cheeseCounterPulse)*12)):0;
  if(machineType==='spiceMixer'){
    const p=game.premium.spicy;
    return p.meat>0&&p.ingredient>0?Math.min(11,Math.floor(clamp(p.timer/p.rate,0,.999)*12)):0;
  }
  if(machineType==='exportDock')return game.machine.exportDockPulse>0?Math.min(11,Math.floor((1-game.machine.exportDockPulse)*12)):0;
  if(machineType==='giantSlicer'){
    if(game.giant.state==='processing')return Math.min(11,Math.floor(clamp(game.giant.cutTimer/giantCutRate(),0,.999)*12));
    if(game.giant.state==='inbound')return Math.floor(game.time*4)%3;
    return 0;
  }
  if(machineType==='beltRouter'){
    const routes=['counter','cheese','spice'];
    const routeIndex=Math.max(0,routes.indexOf(game.logistics.route));
    return Math.min(11,routeIndex*4+(Math.floor(game.time*6)%4));
  }
  if(machineType==='hamWrapper'){
    if(game.ham.state==='wrapping')return Math.floor(game.time*(8+game.ham.speedLevel))%12;
    if(game.ham.state==='seasoning')return 7+Math.floor(game.time*5)%3;
    if(game.ham.state==='baking')return 9+Math.floor(game.time*4)%3;
    if(game.ham.state==='inbound')return Math.floor(game.time*3)%3;
    if(game.ham.state==='ready')return 11;
    return 0;
  }
  return 0;
}
function machineSheet(machineType){
  if(machineType==='slicer')return assets.slicerSheetV7;
  if(machineType==='oven')return assets.ovenSheetV7;
  if(machineType==='counter')return assets.counterSheetV7;
  if(machineType==='packer')return assets.packerSheetV7;
  if(machineType==='cheeseMixer')return assets.cheeseMixerSheetV10;
  if(machineType==='cheeseCounter')return assets.cheeseCounterSheetV10;
  if(machineType==='spiceMixer')return assets.spiceMixerSheetV10;
  if(machineType==='exportDock')return assets.exportDockSheetV10;
  if(machineType==='giantSlicer')return assets.giantSlicerSheetV15;
  if(machineType==='beltRouter')return assets.beltRouterSheetV16;
  if(machineType==='hamWrapper')return assets.hamWrapperSheetV17;
  return null;
}
function drawMachineStatus(machineType,machine,camX,camY,zoom,active){
  const dx=game.player.x-machine.x,dy=game.player.y-machine.y;
  if(Math.hypot(dx,dy)>360&&!active)return;
  const p=worldToScreen(machine.x,machine.y-machine.h*.78,camX,camY,zoom);
  let label='',progress=0,color='#5ee8f2';
  if(machineType==='slicer'){
    label=`切片 ${game.raw}`;
    progress=clamp(game.rawTimer/game.rawRate,0,1);
  }else if(machineType==='oven'){
    label=`烟熏 ${game.ovenQueue}`;
    progress=game.ovenQueue?clamp(game.ovenTimer/game.ovenRate,0,1):0;
    color='#ffb34d';
  }else if(machineType==='counter'){
    label=`库存 ${game.counterStock}`;
    progress=clamp(game.counterStock/16,0,1);
    color='#59dc8a';
  }else if(machineType==='packer'){
    label='高级包装 ×9';progress=game.machine.packerPulse;color='#ffd450';
  }else if(machineType==='cheeseMixer'){
    const p=game.premium.cheese;label=`熟${p.meat} 芝${p.ingredient}`;progress=p.meat&&p.ingredient?clamp(p.timer/p.rate,0,1):0;color='#ffd45a';
  }else if(machineType==='cheeseCounter'){
    label=`芝士库存 ${game.premium.cheese.stock}`;progress=clamp(game.premium.cheese.stock/12,0,1);color='#ffd45a';
  }else if(machineType==='spiceMixer'){
    const p=game.premium.spicy;label=`熟${p.meat} 辣${p.ingredient}`;progress=p.meat&&p.ingredient?clamp(p.timer/p.rate,0,1):0;color='#ff745d';
  }else if(machineType==='exportDock'){
    label=`礼盒库存 ${game.premium.spicy.stock}`;progress=clamp(game.premium.spicy.stock/12,0,1);color='#ff745d';
  }else if(machineType==='giantSlicer'){
    label=giantStateLabel();color='#5ee8f2';
    progress=game.giant.state==='inbound'?clamp(game.giant.inbound/GCFG.giantLine.inboundSeconds,0,1):
      game.giant.state==='processing'?clamp(1-game.giant.remaining/Math.max(1,game.giant.total),0,1):
      game.giant.output?clamp(game.giant.output/60,0,1):0;
    roundedRect(p.x-105*zoom,p.y-21*zoom,210*zoom,42*zoom,14*zoom);
    ctx.fillStyle='rgba(17,44,66,.84)';ctx.fill();
    roundedRect(p.x-88*zoom,p.y+9*zoom,176*zoom,7*zoom,3*zoom);
    ctx.fillStyle='rgba(255,255,255,.18)';ctx.fill();
    roundedRect(p.x-88*zoom,p.y+9*zoom,176*zoom*progress,7*zoom,3*zoom);
    ctx.fillStyle=color;ctx.fill();
    ctx.fillStyle='#fff';ctx.font=`800 ${14*zoom}px Arial`;ctx.textAlign='center';ctx.fillText(label,p.x,p.y-2*zoom);
    return;
  }else if(machineType==='beltRouter'){
    label=game.logistics.jam?'堵塞：'+game.logistics.jamReason:
      game.logistics.enabled?`去向 ${logisticsRouteLabel()} · ${game.logistics.beltItems.length}件`:'自动传送已暂停';
    color=game.logistics.jam?'#ff5f57':game.logistics.enabled?'#5ee8f2':'#ff9b55';
    progress=clamp(game.logistics.beltItems.length/CFG.logistics.maxBeltItems,0,1);
    roundedRect(p.x-112*zoom,p.y-21*zoom,224*zoom,42*zoom,14*zoom);
    ctx.fillStyle='rgba(17,44,66,.86)';ctx.fill();
    roundedRect(p.x-92*zoom,p.y+9*zoom,184*zoom,7*zoom,3*zoom);
    ctx.fillStyle='rgba(255,255,255,.18)';ctx.fill();
    roundedRect(p.x-92*zoom,p.y+9*zoom,184*zoom*progress,7*zoom,3*zoom);
    ctx.fillStyle=color;ctx.fill();
    ctx.fillStyle='#fff';ctx.font=`800 ${13*zoom}px Arial`;ctx.textAlign='center';ctx.fillText(label,p.x,p.y-2*zoom);
    return;
  }else if(machineType==='hamWrapper'){
    label=hamStateLabel();
    color=game.ham.outputType==='wrappedHamPerfect'?'#c895ff':
      game.ham.outputType==='wrappedHamPremium'?'#ffd45a':
      game.ham.state==='wrapping'?'#ff8a75':'#5ee8f2';
    progress=game.ham.state==='inbound'?clamp(game.ham.inbound/CFG.ham.inboundSeconds,0,1):
      game.ham.state==='loading'?clamp((game.ham.baconBuffer/CFG.ham.baconRequired+game.ham.spiceBuffer/CFG.ham.spiceRequired)/2,0,1):
      game.ham.state==='wrapping'?clamp((game.ham.wrapsDone+game.ham.wrapTimer/hamWrapInterval())/CFG.ham.baconRequired,0,1):
      game.ham.state==='seasoning'?clamp(game.ham.seasonTimer/CFG.ham.seasonSeconds,0,1):
      game.ham.state==='baking'?clamp(game.ham.bakeTimer/hamBakeSeconds(),0,1):
      game.ham.state==='ready'?1:0;
    roundedRect(p.x-140*zoom,p.y-22*zoom,280*zoom,44*zoom,15*zoom);
    ctx.fillStyle='rgba(17,44,66,.88)';ctx.fill();
    roundedRect(p.x-116*zoom,p.y+10*zoom,232*zoom,7*zoom,3*zoom);
    ctx.fillStyle='rgba(255,255,255,.18)';ctx.fill();
    roundedRect(p.x-116*zoom,p.y+10*zoom,232*zoom*progress,7*zoom,3*zoom);
    ctx.fillStyle=color;ctx.fill();
    ctx.fillStyle='#fff';ctx.font=`800 ${13*zoom}px Arial`;ctx.textAlign='center';
    ctx.fillText(label,p.x,p.y-2*zoom);
    return;
  }
  roundedRect(p.x-64*zoom,p.y-19*zoom,128*zoom,38*zoom,13*zoom);
  ctx.fillStyle='rgba(17,44,66,.76)';ctx.fill();
  roundedRect(p.x-51*zoom,p.y+7*zoom,102*zoom,6*zoom,3*zoom);
  ctx.fillStyle='rgba(255,255,255,.18)';ctx.fill();
  roundedRect(p.x-51*zoom,p.y+7*zoom,102*zoom*progress,6*zoom,3*zoom);
  ctx.fillStyle=color;ctx.fill();
  ctx.fillStyle='#fff';ctx.font=`800 ${14*zoom}px Arial`;ctx.textAlign='center';
  ctx.fillText(label,p.x,p.y-1*zoom);
}
function drawGiantSausage(machine,screen,scale){
  if(game.giant.state==='empty')return;
  let stage=0,slide=0;
  if(game.giant.state==='processing'){
    stage=Math.min(12,Math.floor((1-game.giant.remaining/Math.max(1,game.giant.total))*12));
  }else if(game.giant.state==='inbound'){
    slide=-(1-clamp(game.giant.inbound/GCFG.giantLine.inboundSeconds,0,1))*300*scale;
  }
  ctx.drawImage(assets.giantSausageStagesV15,
    mappedStage(assets.giantSausageStagesV15,stage,12,720)*720,0,720,250,
    screen.x-365*scale+slide,screen.y-446*scale,
    720*scale,250*scale);
}
function drawHamWorkpiece(machine,screen,scale){
  const stage=hamVisualStage();if(stage<0)return;
  let slide=0;
  if(game.ham.state==='inbound'){
    slide=(1-clamp(game.ham.inbound/CFG.ham.inboundSeconds,0,1))*330*scale;
  }
  ctx.drawImage(assets.hamWrapStagesV17,
    mappedStage(assets.hamWrapStagesV17,stage,11,700)*700,0,700,350,
    screen.x-350*scale+slide,screen.y-506*scale,
    700*scale,350*scale);
}
function drawMachine(machine,camX,camY,zoom){
  const machineType=machine.logicId||machine.id;
  if(machineType==='packer'&&!game.regions.packing)return;
  if(machine.region&&!game.regions[machine.region])return;
  const sheet=machineSheet(machineType);
  const frame=safeFrame(sheet,machineAnimationFrame(machineType),machine.w);
  const pulse=machineType==='slicer'?game.machine.slicerPulse:
    machineType==='oven'?game.machine.ovenPulse:
    machineType==='counter'?Math.max(game.machine.counterPulse,game.machine.salePulse):
    machineType==='packer'?game.machine.packerPulse:
    machineType==='cheeseMixer'?game.machine.cheeseMixerPulse:
    machineType==='cheeseCounter'?game.machine.cheeseCounterPulse:
    machineType==='spiceMixer'?game.machine.spiceMixerPulse:
    machineType==='exportDock'?game.machine.exportDockPulse:
    machineType==='giantSlicer'?game.machine.giantSlicerPulse:
    machineType==='beltRouter'?Math.max(game.machine.beltRouterPulse,game.logistics.routePulse):
    machineType==='hamWrapper'?game.machine.hamWrapperPulse:0;
  const bounce=Math.sin(pulse*Math.PI)*-4;
  const screen=worldToScreen(machine.x,machine.y,camX,camY,zoom);
  const scale=zoom*(1+pulse*.012)*machineVisualScale(machineType);
  V25Visual.beforeMachine(ctx,machineType,machine,screen,scale,game);
  ctx.save();ctx.globalAlpha=1;
  if(machineType==='giantSlicer')drawGiantSausage(machine,screen,scale);
  ctx.drawImage(sheet,
    frame*machine.w,0,machine.w,machine.h,
    screen.x-machine.w*machine.anchorX*scale,
    screen.y-machine.h*machine.anchorY*scale+bounce*zoom,
    machine.w*scale,machine.h*scale);
  if(machineType==='hamWrapper')drawHamWorkpiece(machine,screen,scale);
  ctx.restore();
  drawMachineLevelTrim(machineType,screen,zoom);

  if(machineType==='counter'){
    drawFoodStack(1075,1370,Math.min(game.counterStock,14),'cooked',camX,camY,zoom,4,.62);
  }else if(machineType==='cheeseCounter'){
    drawFoodStack(zones.cheeseCounter.x,zones.cheeseCounter.y-85,Math.min(game.premium.cheese.stock,10),'cheeseSausage',camX,camY,zoom,4,.58);
  }else if(machineType==='exportDock'){
    drawFoodStack(zones.exportDock.x,zones.exportDock.y-85,Math.min(game.premium.spicy.stock,10),'spicyBox',camX,camY,zoom,4,.56);
  }
  if(machineType==='oven'&&game.ovenQueue>0){
    const mouth=worldToScreen(1310,735,camX,camY,zoom);
    const flicker=.9+Math.sin(game.time*19)*.1;
    const glow=ctx.createRadialGradient(mouth.x,mouth.y,2,mouth.x,mouth.y,78*zoom*flicker);
    glow.addColorStop(0,'rgba(255,235,130,.62)');
    glow.addColorStop(.55,'rgba(255,110,25,.28)');
    glow.addColorStop(1,'rgba(255,80,15,0)');
    ctx.fillStyle=glow;ctx.beginPath();ctx.arc(mouth.x,mouth.y,78*zoom*flicker,0,TAU);ctx.fill();
  }
  drawMachineStatus(machineType,machine,camX,camY,zoom,
    pulse>0||machineType==='oven'&&game.ovenQueue>0||
    machineType==='giantSlicer'&&game.giant.state!=='empty'||
    machineType==='beltRouter'&&game.regions.logistics||
    machineType==='hamWrapper'&&game.ham.state!=='empty');
  V25Visual.afterMachine(ctx,machineType,machine,screen,scale,game);
}
function drawGate(camX,camY,zoom){
  if(game.region.gateAlpha<=0)return;
  const p=worldToScreen(1420,2000,camX,camY,zoom),alpha=game.region.gateAlpha;
  ctx.save();ctx.globalAlpha=alpha;
  ctx.drawImage(assets.gate,p.x-180*zoom,p.y-130*zoom,360*zoom,160*zoom);
  const remain=Math.max(0,game.region.unlockAt-game.earned);
  text3D(remain?`还需 $${remain}`:'解锁中',p.x,p.y+18*zoom,16*zoom,'#fff','#183148',3);
  ctx.restore();
}
function playerActionProgress(){
  const p=game.player;
  return p.action?clamp(p.actionTime/p.actionDuration,0,1):0;
}
function playerAnimation(){
  const p=game.player,t=playerActionProgress();
  if(p.action){
    if(p.action.startsWith('pickup'))return{sheet:assets.playerPickupV6,frame:Math.min(7,Math.floor(t*8)),kind:'pickup'};
    if(p.action.startsWith('drop'))return{sheet:assets.playerDropV6,frame:Math.min(7,Math.floor(t*8)),kind:'drop'};
    if(p.action==='collect')return{sheet:assets.playerCollectV6,frame:Math.min(7,Math.floor(t*8)),kind:'collect'};
    if(p.action==='upgrade')return{sheet:assets.playerCelebrateV6,frame:Math.min(7,Math.floor(t*8)),kind:'celebrate'};
  }
  if(p.inventory){
    return p.moving
      ?{sheet:assets.playerCarryWalkV6,frame:Math.floor(p.walkClock)%8,kind:'carry'}
      :{sheet:assets.playerCarryIdleV6,frame:Math.floor(game.time*3)%8,kind:'carry'};
  }
  return p.moving
    ?{sheet:assets.playerWalkV6,frame:Math.floor(p.walkClock)%8,kind:'walk'}
    :{sheet:assets.playerIdleV6,frame:Math.floor(game.time*2.4)%8,kind:'idle'};
}
function cargoVisual(){
  const p=game.player,t=playerActionProgress();
  if(p.action&&p.action.startsWith('drop')){
    const fade=1-smooth(clamp((t-.28)/.5,0,1));
    return{type:p.actionCargoType,count:p.actionCargoCount,alpha:fade,lift:smooth(t)*18,forward:smooth(t)*20};
  }
  if(p.action&&p.action.startsWith('pickup')){
    const fade=smooth(clamp((t-.28)/.42,0,1));
    return{type:p.inventoryType,count:p.inventory,alpha:fade,lift:(1-fade)*32,forward:0};
  }
  if(p.inventory)return{type:p.inventoryType,count:p.inventory,alpha:1,lift:0,forward:0};
  return null;
}
function cargoOffset(direction){
  return[
    {x:0,y:-112,behind:false},{x:-19,y:-112,behind:false},
    {x:-34,y:-116,behind:false},{x:-20,y:-122,behind:true},
    {x:0,y:-126,behind:true},{x:20,y:-122,behind:true},
    {x:34,y:-116,behind:false},{x:19,y:-112,behind:false}
  ][direction];
}
function drawCargoV6(screen,p,visual,zoom,behind){
  if(!visual||!visual.type||!visual.count||visual.alpha<=0)return;
  const off=cargoOffset(p.direction);
  if(off.behind!==behind)return;
  const image=productImage(visual.type),shown=Math.min(visual.count,40);
  const directionForward=[
    [0,1],[-.7,.7],[-1,0],[-.7,-.7],[0,-1],[.7,-.7],[1,0],[.7,.7]
  ][p.direction];
  const baseX=screen.x+off.x*zoom+directionForward[0]*visual.forward*zoom;
  const baseY=screen.y+off.y*zoom+visual.lift*zoom+directionForward[1]*visual.forward*.35*zoom+p.cargoLift*zoom;
  const spacing=shown>=34?8.7:shown>=24?8.1:7.35;
  ctx.save();ctx.globalAlpha=visual.alpha;

  const tray=assets.inventoryPalletV16,trayScale=.46*zoom;
  ctx.drawImage(tray,baseX-tray.width*trayScale/2,baseY-tray.height*trayScale*.50,tray.width*trayScale,tray.height*trayScale);

  for(let i=0;i<shown;i++){
    const ratio=i/Math.max(1,shown-1);
    const delayedLean=p.cargoLean*ratio*.48;
    const softWave=Math.sin(p.walkClock*Math.PI*.72-i*.16)*1.25*ratio;
    const itemScale=zoom*(visual.type==='giantSlice'?.78:.88)*(1-ratio*.0025);
    ctx.drawImage(image,
      baseX-image.width*itemScale/2+(delayedLean+softWave)*zoom,
      baseY-i*spacing*zoom-image.height*itemScale*.72,
      image.width*itemScale,image.height*itemScale);
  }
  const topY=baseY-shown*spacing*zoom;
  if(visual.count>=24){
    roundedRect(baseX-41*zoom,topY-31*zoom,82*zoom,27*zoom,10*zoom);
    ctx.fillStyle=visual.count>=35?'rgba(224,82,76,.92)':'rgba(17,44,66,.84)';ctx.fill();
    ctx.fillStyle='#fff';ctx.font=`900 ${13*zoom}px Arial`;ctx.textAlign='center';
    ctx.fillText(`货塔 ${visual.count}`,baseX,topY-13*zoom);
  }else if(visual.count>shown){
    text3D(String(visual.count),baseX+39*zoom,topY,18*zoom,'#fff','#183148',3);
  }
  ctx.restore();
}
function drawPlayer(xw,yw,camX,camY,zoom){
  const screen=worldToScreen(xw,yw,camX,camY,zoom),p=game.player;
  const anim=playerAnimation(),cargo=cargoVisual();
  const speed=Math.hypot(p.vx,p.vy),scale=zoom*(1+Math.min(speed/5200,.025));
  V25Visual.beforeCharacter(ctx,screen,zoom,'player',p);
  const visualLean=V25Visual.characterLean(p);ctx.save();ctx.globalAlpha=1;ctx.translate(screen.x,screen.y);ctx.rotate(visualLean);ctx.translate(-screen.x,-screen.y);
  drawCargoV6(screen,p,cargo,zoom,true);
  const skin=skinConfig();ctx.save();ctx.filter=skin.filter||'none';
  ctx.drawImage(anim.sheet,
    safeFrame(anim.sheet,anim.frame,PLAYER_W)*PLAYER_W,p.direction*PLAYER_H,PLAYER_W,PLAYER_H,
    screen.x-PLAYER_W*.5*scale,screen.y-PLAYER_H*.89*scale,
    PLAYER_W*scale,PLAYER_H*scale);ctx.restore();
  if(skin.id!=='arctic'){
    ctx.save();ctx.globalAlpha=.78;ctx.strokeStyle=skin.accent;ctx.lineWidth=3*zoom;
    ctx.beginPath();ctx.ellipse(screen.x,screen.y-8*zoom,35*zoom,13*zoom,0,0,TAU);ctx.stroke();ctx.restore();
  }
  drawCargoV6(screen,p,cargo,zoom,false);ctx.restore();
  V25Visual.afterCharacter(ctx,screen,zoom,'player',p);
}

function drawStaff(actor,alpha,camX,camY,zoom){
  const x=lerp(actor.prevX,actor.x,alpha),y=lerp(actor.prevY,actor.y,alpha);
  const screen=worldToScreen(x,y,camX,camY,zoom);
  const sheet=assets[CFG.staff[actor.type].asset],frame=safeFrame(assets[CFG.staff[actor.type].asset],Math.floor(actor.walkClock),PLAYER_W);
  ctx.save();ctx.globalAlpha=1;
  ctx.drawImage(sheet,frame*PLAYER_W,actor.direction*PLAYER_H,PLAYER_W,PLAYER_H,
    screen.x-PLAYER_W*.46*zoom,screen.y-PLAYER_H*.86*zoom,PLAYER_W*.92*zoom,PLAYER_H*.92*zoom);
  ctx.restore();
  ctx.fillStyle='rgba(17,44,66,.72)';roundedRect(screen.x-38*zoom,screen.y-185*zoom,76*zoom,24*zoom,10*zoom);ctx.fill();
  ctx.fillStyle='#fff';ctx.font=`800 ${12*zoom}px Arial`;ctx.textAlign='center';
  ctx.fillText(CFG.staff[actor.type].label,screen.x,screen.y-168*zoom);
}

function drawCustomer(c,alpha,camX,camY,zoom){
  const xw=lerp(c.prevX,c.x,alpha),yw=lerp(c.prevY,c.y,alpha);
  const screen=worldToScreen(xw,yw,camX,camY,zoom);
  const moving=Math.hypot(c.vx,c.vy)>10;
  let sheet,frame;
  if(c.state==='buy'||c.state==='take'){
    sheet=assets['customerBuyV6_'+c.kind];
    frame=Math.min(7,Math.floor(clamp(c.action,0,1)*8));
  }else if(moving){
    sheet=assets['customerWalkV6_'+c.kind];
    frame=Math.floor(c.walkClock)%8;
  }else{
    sheet=assets['customerIdleV6_'+c.kind];
    frame=Math.floor((game.time*2+c.order*7))%8;
  }
  frame=safeFrame(sheet,frame,CUSTOMER_W);
  V25Visual.beforeCharacter(ctx,screen,zoom,'customer',c);
  const customerLean=V25Visual.characterLean(c);ctx.save();ctx.globalAlpha=1;ctx.translate(screen.x,screen.y);ctx.rotate(customerLean);ctx.translate(-screen.x,-screen.y);
  ctx.drawImage(sheet,
    frame*CUSTOMER_W,c.direction*CUSTOMER_H,CUSTOMER_W,CUSTOMER_H,
    screen.x-CUSTOMER_W*.5*zoom,screen.y-CUSTOMER_H*.88*zoom,
    CUSTOMER_W*zoom,CUSTOMER_H*zoom);
  if(c.vip){
    const crown=assets.vipCrownV18,cs=.58*zoom;
    ctx.drawImage(crown,screen.x-crown.width*cs/2,screen.y-218*zoom,crown.width*cs,crown.height*cs);
  }
  if(c.state==='buy'&&game.counterStock===0){
    ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(screen.x+29*zoom,screen.y-177*zoom,18*zoom,0,TAU);ctx.fill();
    ctx.fillStyle='#183148';ctx.font=`900 ${16*zoom}px Arial`;ctx.textAlign='center';
    ctx.fillText('?',screen.x+29*zoom,screen.y-171*zoom);
  }else if(c.state==='take'){
    ctx.fillStyle='rgba(255,255,255,.92)';ctx.beginPath();ctx.arc(screen.x+31*zoom,screen.y-176*zoom,17*zoom,0,TAU);ctx.fill();
    ctx.fillStyle='#e65c65';ctx.font=`900 ${15*zoom}px Arial`;ctx.textAlign='center';
    ctx.fillText('♥',screen.x+31*zoom,screen.y-170*zoom);
  }
  ctx.restore();V25Visual.afterCharacter(ctx,screen,zoom,'customer',c);
}
function drawPad(key,pad,camX,camY,zoom){
  const p=worldToScreen(pad.x,pad.y,camX,camY,zoom),image=assets['pad_'+key],up=game.upgrades[key];
  ctx.drawImage(image,p.x-55*zoom,p.y-41*zoom,110*zoom,82*zoom);
  text3D('$'+up.cost,p.x,p.y+31*zoom,13*zoom,'#fff','#183148',2);
}
function drawStationHint(area,camX,camY,zoom,active){
  if(area.id==='packer'&&!game.regions.packing)return;
  if(area.id.startsWith('cheese')&&!game.regions.cheese)return;
  if((area.id.startsWith('spice')||area.id==='chiliSupply'||area.id==='spicyOut'||area.id==='exportDock')&&!game.regions.spice)return;
  if(area.id==='hireChef'&&!game.regions.cheese)return;
  if(area.id==='hireCashier'&&!game.regions.export)return;
  if(area.id.startsWith('giant')&&!game.regions.giant)return;
  if(area.id.startsWith('belt')&&!game.regions.logistics)return;
  if(area.id.startsWith('ham')&&!game.regions.ham)return;
  if(area.id==='hamTruck'&&!game.ham.order.active)return;
  if(area.id==='hamOutput'&&game.ham.state!=='ready')return;
  const p=worldToScreen(area.standX,area.standY,camX,camY,zoom),pulse=1+Math.sin(game.time*5)*.06;
  ctx.save();ctx.globalAlpha=active?.86:.14;ctx.strokeStyle=active?'#5ee8f2':'#ffffff';
  ctx.lineWidth=(active?5:3)*zoom;ctx.beginPath();
  ctx.ellipse(p.x,p.y,(active?50:39)*zoom*pulse,(active?24:19)*zoom*pulse,0,0,TAU);ctx.stroke();
  const dwell=game.interactionDwell.id===area.id&&area.holdTime;
  if(dwell){
    const progress=clamp(game.interactionDwell.time/area.holdTime,0,1);
    ctx.strokeStyle='#ffd45a';ctx.lineWidth=7*zoom;ctx.beginPath();
    ctx.arc(p.x,p.y,34*zoom,-Math.PI/2,-Math.PI/2+TAU*progress);ctx.stroke();
  }
  if(active){
    const label=dwell?(area.hint||'停留确认'):area.label;
    roundedRect(p.x-76*zoom,p.y-82*zoom,152*zoom,34*zoom,12*zoom);
    ctx.fillStyle='rgba(17,44,66,.82)';ctx.fill();
    ctx.fillStyle='#fff';ctx.font=`800 ${14*zoom}px Arial`;ctx.textAlign='center';
    ctx.fillText(label,p.x,p.y-59*zoom);
  }
  ctx.restore();
}


function drawHirePad(type,zone,camX,camY,zoom){
  const config=CFG.staff[type],state=game.staff[type];
  if(state.hired)return;
  if(type==='chef'&&!game.regions.cheese)return;
  if(type==='cashier'&&!game.regions.export)return;
  const p=worldToScreen(zone.x,zone.y,camX,camY,zoom);
  ctx.save();ctx.globalAlpha=.92;
  ctx.fillStyle=type==='porter'?'#e1a43f':type==='chef'?'#45aa79':'#c65c86';
  ctx.beginPath();ctx.ellipse(p.x,p.y,58*zoom,38*zoom,0,0,TAU);ctx.fill();
  ctx.strokeStyle='rgba(255,255,255,.85)';ctx.lineWidth=3*zoom;ctx.stroke();
  text3D('$'+config.cost,p.x,p.y+3*zoom,15*zoom,'#fff','#183148',2);
  ctx.fillStyle='#fff';ctx.font=`800 ${13*zoom}px Arial`;ctx.textAlign='center';
  ctx.fillText(config.label,p.x,p.y-47*zoom);ctx.restore();
}
function drawProgressionLocks(camX,camY,zoom){
  for(const def of CFG.progression.regions){
    if(game.regions[def.id]||def.id==='packing')continue;
    const p=worldToScreen(def.focus[0],def.focus[1]-150,camX,camY,zoom);
    roundedRect(p.x-78*zoom,p.y-30*zoom,156*zoom,60*zoom,18*zoom);
    ctx.fillStyle='rgba(17,44,66,.78)';ctx.fill();
    ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font=`900 ${15*zoom}px Arial`;
    ctx.fillText(def.label,p.x,p.y-6*zoom);
    ctx.fillStyle='#ffd45a';ctx.font=`800 ${13*zoom}px Arial`;
    ctx.fillText(`累计 $${Math.min(game.totalIncome,def.threshold)} / ${def.threshold}`,p.x,p.y+15*zoom);
  }
}


function drawRecipeSign(recipeId,x,y,camX,camY,zoom){
  const recipe=CFG.recipes[recipeId];
  if(!recipe||!game.regions[recipe.region])return;
  const p=worldToScreen(x,y,camX,camY,zoom);
  const left=assets[recipe.ingredientA],right=assets[recipe.ingredientB],output=assets[recipe.output];
  const accent=recipeId==='cheeseSausage'?'#ffd45a':'#ff745d';
  ctx.save();
  roundedRect(p.x-145*zoom,p.y-55*zoom,290*zoom,104*zoom,20*zoom);
  ctx.fillStyle='rgba(255,255,255,.92)';ctx.fill();
  ctx.strokeStyle=accent;ctx.lineWidth=3*zoom;ctx.stroke();
  const drawIcon=(img,xx)=>{
    ctx.drawImage(img,p.x+xx*zoom-24*zoom,p.y-24*zoom,48*zoom,36*zoom);
  };
  drawIcon(left,-94);drawIcon(right,-28);drawIcon(output,58);
  ctx.fillStyle='#315064';ctx.font=`900 ${20*zoom}px Arial`;ctx.textAlign='center';
  ctx.fillText('+',p.x-61*zoom,p.y-4*zoom);ctx.fillText('=',p.x+15*zoom,p.y-4*zoom);
  ctx.fillStyle='#173148';ctx.font=`900 ${13*zoom}px Arial`;
  ctx.fillText('1份',p.x-94*zoom,p.y+28*zoom);ctx.fillText('1份',p.x-28*zoom,p.y+28*zoom);ctx.fillText('1份',p.x+58*zoom,p.y+28*zoom);
  ctx.fillStyle=accent;ctx.font=`900 ${14*zoom}px Arial`;
  const price=recipeId==='spicyBox'&&game.regions.export?recipe.exportPrice:recipe.price;
  ctx.fillText(`${recipe.title}  $${price}/份`,p.x,p.y-36*zoom);
  ctx.restore();
}
function drawPremiumContext(){
  const hint=premiumContext();if(!hint)return;
  roundedRect(34,166,652,62,20);ctx.fillStyle='rgba(17,44,66,.86)';ctx.fill();
  ctx.fillStyle=hint.color;ctx.font='900 17px Arial';ctx.textAlign='left';ctx.fillText(hint.title,56,191);
  ctx.fillStyle='#fff';ctx.font='800 16px Arial';ctx.fillText(hint.text,188,191);
  ctx.fillStyle='rgba(255,255,255,.64)';ctx.font='700 13px Arial';ctx.fillText('高级区域交互需在光圈内短暂停留，擦边不会触发',56,214);
}
function drawRecipeGuide(){
  const recipe=currentRecipeGuide();if(!recipe)return;
  ctx.fillStyle='rgba(8,25,40,.70)';ctx.fillRect(0,0,W,H);
  roundedRect(44,130,632,1010,38);ctx.fillStyle='rgba(255,255,255,.98)';ctx.fill();
  const accent=recipe.id==='cheeseSausage'?'#e5ac20':'#e65d50';
  text3D(recipe.title,360,210,47,recipe.id==='cheeseSausage'?'#ffd45a':'#ff745d','#713d25',7);
  ctx.fillStyle='#173148';ctx.textAlign='center';ctx.font='900 22px Arial';
  ctx.fillText(recipe.formula,360,282);
  roundedRect(205,310,310,58,19);ctx.fillStyle=accent;ctx.fill();
  ctx.fillStyle='#fff';ctx.font='900 24px Arial';
  const guidePrice=recipe.id==='spicyBox'?`普通 $${recipe.price} · 国际出口 $${recipe.exportPrice}`:`柜台售价 $${recipe.price}/份`;
  ctx.fillText(guidePrice,360,346);

  ctx.textAlign='left';ctx.fillStyle='#173148';ctx.font='900 19px Arial';
  ctx.fillText('操作流程',82,420);
  ctx.font='700 17px Arial';
  let yy=468;
  recipe.steps.forEach((step,index)=>{
    ctx.fillStyle=accent;ctx.beginPath();ctx.arc(92,yy-6,17,0,TAU);ctx.fill();
    ctx.fillStyle='#fff';ctx.font='900 14px Arial';ctx.textAlign='center';ctx.fillText(String(index+1),92,yy-1);
    ctx.fillStyle='#365467';ctx.font='700 16px Arial';ctx.textAlign='left';
    const lines=step.length>24?[step.slice(0,24),step.slice(24)]:[step];
    lines.forEach((line,lineIndex)=>ctx.fillText(line,125,yy+lineIndex*23));
    yy+=lines.length*23+28;
  });

  roundedRect(82,930,556,76,20);ctx.fillStyle='rgba(223,239,246,.88)';ctx.fill();
  ctx.fillStyle='#315064';ctx.font='800 15px Arial';ctx.textAlign='center';
  ctx.fillText('原料可分批投入，机器会自动按 1:1 配对加工',360,958);
  ctx.fillText('交互点已缩小并移入区域内部，需要停留确认',360,983);

  const pages=recipePages();
  roundedRect(116,1040,488,72,24);ctx.fillStyle=accent;ctx.fill();
  ctx.fillStyle='#fff';ctx.font='900 24px Arial';
  ctx.fillText(pages.length>1?'下一份配方 / 关闭':'知道了',360,1084);
  ctx.fillStyle='#7890a1';ctx.font='700 14px Arial';
  ctx.fillText(`配方 ${game.guide.page+1} / ${pages.length}`,360,1130);
}
function handleRecipeGuidePointer(){
  const pages=recipePages();
  if(pages.length>1&&game.guide.page<pages.length-1){game.guide.page++;return;}
  closeRecipeGuide();
}


function drawGiantPad(zone,label,value,color,camX,camY,zoom,enabled=true){
  if(!game.regions.giant)return;
  const p=worldToScreen(zone.x,zone.y,camX,camY,zoom);
  ctx.save();ctx.globalAlpha=enabled?.94:.48;
  ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(p.x,p.y,54*zoom,34*zoom,0,0,TAU);ctx.fill();
  ctx.strokeStyle='rgba(255,255,255,.88)';ctx.lineWidth=3*zoom;ctx.stroke();
  text3D(value,p.x,p.y+3*zoom,14*zoom,'#fff','#183148',2);
  ctx.fillStyle='#fff';ctx.font=`800 ${12*zoom}px Arial`;ctx.textAlign='center';
  ctx.fillText(label,p.x,p.y-44*zoom);ctx.restore();
}
function drawGiantLockedGate(camX,camY,zoom){
  if(game.regions.giant)return;
  const p=worldToScreen(1692,752,camX,camY,zoom);
  ctx.save();
  ctx.fillStyle='rgba(38,92,128,.96)';
  roundedRect(p.x-38*zoom,p.y-126*zoom,76*zoom,252*zoom,18*zoom);ctx.fill();
  ctx.strokeStyle='rgba(219,246,255,.9)';ctx.lineWidth=4*zoom;ctx.stroke();
  for(let i=-86;i<=86;i+=43){
    ctx.fillStyle=i===0?'#ffd45a':'#8fd8ec';
    ctx.beginPath();ctx.arc(p.x,p.y+i*zoom,10*zoom,0,TAU);ctx.fill();
  }
  text3D('累计 $950',p.x,p.y-151*zoom,14*zoom,'#fff','#173148',2);
  ctx.restore();
}

function drawGiantControls(camX,camY,zoom){
  if(!game.regions.giant)return;
  drawGiantPad(zones.giantOrder,'整根订货','$'+giantOrderCost(),'#3f9f78',camX,camY,zoom,game.giant.state==='empty');
  drawGiantPad(zones.giantStart,'启动切片',game.giant.state==='ready'?'启动':'等待','#e05c52',camX,camY,zoom,game.giant.state==='ready');
  drawGiantPad(zones.giantSizeUpgrade,`原料尺寸 Lv.${game.giant.sizeLevel}`,'$'+giantSizeUpgradeCost(),'#d49a2d',camX,camY,zoom,game.giant.state==='empty'&&game.giant.sizeLevel<5);
  drawGiantPad(zones.giantBladeUpgrade,`刀片速度 Lv.${game.giant.bladeLevel}`,'$'+giantBladeUpgradeCost(),'#3c84c7',camX,camY,zoom,game.giant.bladeLevel<5);
}
function drawGiantContext(){
  if(!game.regions.giant||game.player.x<1680||game.player.y>1450)return;
  roundedRect(30,166,660,82,20);ctx.fillStyle='rgba(17,44,66,.88)';ctx.fill();
  ctx.fillStyle='#5ee8f2';ctx.font='900 17px Arial';ctx.textAlign='left';ctx.fillText('巨型切片线',52,191);
  ctx.fillStyle='#fff';ctx.font='800 15px Arial';ctx.fillText(giantStateLabel(),174,191);
  ctx.fillStyle='rgba(255,255,255,.72)';ctx.font='700 13px Arial';
  const extra=game.giant.state==='empty'?`订货 $${giantOrderCost()} · 本根产量 ${giantTotalSlices()}份`:
    game.giant.state==='ready'?'到红色启动区停留，拉下启动杆':
    game.giant.state==='processing'?`刀片间隔 ${giantCutRate().toFixed(2)}秒 · 右侧库存 ${game.giant.output}`:
    '右侧取料区可直接装入生肉货塔';
  ctx.fillText(extra,52,217);
  ctx.fillText('订货、启动和升级都需要停留确认，经过道路不会误触',52,238);
}
function drawGiantHelp(){
  ctx.fillStyle='rgba(8,25,40,.72)';ctx.fillRect(0,0,W,H);
  roundedRect(44,120,632,1030,38);ctx.fillStyle='rgba(255,255,255,.98)';ctx.fill();
  text3D('巨型香肠工业线',360,205,45,'#5ee8f2','#174e8d',7);
  ctx.fillStyle='#173148';ctx.textAlign='center';ctx.font='900 21px Arial';
  ctx.fillText(`一整根 = ${giantTotalSlices()}份切片 · 订货 $${giantOrderCost()}`,360,270);
  const steps=[
    ['1','进入右侧新岛，在绿色区域订购整根香肠'],
    ['2','整根原料会从轨道外缓慢进入夹具'],
    ['3','显示“原料就位”后，在红色区域启动切片'],
    ['4','刀片连续切割，香肠会在画面中逐段缩短'],
    ['5','切片沿传送带落到机器右侧库存区'],
    ['6','从右侧领取切片，可直接送入烟熏炉'],
    ['7','升级原料尺寸提高单根产量，升级刀片提高速度']
  ];
  let y=340;
  for(const [index,label] of steps){
    ctx.fillStyle=index==='7'?'#ffd45a':'#3c84c7';ctx.beginPath();ctx.arc(92,y-5,18,0,TAU);ctx.fill();
    ctx.fillStyle='#fff';ctx.font='900 14px Arial';ctx.fillText(index,92,y);
    ctx.fillStyle='#365467';ctx.font='700 16px Arial';ctx.textAlign='left';ctx.fillText(label,126,y);ctx.textAlign='center';
    y+=83;
  }
  roundedRect(105,970,510,78,25);ctx.fillStyle='#2e79d5';ctx.fill();
  ctx.fillStyle='#fff';ctx.font='900 24px Arial';ctx.fillText('进入工业区',360,1018);
  ctx.fillStyle='#7890a1';ctx.font='700 14px Arial';
  ctx.fillText('本轮巨型切片库存独立保存，不会与旧切片台重复显示',360,1090);
}


function pointAlongPolyline(path,t){
  if(!path?.length)return{x:0,y:0};
  if(path.length===1)return{x:path[0][0],y:path[0][1]};
  const lengths=[];let total=0;
  for(let i=1;i<path.length;i++){
    const length=Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]);
    lengths.push(length);total+=length;
  }
  let remaining=clamp(t,0,1)*total;
  for(let i=0;i<lengths.length;i++){
    if(remaining<=lengths[i]){
      const local=lengths[i]?remaining/lengths[i]:0;
      return{x:lerp(path[i][0],path[i+1][0],local),y:lerp(path[i][1],path[i+1][1],local)};
    }
    remaining-=lengths[i];
  }
  const last=path[path.length-1];return{x:last[0],y:last[1]};
}
function logisticsRouteColor(route){
  return route==='cheese'?'#e2b52e':route==='spice'?'#e55d50':route==='oven'?'#4fa8cf':'#55c4dd';
}
function drawConveyorPath(path,color,active,camX,camY,zoom){
  if(!path?.length)return;
  const points=path.map(([x,y])=>worldToScreen(x,y,camX,camY,zoom));
  ctx.save();ctx.lineCap='round';ctx.lineJoin='round';ctx.globalAlpha=active?1:.20;
  ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);
  for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x,points[i].y);
  ctx.strokeStyle='rgba(24,55,72,.82)';ctx.lineWidth=32*zoom;ctx.stroke();
  ctx.strokeStyle=color;ctx.lineWidth=23*zoom;ctx.stroke();
  ctx.strokeStyle='rgba(226,249,255,.72)';ctx.lineWidth=3*zoom;
  ctx.setLineDash([16*zoom,14*zoom]);ctx.lineDashOffset=-game.time*55*zoom;ctx.stroke();
  ctx.setLineDash([]);

  for(let t=.04;t<1;t+=.075){
    const pos=pointAlongPolyline(path,t);
    if(!visibleWorld(pos.x,pos.y,camX,camY,zoom,50))continue;
    const screen=worldToScreen(pos.x,pos.y,camX,camY,zoom);
    ctx.fillStyle='rgba(225,241,246,.92)';
    ctx.beginPath();ctx.ellipse(screen.x,screen.y,7*zoom,4*zoom,0,0,TAU);ctx.fill();
  }
  ctx.restore();
}
function drawConveyorNetwork(camX,camY,zoom){
  if(!game.regions.logistics)return;
  const raw=CFG.logistics.routes.raw,base=CFG.logistics.routes.cookedBase;
  drawConveyorPath(raw,logisticsRouteColor('oven'),game.logistics.enabled,camX,camY,zoom);
  drawConveyorPath(base,'#7fc8de',game.logistics.enabled,camX,camY,zoom);
  for(const route of ['counter','cheese','spice']){
    drawConveyorPath(CFG.logistics.routes[route],logisticsRouteColor(route),
      game.logistics.enabled&&game.logistics.route===route,camX,camY,zoom);
  }

  if(game.logistics.jam){
    const p=worldToScreen(1480,1160,camX,camY,zoom),pulse=.55+.25*Math.sin(game.time*10);
    ctx.save();ctx.globalAlpha=pulse;ctx.strokeStyle='#ff5f57';ctx.lineWidth=8*zoom;
    ctx.beginPath();ctx.arc(p.x,p.y-55*zoom,76*zoom,0,TAU);ctx.stroke();ctx.restore();
  }
}
function drawBeltItems(camX,camY,zoom){
  if(!game.regions.logistics)return;
  for(const item of game.logistics.beltItems){
    const pos=pointAlongPolyline(item.path,smooth(clamp(item.progress,0,1)));
    if(!visibleWorld(pos.x,pos.y,camX,camY,zoom,100)){game.performance.culled++;continue;}
    const p=worldToScreen(pos.x,pos.y,camX,camY,zoom),image=productImage(item.type);
    const bob=Math.sin(game.time*8+item.pulse)*2*zoom,scale=zoom*(item.type==='giantSlice'?.64:.58);
    ctx.save();ctx.translate(p.x,p.y+bob);
    ctx.fillStyle='rgba(20,43,57,.22)';ctx.beginPath();ctx.ellipse(0,10*zoom,24*zoom,8*zoom,0,0,TAU);ctx.fill();
    ctx.drawImage(image,-image.width*scale/2,-image.height*scale*.72,image.width*scale,image.height*scale);
    ctx.restore();game.performance.drawn++;
  }
}
function drawLogisticsPad(zone,label,value,color,camX,camY,zoom,enabled=true){
  if(!game.regions.logistics)return;
  const p=worldToScreen(zone.x,zone.y,camX,camY,zoom);
  ctx.save();ctx.globalAlpha=enabled?.94:.45;
  ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(p.x,p.y,52*zoom,33*zoom,0,0,TAU);ctx.fill();
  ctx.strokeStyle='rgba(255,255,255,.88)';ctx.lineWidth=3*zoom;ctx.stroke();
  text3D(value,p.x,p.y+2*zoom,13*zoom,'#fff','#183148',2);
  ctx.fillStyle='#fff';ctx.font=`800 ${12*zoom}px Arial`;ctx.textAlign='center';ctx.fillText(label,p.x,p.y-43*zoom);
  ctx.restore();
}
function drawLogisticsControls(camX,camY,zoom){
  if(!game.regions.logistics)return;
  drawLogisticsPad(zones.beltToggle,'自动传送',game.logistics.enabled?'运行':'暂停',
    game.logistics.enabled?'#3fa06f':'#c66a4a',camX,camY,zoom,true);
  drawLogisticsPad(zones.beltSpeedUpgrade,`带速 Lv.${game.logistics.speedLevel}`,'$'+beltSpeedUpgradeCost(),
    '#3c84c7',camX,camY,zoom,game.logistics.speedLevel<5);
  drawLogisticsPad(zones.beltCapacityUpgrade,`缓存 Lv.${game.logistics.capacityLevel}`,'$'+beltCapacityUpgradeCost(),
    '#d49a2d',camX,camY,zoom,game.logistics.capacityLevel<5);
  drawLogisticsPad(zones.beltRoute,'熟食分流',logisticsRouteLabel(),
    logisticsRouteColor(game.logistics.route),camX,camY,zoom,true);
}
function drawLogisticsContext(){
  if(!game.regions.logistics)return;
  const p=game.player;
  const nearRouter=Math.hypot(p.x-1480,p.y-1160)<520;
  const nearGiantControls=Math.hypot(p.x-2250,p.y-1170)<520;
  if(!nearRouter&&!nearGiantControls)return;
  const y=game.regions.giant&&p.x>1680&&p.y<1450?258:166;
  roundedRect(30,y,660,82,20);ctx.fillStyle='rgba(17,44,66,.89)';ctx.fill();
  ctx.fillStyle=game.logistics.jam?'#ff725e':'#5ee8f2';ctx.font='900 17px Arial';ctx.textAlign='left';
  ctx.fillText(game.logistics.jam?'传送带堵塞':'自动传送网络',52,y+25);
  ctx.fillStyle='#fff';ctx.font='800 15px Arial';
  ctx.fillText(game.logistics.enabled?`熟食当前送往：${logisticsRouteLabel()}`:'网络已暂停',190,y+25);
  ctx.fillStyle='rgba(255,255,255,.72)';ctx.font='700 13px Arial';
  const detail=game.logistics.jam?game.logistics.jamReason:
    `带上 ${game.logistics.beltItems.length}/${CFG.logistics.maxBeltItems} · 已运输 ${game.logistics.transferred}份 · 间隔 ${logisticsInterval().toFixed(2)}秒`;
  ctx.fillText(detail,52,y+52);
  ctx.fillText('蓝线：巨型切片→烟熏炉；彩色线：熟食→选定工坊',52,y+73);
}
function drawLogisticsHelp(){
  ctx.fillStyle='rgba(8,25,40,.73)';ctx.fillRect(0,0,W,H);
  roundedRect(44,105,632,1060,38);ctx.fillStyle='rgba(255,255,255,.98)';ctx.fill();
  text3D('传送带与库存肉山',360,184,42,'#5ee8f2','#174e8d',7);
  ctx.fillStyle='#173148';ctx.textAlign='center';ctx.font='900 19px Arial';
  ctx.fillText('商品真正沿路线移动，到达后才计入目标库存',360,246);

  const steps=[
    ['1','巨型切片自动沿蓝色高架带送入烟熏炉'],
    ['2','烟熏完成后，熟食先进入中央三向分流器'],
    ['3','在分流器下方停留，切换普通、芝士或辣味去向'],
    ['4','目的地满仓时红灯亮起并停线，不会吞掉商品'],
    ['5','右侧绿色控制区可暂停网络，保留手动搬运'],
    ['6','升级带速缩短运输间隔，升级缓存提高各仓容量'],
    ['7','库存达到60份后显示爆仓肉山；搬运30份形成高货塔']
  ];
  let yy=318;
  for(const [index,label] of steps){
    const color=index==='7'?'#ffd45a':'#3c84c7';
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(91,yy-5,18,0,TAU);ctx.fill();
    ctx.fillStyle='#fff';ctx.font='900 14px Arial';ctx.fillText(index,91,yy);
    ctx.fillStyle='#365467';ctx.font='700 16px Arial';ctx.textAlign='left';ctx.fillText(label,126,yy);ctx.textAlign='center';
    yy+=82;
  }
  roundedRect(105,978,510,78,25);ctx.fillStyle='#2e79d5';ctx.fill();
  ctx.fillStyle='#fff';ctx.font='900 24px Arial';ctx.fillText('开始自动运输',360,1027);
  ctx.fillStyle='#7890a1';ctx.font='700 14px Arial';
  ctx.fillText('按 L 可随时重新打开说明；所有控制点均需停留确认',360,1100);
}


function drawHamPad(zone,label,value,color,camX,camY,zoom,enabled=true){
  if(!game.regions.ham)return;
  const p=worldToScreen(zone.x,zone.y,camX,camY,zoom);
  ctx.save();ctx.globalAlpha=enabled?.94:.43;
  ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(p.x,p.y,53*zoom,34*zoom,0,0,TAU);ctx.fill();
  ctx.strokeStyle='rgba(255,255,255,.9)';ctx.lineWidth=3*zoom;ctx.stroke();
  text3D(value,p.x,p.y+2*zoom,13*zoom,'#fff','#183148',2);
  ctx.fillStyle='#fff';ctx.font=`800 ${12*zoom}px Arial`;ctx.textAlign='center';
  ctx.fillText(label,p.x,p.y-44*zoom);ctx.restore();
}
function drawHamLockedGate(camX,camY,zoom){
  if(game.regions.ham)return;
  const p=worldToScreen(2175,1435,camX,camY,zoom);
  ctx.save();
  roundedRect(p.x-83*zoom,p.y-98*zoom,166*zoom,196*zoom,22*zoom);
  ctx.fillStyle='rgba(104,72,58,.96)';ctx.fill();
  ctx.strokeStyle='rgba(255,226,188,.9)';ctx.lineWidth=4*zoom;ctx.stroke();
  for(let x=-55;x<=55;x+=37){
    ctx.fillStyle=x===0?'#ffd45a':'#c9845b';
    ctx.beginPath();ctx.arc(p.x+x*zoom,p.y,10*zoom,0,TAU);ctx.fill();
  }
  text3D('累计 $2200',p.x,p.y-124*zoom,15*zoom,'#fff','#6d392e',3);
  ctx.fillStyle='#fff';ctx.font=`800 ${12*zoom}px Arial`;ctx.textAlign='center';
  ctx.fillText('巨型火腿车间',p.x,p.y+66*zoom);
  ctx.restore();
}
function drawHamControls(camX,camY,zoom){
  if(!game.regions.ham)return;
  drawHamPad(zones.hamOrderBlank,'订购火腿胚','$'+CFG.ham.blankCost,'#3d9d75',
    camX,camY,zoom,game.ham.state==='empty');
  drawHamPad(zones.hamSpeedUpgrade,`包裹速度 Lv.${game.ham.speedLevel}`,'$'+hamSpeedUpgradeCost(),
    '#3f82c4',camX,camY,zoom,game.ham.speedLevel<CFG.ham.maxUpgradeLevel);
  drawHamPad(zones.hamQualityUpgrade,`品质工艺 Lv.${game.ham.qualityLevel}`,'$'+hamQualityUpgradeCost(),
    '#8a63bd',camX,camY,zoom,game.ham.qualityLevel<CFG.ham.maxUpgradeLevel);
  drawHamPad(zones.hamExport,'普通出口',game.ham.outputType?'$'+hamProductPrice(game.ham.outputType):'$60—90',
    '#4e91bd',camX,camY,zoom,true);
  drawHamPad(zones.hamTruck,'限时货车',game.ham.order.active?
    `${game.ham.order.delivered}/${CFG.ham.order.required}`:'等待',
    '#c95768',camX,camY,zoom,game.ham.order.active);
}
function drawHamContext(){
  if(!game.regions.ham||game.player.x<1740||game.player.y<1500)return;
  roundedRect(30,166,660,104,22);ctx.fillStyle='rgba(17,44,66,.90)';ctx.fill();
  const color=game.ham.outputType==='wrappedHamPerfect'?'#c895ff':
    game.ham.outputType==='wrappedHamPremium'?'#ffd45a':'#ff8a75';
  ctx.fillStyle=color;ctx.font='900 17px Arial';ctx.textAlign='left';
  ctx.fillText('巨型火腿包裹线',52,192);
  ctx.fillStyle='#fff';ctx.font='800 15px Arial';ctx.fillText(hamStateLabel(),215,192);
  ctx.fillStyle='rgba(255,255,255,.75)';ctx.font='700 13px Arial';
  ctx.fillText(`补给：肉条 ${game.ham.baconSupply} · 香料 ${game.ham.spiceSupply} · ${hamOrderActiveLabel()}`,52,221);
  const next=game.ham.state==='empty'?'在下方绿色区域订购火腿胚':
    game.ham.state==='loading'?'分别搬运肉条和香料到机器左前方':
    game.ham.state==='ready'?'从机器右侧取成品，再选普通出口或限时货车':
    '外观会直接显示包裹覆盖、香料和烘烤阶段';
  ctx.fillText(next,52,247);
  ctx.fillText('配方固定为 8份肉条 + 2份香料；所有购买点均需停留确认',52,267);
}
function drawHamTruck(camX,camY,zoom){
  if(!game.regions.ham||!game.ham.order.active)return;
  const p=worldToScreen(2380,2970,camX,camY,zoom);
  const frame=safeFrame(assets.snowHamTruckSheetV17,Math.floor(game.time*5),520),scale=zoom*.92;
  ctx.drawImage(assets.snowHamTruckSheetV17,
    frame*520,0,520,300,
    p.x-260*scale,p.y-245*scale,520*scale,300*scale);
  roundedRect(p.x-105*zoom,p.y-260*zoom,210*zoom,54*zoom,17*zoom);
  ctx.fillStyle='rgba(17,44,66,.88)';ctx.fill();
  ctx.fillStyle='#ff7180';ctx.font=`900 ${14*zoom}px Arial`;ctx.textAlign='center';
  ctx.fillText(`限时货车 ${game.ham.order.delivered}/${CFG.ham.order.required}`,p.x,p.y-238*zoom);
  ctx.fillStyle='#fff';ctx.font=`800 ${13*zoom}px Arial`;
  ctx.fillText(`剩余 ${Math.ceil(game.ham.order.remaining)} 秒`,p.x,p.y-218*zoom);
}
function drawHamHelp(){
  ctx.fillStyle='rgba(8,25,40,.74)';ctx.fillRect(0,0,W,H);
  roundedRect(44,92,632,1088,38);ctx.fillStyle='rgba(255,255,255,.985)';ctx.fill();
  text3D('巨型火腿包裹线',360,172,43,'#ff8a75','#71362f',7);
  ctx.fillStyle='#173148';ctx.textAlign='center';ctx.font='900 20px Arial';
  ctx.fillText('8份长肉条 + 2份火腿香料 = 1只包裹火腿',360,235);

  const steps=[
    ['1','在车间下方绿色区域订购巨型火腿胚，基础费用$180'],
    ['2','左上领取长肉条，右上领取火腿香料'],
    ['3','肉条和香料分批送到机器左前方，机器会保存已投入材料'],
    ['4','配方齐全后自动启动，8条肉会逐层覆盖火腿表面'],
    ['5','包裹完成后自动喷香料，并进入烘烤定型'],
    ['6','从机器右侧领取成品：普通$60、优质$75、完美$90'],
    ['7','货车每隔一段时间出现，90秒内交付3只，额外奖励$300']
  ];
  let yy=305;
  for(const [index,label] of steps){
    const color=index==='7'?'#c95768':index==='6'?'#8a63bd':'#c9574f';
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(91,yy-5,18,0,TAU);ctx.fill();
    ctx.fillStyle='#fff';ctx.font='900 14px Arial';ctx.fillText(index,91,yy);
    ctx.fillStyle='#365467';ctx.font='700 15px Arial';ctx.textAlign='left';
    const lines=label.length>28?[label.slice(0,28),label.slice(28)]:[label];
    lines.forEach((line,lineIndex)=>ctx.fillText(line,126,yy+lineIndex*22));
    ctx.textAlign='center';yy+=lines.length*22+43;
  }

  roundedRect(88,890,544,90,22);ctx.fillStyle='rgba(231,240,244,.95)';ctx.fill();
  ctx.fillStyle='#315064';ctx.font='800 14px Arial';
  ctx.fillText('品质规则：速度Lv.2或品质Lv.1可做优质；两项Lv.3且货车在场可做完美',360,923);
  ctx.fillText('机器进度直接体现在火腿覆盖层数、香料颗粒和烘烤光效中',360,951);

  roundedRect(105,1010,510,78,25);ctx.fillStyle='#c9574f';ctx.fill();
  ctx.fillStyle='#fff';ctx.font='900 24px Arial';ctx.fillText('开始包裹火腿',360,1059);
  ctx.fillStyle='#7890a1';ctx.font='700 14px Arial';
  ctx.fillText('按 H 可随时重新查看；离开确认光圈会立即取消操作',360,1126);
}


function machineVisualLevel(type){
  if(type==='slicer')return game.upgrades.slice.level;
  if(type==='oven')return game.upgrades.oven.level;
  if(type==='counter')return Math.floor((game.upgrades.capacity.level+game.upgrades.speed.level)/2);
  if(type==='giantSlicer')return Math.max(game.giant.sizeLevel,game.giant.bladeLevel);
  if(type==='beltRouter')return Math.max(game.logistics.speedLevel,game.logistics.capacityLevel);
  if(type==='hamWrapper')return Math.max(game.ham.speedLevel,game.ham.qualityLevel);
  if(type==='cheeseMixer'||type==='spiceMixer')return game.staff.chef.hired?2:0;
  if(type==='cheeseCounter'||type==='exportDock')return game.staff.cashier.hired?2:0;
  return 0;
}
function machineVisualScale(type){
  return 1+Math.min(5,machineVisualLevel(type))*.018;
}
function drawMachineLevelTrim(type,screen,zoom){
  const level=machineVisualLevel(type);if(level<=0)return;
  const color=level>=5?'#c895ff':level>=3?'#ffd45a':'#5ee8f2';
  ctx.save();ctx.globalAlpha=.18+.05*Math.sin(game.time*3);
  ctx.strokeStyle=color;ctx.lineWidth=(2+level*.45)*zoom;
  ctx.beginPath();ctx.ellipse(screen.x,screen.y-35*zoom,(72+level*9)*zoom,(28+level*3)*zoom,0,0,TAU);ctx.stroke();
  ctx.restore();
}
function drawUpgradeTransformFx(camX,camY,zoom){
  for(const fx of game.showcase.upgradeFx){
    if(!visibleWorld(fx.x,fx.y,camX,camY,zoom,280))continue;
    const t=clamp(fx.age/fx.duration,0,1);
    const frame=safeFrame(assets.upgradeTransformSheetV18,Math.min(11,Math.floor(t*12)),460);
    const p=worldToScreen(fx.x,fx.y,camX,camY,zoom);
    const pulse=1+Math.sin(Math.PI*t)*.20,scale=zoom*pulse*.82;
    ctx.save();ctx.globalAlpha=clamp(Math.min(t/.12,(1-t)/.18),0,1);
    ctx.drawImage(assets.upgradeTransformSheetV18,
      frame*460,0,460,360,
      p.x-230*scale,p.y-245*scale,460*scale,360*scale);
    roundedRect(p.x-112*zoom,p.y-154*zoom,224*zoom,38*zoom,13*zoom);
    ctx.fillStyle='rgba(17,44,66,.87)';ctx.fill();
    ctx.fillStyle=fx.color;ctx.font=`900 ${15*zoom}px Arial`;ctx.textAlign='center';
    ctx.fillText(`${fx.label}  Lv.${fx.level}`,p.x,p.y-130*zoom);
    ctx.restore();
  }
}
function drawShowcaseOverlay(){
  const item=game.showcase.active;if(!item)return;
  const t=clamp(item.age/item.duration,0,1);
  const fade=clamp(Math.min(t/.14,(1-t)/.18),0,1);
  const bar=(CFG.showcase.letterboxHeight||62)*fade;
  ctx.save();
  ctx.fillStyle=`rgba(6,18,29,${.90*fade})`;
  ctx.fillRect(0,0,W,bar);ctx.fillRect(0,H-bar,W,bar);
  const cardY=165+(1-fade)*22;
  roundedRect(70,cardY,580,112,26);
  ctx.fillStyle=`rgba(17,44,66,${.88*fade})`;ctx.fill();
  ctx.strokeStyle=item.color;ctx.lineWidth=3;ctx.stroke();
  text3D(item.title,360,cardY+43,31,item.color,'#173148',5);
  ctx.fillStyle='#fff';ctx.font='800 16px Arial';ctx.textAlign='center';
  ctx.fillText(item.subtitle,360,cardY+78);
  roundedRect(130,cardY+92,460,6,3);
  ctx.fillStyle='rgba(255,255,255,.18)';ctx.fill();
  roundedRect(130,cardY+92,460*t,6,3);ctx.fillStyle=item.color;ctx.fill();
  ctx.restore();
}
function drawRushComboUI(){
  const rush=game.showcase.rush;
  if(rush.active){
    roundedRect(18,225,210,54,16);ctx.fillStyle='rgba(31,132,84,.91)';ctx.fill();
    ctx.fillStyle='#fff';ctx.font='900 16px Arial';ctx.textAlign='center';
    ctx.fillText(`顾客高峰 ${Math.ceil(rush.remaining)}s`,123,248);
    ctx.font='700 13px Arial';ctx.fillText('VIP可能带来高额小费',123,269);
  }
  if(game.showcase.combo>1&&game.showcase.comboTimer>0){
    const pulse=1+Math.sin(game.time*7)*.05;
    ctx.save();ctx.translate(610,210);ctx.scale(pulse,pulse);
    roundedRect(-83,-30,166,60,18);ctx.fillStyle='rgba(255,196,67,.94)';ctx.fill();
    ctx.fillStyle='#5f3c00';ctx.font='900 22px Arial';ctx.textAlign='center';
    ctx.fillText(`${game.showcase.combo} 连续满意`,0,-3);
    ctx.font='800 12px Arial';
    const bonus=Math.min(CFG.showcase.rush.maxComboBonus,(game.showcase.combo-1)*CFG.showcase.rush.comboBonusPerStep);
    ctx.fillText(`本单加成 +$${bonus}`,0,18);
    ctx.restore();
  }
}

function drawDebugOverlay(camX,camY,zoom){
  if(!game.debug)return;
  ctx.save();
  ctx.lineWidth=3;
  ctx.strokeStyle='rgba(255,55,80,.95)';
  for(const rect of activeColliders()){
    const p=worldToScreen(rect.x,rect.y,camX,camY,zoom);
    ctx.strokeRect(p.x,p.y,rect.w*zoom,rect.h*zoom);
  }
  ctx.strokeStyle='rgba(40,230,255,.95)';
  for(const area of Object.values(stationAreas)){
    if(area.shape==='circle'){
      const p=worldToScreen(area.x,area.y,camX,camY,zoom);
      ctx.beginPath();ctx.arc(p.x,p.y,area.r*zoom,0,TAU);ctx.stroke();
    }else if(area.shape==='rect'){
      const p=worldToScreen(area.x,area.y,camX,camY,zoom);
      ctx.strokeRect(p.x,p.y,area.w*zoom,area.h*zoom);
    }else{
      const a=worldToScreen(area.ax,area.ay,camX,camY,zoom);
      const b=worldToScreen(area.bx,area.by,camX,camY,zoom);
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    }
    const stand=worldToScreen(area.standX,area.standY,camX,camY,zoom);
    ctx.fillStyle='rgba(40,230,255,.95)';ctx.beginPath();ctx.arc(stand.x,stand.y,7,0,TAU);ctx.fill();
  }
  ctx.strokeStyle='rgba(255,210,60,.95)';
  ctx.beginPath();
  customerPath.forEach((node,index)=>{
    const p=worldToScreen(node.x,node.y,camX,camY,zoom);
    if(index===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y);
  });ctx.stroke();
  for(const slot of queueSlots){
    const p=worldToScreen(slot.x,slot.y,camX,camY,zoom);
    ctx.beginPath();ctx.arc(p.x,p.y,12,0,TAU);ctx.stroke();
  }
  ctx.restore();

  roundedRect(16,170,255,116,16);ctx.fillStyle='rgba(10,30,48,.82)';ctx.fill();
  ctx.fillStyle='#fff';ctx.textAlign='left';ctx.font='700 15px monospace';
  const ps=particlePool.stats(),fs=flightPool.stats();
  ctx.fillText(`DEBUG  B关闭`,28,194);
  ctx.fillText(`玩家 ${game.player.x|0}, ${game.player.y|0}`,28,218);
  ctx.fillText(`粒子 ${game.particles.length}/${ps.created}`,28,242);
  ctx.fillText(`飞行物 ${game.flyItems.length}/${fs.created}`,28,266);
}

function currentObjective(){
  const task=currentTask();
  if(task){
    const progress=taskStat(task),area=stationAreas[task.focus]||null;
    const zone=zones[task.focus]||null;
    return{
      label:`${currentChapter().label} · ${task.label} ${Math.min(progress,task.target)}/${task.target}`,
      standX:area?.standX??zone?.x??game.player.x,
      standY:area?.standY??zone?.y??game.player.y
    };
  }
  const nearest=nearestAvailableStation();
  return nearest?nearest.area:null;
}
function drawObjectiveArrow(camX,camY,zoom){
  const area=currentObjective();if(!area)return;
  const screen=worldToScreen(area.standX,area.standY,camX,camY,zoom),margin=92;
  if(screen.x>margin&&screen.x<W-margin&&screen.y>140&&screen.y<H-margin)return;
  const cx=W/2,cy=H/2+20,dx=screen.x-cx,dy=screen.y-cy,angle=Math.atan2(dy,dx);
  const scale=Math.min((W/2-margin)/Math.max(1,Math.abs(dx)),(H/2-margin-55)/Math.max(1,Math.abs(dy)));
  const ax=cx+dx*scale,ay=cy+dy*scale;
  ctx.save();ctx.translate(ax,ay);ctx.rotate(angle);ctx.fillStyle='rgba(255,210,68,.95)';
  ctx.beginPath();ctx.moveTo(28,0);ctx.lineTo(-16,-16);ctx.lineTo(-9,0);ctx.lineTo(-16,16);ctx.closePath();ctx.fill();ctx.restore();
}

function screenBounds(camX,camY,zoom,margin=0){
  const halfW=W/(2*zoom)+margin,halfH=H/(2*zoom)+margin;
  return{left:camX-halfW,right:camX+halfW,top:camY-halfH,bottom:camY+halfH};
}
function visibleWorld(x,y,camX,camY,zoom,margin=160){
  const b=screenBounds(camX,camY,zoom,margin);
  return x>=b.left&&x<=b.right&&y>=b.top&&y<=b.bottom;
}
function drawWorldBackground(camX,camY,zoom){
  const sourceW=Math.min(WORLD_W,W/zoom),sourceH=Math.min(WORLD_H,H/zoom);
  const sourceX=clamp(camX-sourceW/2,0,WORLD_W-sourceW);
  const sourceY=clamp(camY-sourceH/2,0,WORLD_H-sourceH);
  ctx.drawImage(assets.world,sourceX,sourceY,sourceW,sourceH,0,0,W,H);
}
function drawablePosition(item,alpha){
  if(item.kind==='machine'||item.kind==='customer'||item.kind==='staff')return item.value;
  if(item.kind==='raw')return zones.raw;
  if(item.kind==='cooked')return zones.ovenOut;
  if(item.kind==='cheeseSupply')return zones.cheeseSupply;
  if(item.kind==='cheeseOut')return zones.cheeseOut;
  if(item.kind==='chiliSupply')return zones.chiliSupply;
  if(item.kind==='spicyOut')return zones.spicyOut;
  if(item.kind==='giantOutput')return zones.giantOutput;
  if(item.kind==='hamBaconSupply')return zones.hamBaconSupply;
  if(item.kind==='hamSpiceSupply')return zones.hamSpiceSupply;
  if(item.kind==='hamOutput')return zones.hamOutput;
  if(item.kind==='hamTruck')return zones.hamTruck;
  if(item.kind==='cash')return zones.cash;
  if(item.kind==='gate')return{x:1390,y:2050};
  return game.player;
}
function updatePerformance(frameDt){
  const perf=game.performance;
  perf.frames++;perf.sampleTime+=frameDt;perf.lastFrameMs=frameDt*1000;
  if(perf.lastFrameMs>=CFG.release.governor.longFrameMs)perf.longFrames++;
  if(perf.sampleTime>=GCFG.performance.fpsSampleSeconds){
    perf.fps=Math.round(perf.frames/perf.sampleTime);
    perf.sampleLongFrames=perf.longFrames;
    perf.frames=0;perf.sampleTime=0;perf.longFrames=0;
  }
  updateAutoQuality(frameDt);
}

function render(alpha){
  resetCanvasState();
  const playerX=lerp(game.player.prevX,game.player.x,alpha),playerY=lerp(game.player.prevY,game.player.y,alpha);
  const camX=lerp(game.camera.prevX,game.camera.x,alpha),camY=lerp(game.camera.prevY,game.camera.y,alpha),zoom=game.camera.zoom;
  const mobileFull=!!window.__FULL_MOBILE_BUILD__;const shakeX=mobileFull?0:(Math.random()*2-1)*game.shake,shakeY=mobileFull?0:(Math.random()*2-1)*game.shake*.65;
  const margin=GCFG.performance.cullMargin||180;
  game.performance.culled=0;game.performance.drawn=0;

  ctx.save();ctx.translate(shakeX,shakeY);
  ctx.fillStyle='#c8efff';ctx.fillRect(-20,-20,W+40,H+40);
  drawWorldBackground(camX,camY,zoom);
  V25Visual.drawWorldDecor(ctx,game,camX,camY,zoom);
  drawConveyorNetwork(camX,camY,zoom);
  drawBeltItems(camX,camY,zoom);

  const nearest=nearestAvailableStation();
  for(const area of Object.values(stationAreas)){
    if(!visibleWorld(area.standX,area.standY,camX,camY,zoom,120)&&nearest?.area.id!==area.id){game.performance.culled++;continue;}
    drawStationHint(area,camX,camY,zoom,nearest?.area.id===area.id&&nearest.distance<area.assist);game.performance.drawn++;
  }
  const conditionalDraw=(zone,fn)=>{
    if(visibleWorld(zone.x,zone.y,camX,camY,zoom,120)){fn();game.performance.drawn++;}else game.performance.culled++;
  };
  conditionalDraw(zones.speed,()=>drawPad('speed',zones.speed,camX,camY,zoom));
  conditionalDraw(zones.capacity,()=>drawPad('capacity',zones.capacity,camX,camY,zoom));
  conditionalDraw(zones.slice,()=>drawPad('slice',zones.slice,camX,camY,zoom));
  conditionalDraw(zones.oven,()=>drawPad('oven',zones.oven,camX,camY,zoom));
  conditionalDraw(zones.hirePorter,()=>drawHirePad('porter',zones.hirePorter,camX,camY,zoom));
  conditionalDraw(zones.hireChef,()=>drawHirePad('chef',zones.hireChef,camX,camY,zoom));
  conditionalDraw(zones.hireCashier,()=>drawHirePad('cashier',zones.hireCashier,camX,camY,zoom));
  if(visibleWorld(1692,752,camX,camY,zoom,180))drawGiantLockedGate(camX,camY,zoom);
  if(visibleWorld(2175,1435,camX,camY,zoom,210))drawHamLockedGate(camX,camY,zoom);
  if(game.regions.giant&&visibleWorld(2130,1160,camX,camY,zoom,360))drawGiantControls(camX,camY,zoom);
  if(game.regions.logistics&&(visibleWorld(2240,1210,camX,camY,zoom,420)||visibleWorld(1480,1320,camX,camY,zoom,260)))drawLogisticsControls(camX,camY,zoom);
  if(game.regions.ham&&visibleWorld(2165,2850,camX,camY,zoom,620))drawHamControls(camX,camY,zoom);
  drawProgressionLocks(camX,camY,zoom);
  if(visibleWorld(520,2635,camX,camY,zoom,220))drawRecipeSign('cheeseSausage',520,2635,camX,camY,zoom);
  if(visibleWorld(1330,2635,camX,camY,zoom,220))drawRecipeSign('spicyBox',1330,2635,camX,camY,zoom);

  const drawables=[];
  for(const machine of machines)drawables.push({sortY:machine.sortY,kind:'machine',value:machine});
  for(const customer of game.customers)drawables.push({sortY:lerp(customer.prevY,customer.y,alpha),kind:'customer',value:customer});
  for(const staff of game.staffActors)drawables.push({sortY:lerp(staff.prevY,staff.y,alpha),kind:'staff',value:staff});
  drawables.push({sortY:zones.raw.y,kind:'raw'},{sortY:zones.ovenOut.y,kind:'cooked'});
  if(game.regions.cheese)drawables.push({sortY:zones.cheeseSupply.y,kind:'cheeseSupply'},{sortY:zones.cheeseOut.y,kind:'cheeseOut'});
  if(game.regions.spice)drawables.push({sortY:zones.chiliSupply.y,kind:'chiliSupply'},{sortY:zones.spicyOut.y,kind:'spicyOut'});
  if(game.regions.giant&&game.giant.output>0)drawables.push({sortY:zones.giantOutput.y,kind:'giantOutput'});
  if(game.regions.ham){
    drawables.push(
      {sortY:zones.hamBaconSupply.y,kind:'hamBaconSupply'},
      {sortY:zones.hamSpiceSupply.y,kind:'hamSpiceSupply'}
    );
    if(game.ham.state==='ready'&&game.ham.outputType)drawables.push({sortY:zones.hamOutput.y,kind:'hamOutput'});
    if(game.ham.order.active)drawables.push({sortY:zones.hamTruck.y,kind:'hamTruck'});
  }
  if(game.cashPile)drawables.push({sortY:zones.cash.y,kind:'cash'});
  drawables.push({sortY:2175,kind:'gate'},{sortY:playerY,kind:'player'});
  drawables.sort((a,b)=>a.sortY-b.sortY);

  for(const item of drawables){
    const pos=drawablePosition(item,alpha);
    const always=item.kind==='player';
    if(!always&&!visibleWorld(pos.x,pos.y,camX,camY,zoom,margin)){game.performance.culled++;continue;}
    game.performance.drawn++;
    if(item.kind==='machine')drawMachine(item.value,camX,camY,zoom);
    else if(item.kind==='customer')drawCustomer(item.value,alpha,camX,camY,zoom);
    else if(item.kind==='staff')drawStaff(item.value,alpha,camX,camY,zoom);
    else if(item.kind==='cheeseSupply')drawFoodStack(zones.cheeseSupply.x,zones.cheeseSupply.y,game.premium.cheeseSupply,'cheese',camX,camY,zoom,4.8,.72);
    else if(item.kind==='cheeseOut')drawFoodStack(zones.cheeseOut.x,zones.cheeseOut.y,game.premium.cheese.output,'cheeseSausage',camX,camY,zoom,5,.72);
    else if(item.kind==='chiliSupply')drawFoodStack(zones.chiliSupply.x,zones.chiliSupply.y,game.premium.chiliSupply,'chili',camX,camY,zoom,4.8,.72);
    else if(item.kind==='spicyOut')drawFoodStack(zones.spicyOut.x,zones.spicyOut.y,game.premium.spicy.output,'spicyBox',camX,camY,zoom,5,.68);
    else if(item.kind==='giantOutput')drawFoodStack(zones.giantOutput.x,zones.giantOutput.y,game.giant.output,'giantSlice',camX,camY,zoom,5.2,.76);
    else if(item.kind==='hamBaconSupply')drawFoodStack(zones.hamBaconSupply.x,zones.hamBaconSupply.y,game.ham.baconSupply,'baconStrip',camX,camY,zoom,4.6,.70);
    else if(item.kind==='hamSpiceSupply')drawFoodStack(zones.hamSpiceSupply.x,zones.hamSpiceSupply.y,game.ham.spiceSupply,'hamSpice',camX,camY,zoom,4.6,.70);
    else if(item.kind==='hamOutput')drawFoodStack(zones.hamOutput.x,zones.hamOutput.y,1,game.ham.outputType,camX,camY,zoom,5,.78);
    else if(item.kind==='hamTruck')drawHamTruck(camX,camY,zoom);
    else if(item.kind==='raw')drawFoodStack(zones.raw.x,zones.raw.y,game.raw,'raw',camX,camY,zoom,5.6,.78);
    else if(item.kind==='cooked')drawFoodStack(zones.ovenOut.x,zones.ovenOut.y,game.cooked,'cooked',camX,camY,zoom,5.6,.78);
    else if(item.kind==='cash')drawCashPile(camX,camY,zoom);
    else if(item.kind==='gate')drawGate(camX,camY,zoom);
    else drawPlayer(playerX,playerY,camX,camY,zoom);
  }

  drawUpgradeTransformFx(camX,camY,zoom);

  for(const item of game.flyItems){
    const target=flightTarget(item);
    if(visibleWorld(target.x,target.y,camX,camY,zoom,260)||visibleWorld(item.x0,item.y0,camX,camY,zoom,260))drawFlight(item,camX,camY,zoom);
    else game.performance.culled++;
  }
  for(const p of game.particles){
    if(!visibleWorld(p.x,p.y,camX,camY,zoom,80)){game.performance.culled++;continue;}
    const screen=worldToScreen(p.x,p.y,camX,camY,zoom);
    ctx.globalAlpha=clamp(p.life/p.maxLife,0,1);ctx.fillStyle=p.color;
    ctx.beginPath();ctx.arc(screen.x,screen.y,p.size*zoom,0,TAU);ctx.fill();
  }
  ctx.globalAlpha=1;
  for(const p of game.popups){
    if(!visibleWorld(p.x,p.y,camX,camY,zoom,120))continue;
    const screen=worldToScreen(p.x,p.y,camX,camY,zoom);
    ctx.globalAlpha=clamp(p.life/p.maxLife,0,1);text3D(p.text,screen.x,screen.y,23*zoom,p.color,'#203246',4);
  }
  ctx.globalAlpha=1;
  V25Visual.drawWorldFront(ctx,game,camX,camY,zoom);
  drawDebugOverlay(camX,camY,zoom);drawObjectiveArrow(camX,camY,zoom);ctx.restore();

  drawUI();drawPremiumContext();drawGiantContext();drawLogisticsContext();drawHamContext();drawJoystick();
  drawRushComboUI();drawShowcaseOverlay();
  if(game.settings.showFps||game.qa)drawPerformanceBadge();
  if(game.flash>0){ctx.fillStyle=`rgba(255,255,255,${game.flash})`;ctx.fillRect(0,0,W,H);}
  if(game.guide.active)drawRecipeGuide();
  if(game.giant.helpOpen)drawGiantHelp();
  if(game.logistics.helpOpen)drawLogisticsHelp();
  if(game.ham.helpOpen)drawHamHelp();
  if(game.commercial.modal)drawCommercialModal();
  if(game.retention.modal)drawRetentionModal();
  if(game.runtimeError)drawRuntimeError();
  if(game.mode==='start')drawStart();else if(game.mode==='pause')drawPause();else if(game.mode==='end')drawEnd();
  drawRetentionBanner();drawReleaseToast();V25Visual.drawUIChrome(ctx,game);V25Visual.endFrame(game);
  game.release.lastFrameOk=performance.now();window.__v263FrameAt=game.release.lastFrameOk;
}

function drawRankBadge(rank,x,y,size){
  const image=assets.rankBadgesV20,frame=rank.index||0;
  if(sheetWidth(image)>=150*(frame+1))ctx.drawImage(image,frame*150,0,150,150,x-size/2,y-size/2,size,size);
  else ctx.drawImage(image,x-size/2,y-size/2,size,size);
}
function drawRetentionHud(){
  const rank=currentFactoryRank(),completed=dailyCompletedCount(),claimed=dailyClaimedCount();
  roundedRect(18,108,146,64,18);
  ctx.fillStyle='rgba(17,44,66,.86)';ctx.fill();
  ctx.strokeStyle=rank.color;ctx.lineWidth=2;ctx.stroke();
  drawRankBadge(rank,45,140,45);
  ctx.textAlign='left';ctx.fillStyle='#fff';ctx.font='900 14px Arial';
  ctx.fillText(`每日 ${claimed}/${game.retention.contracts.length}`,72,132);
  ctx.fillStyle=completed>claimed?'#ffd45a':'#b9d4df';ctx.font='800 12px Arial';
  ctx.fillText(completed>claimed?'有奖励可领取':rank.label,72,154);
}
function drawRetentionBanner(){
  const banner=game.retention.banner;if(!banner||game.mode!=='play'||game.retention.modal)return;
  const alpha=clamp(Math.min(1,banner.time/.35),0,1);
  ctx.save();ctx.globalAlpha=alpha;
  roundedRect(78,236,564,105,28);
  ctx.fillStyle='rgba(17,44,66,.94)';ctx.fill();
  ctx.strokeStyle=banner.color;ctx.lineWidth=4;ctx.stroke();
  text3D(banner.title,360,273,27,banner.color,'#173148',4);
  ctx.fillStyle='#fff';ctx.font='800 15px Arial';ctx.textAlign='center';
  ctx.fillText(banner.subtitle,360,311);
  ctx.restore();
}
function drawRetentionModal(){
  ensureDailyContracts();
  const rank=currentFactoryRank(),contracts=game.retention.contracts;
  ctx.fillStyle='rgba(7,20,32,.76)';ctx.fillRect(0,0,W,H);
  roundedRect(38,64,644,1150,40);ctx.fillStyle='rgba(255,255,255,.985)';ctx.fill();
  text3D('每日订单与工厂评级',360,126,38,'#5bd9ec','#174e8d',7);

  roundedRect(72,177,576,150,26);ctx.fillStyle='rgba(232,242,247,.98)';ctx.fill();
  drawRankBadge(rank,135,250,105);
  ctx.textAlign='left';ctx.fillStyle='#315064';ctx.font='900 24px Arial';
  ctx.fillText(rank.label,205,218);
  ctx.fillStyle='#5f7889';ctx.font='700 14px Arial';
  ctx.fillText(`工厂分 ${rank.score} · 雪花勋章 ${game.retention.medals}`,205,248);
  ctx.fillText(`二周目 Lv.${game.retention.newGamePlus} · 永久收入 +${Math.round((legacyIncomeMultiplier()-1)*100)}%`,205,274);
  if(rank.next){
    const span=Math.max(1,rank.next.threshold-rank.threshold);
    const progress=clamp((rank.score-rank.threshold)/span,0,1);
    roundedRect(205,292,390,12,6);ctx.fillStyle='rgba(29,57,76,.15)';ctx.fill();
    roundedRect(205,292,390*progress,12,6);ctx.fillStyle=rank.color;ctx.fill();
    ctx.fillStyle='#687f8d';ctx.font='700 12px Arial';
    ctx.fillText(`距离 ${rank.next.label} 还需 ${Math.max(0,rank.next.threshold-rank.score)}`,205,322);
  }else{
    ctx.fillStyle='#9b61b1';ctx.font='900 14px Arial';ctx.fillText('已达到最高评级',205,307);
  }

  let y=355;
  game.retention.contractButtons=[];
  for(let index=0;index<contracts.length;index++){
    const contract=contracts[index],progress=dailyContractProgress(contract);
    const complete=progress>=contract.target;
    roundedRect(72,y,576,155,24);
    ctx.fillStyle=contract.claimed?'rgba(229,237,240,.94)':'rgba(248,252,253,.99)';ctx.fill();
    ctx.strokeStyle=contract.claimed?'#9badb5':complete?'#43b87b':'#6b8fa4';ctx.lineWidth=3;ctx.stroke();
    ctx.fillStyle=contract.claimed?'#7c8d95':'#244e66';ctx.font='900 20px Arial';ctx.textAlign='left';
    ctx.fillText(contract.label,98,y+38);
    ctx.fillStyle='#6d8492';ctx.font='700 14px Arial';
    ctx.fillText(`${progress}/${contract.target} · 奖励 $${contract.reward}`,98,y+67);
    roundedRect(98,y+91,350,14,7);ctx.fillStyle='rgba(37,70,91,.14)';ctx.fill();
    roundedRect(98,y+91,350*clamp(progress/contract.target,0,1),14,7);
    ctx.fillStyle=complete?'#43b87b':'#5bb7d0';ctx.fill();
    roundedRect(490,y+45,126,60,18);
    ctx.fillStyle=contract.claimed?'#9caab0':complete?'#38a86a':'#557183';ctx.fill();
    ctx.fillStyle='#fff';ctx.font='900 17px Arial';ctx.textAlign='center';
    ctx.fillText(contract.claimed?'已领取':complete?'领取':'进行中',553,y+81);
    game.retention.contractButtons.push({index,x:480,y:y+32,w:145,h:86});
    y+=174;
  }

  roundedRect(72,885,576,112,24);ctx.fillStyle='rgba(238,231,250,.96)';ctx.fill();
  ctx.drawImage(assets.snowMedalV20,88,900,78,78);
  ctx.textAlign='left';ctx.fillStyle='#664e8d';ctx.font='900 20px Arial';
  ctx.fillText(`连续完成 ${game.retention.streak}/7 天`,182,922);
  ctx.font='700 14px Arial';ctx.fillText('全部领取后获得每日宝箱；连续7天再得周宝箱',182,951);
  ctx.fillText(`已开启周宝箱 ${game.retention.weeklyChests} 次`,182,978);

  const chapter=currentChapter();
  roundedRect(72,1015,576,72,22);ctx.fillStyle='rgba(231,242,247,.96)';ctx.fill();
  ctx.fillStyle='#315064';ctx.font='900 17px Arial';ctx.textAlign='center';
  ctx.fillText(`${chapter.label} · 主线 ${Math.min(game.task.index,CFG.tasks.length)}/${CFG.tasks.length}`,360,1058);

  roundedRect(175,1110,370,68,22);ctx.fillStyle='#315064';ctx.fill();
  ctx.fillStyle='#fff';ctx.font='900 21px Arial';ctx.fillText('关闭',360,1152);
}
function handleRetentionPointer(p){
  for(const button of game.retention.contractButtons||[]){
    if(p.x>=button.x&&p.x<=button.x+button.w&&p.y>=button.y&&p.y<=button.y+button.h){
      claimDailyContract(button.index);return true;
    }
  }
  if(p.y>=1095){game.retention.modal=false;persistProgress();return true;}
  return true;
}
function openRetentionModal(){
  game.retention.modal=true;releaseJoystick();game.player.vx=0;game.player.vy=0;
  ensureDailyContracts();
}

function drawUI(){
  roundedRect(18,18,684,78,23);ctx.fillStyle='rgba(255,255,255,.91)';ctx.fill();
  ctx.textAlign='left';ctx.textBaseline='middle';
  text3D('$'+game.money,83,57,24,'#38c873','#17643a',4);
  roundedRect(172,39,338,16,8);ctx.fillStyle='rgba(20,45,68,.15)';ctx.fill();
  roundedRect(172,39,338*clamp(game.earned/game.goal,0,1),16,8);
  const g=ctx.createLinearGradient(172,0,510,0);g.addColorStop(0,'#35c96f');g.addColorStop(1,'#ffd44c');
  ctx.fillStyle=g;ctx.fill();
  ctx.fillStyle='#173148';ctx.font='800 16px Arial';ctx.textAlign='center';
  ctx.fillText('累计 $'+game.totalIncome+' / $'+game.goal,341,72);
  roundedRect(526,31,68,32,13);
  ctx.fillStyle=game.regions.export?'rgba(255,116,93,.92)':game.regions.spice?'rgba(255,164,70,.92)':game.regions.cheese?'rgba(255,210,80,.92)':'rgba(28,52,72,.72)';ctx.fill();
  ctx.fillStyle=game.regions.cheese?'#5c3a00':'#fff';ctx.font='900 12px Arial';
  ctx.fillText(game.regions.export?'出口':game.regions.spice?'辣味':game.regions.cheese?'芝士':'基础',560,52);
  roundedRect(599,30,40,34,12);ctx.fillStyle='rgba(15,36,55,.75)';ctx.fill();
  ctx.fillStyle='#fff';ctx.font='800 19px Arial';ctx.fillText('Ⅱ',619,49);
  roundedRect(568,111,118,42,14);ctx.fillStyle='rgba(255,197,67,.92)';ctx.fill();
  ctx.fillStyle='#5f3c00';ctx.font='900 15px Arial';ctx.fillText('配方说明',627,137);
  roundedRect(438,111,118,42,14);ctx.fillStyle='rgba(59,136,213,.92)';ctx.fill();
  ctx.fillStyle='#fff';ctx.font='900 15px Arial';ctx.fillText('运营中心',497,137);
  roundedRect(646,30,40,34,12);ctx.fillStyle='rgba(15,36,55,.75)';ctx.fill();
  ctx.fillStyle='#fff';ctx.font='22px Arial';ctx.fillText(game.muted?'×':'♪',666,49);

  drawRetentionHud();
  if(game.commercial.boostRemaining>0){roundedRect(18,180,156,38,13);ctx.fillStyle='rgba(46,121,213,.9)';ctx.fill();ctx.fillStyle='#fff';ctx.font='900 14px Arial';ctx.fillText(`2× 加速 ${Math.ceil(game.commercial.boostRemaining)}s`,96,204);}
  const objective=currentObjective();
  if(objective){
    roundedRect(174,112,372,43,16);ctx.fillStyle='rgba(17,44,66,.70)';ctx.fill();
    ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='800 15px Arial';
    ctx.fillText(objective.label,360,139,350);
  }
}
function drawJoystick(){
  if(!game.joy.active)return;
  const j=game.joy,metrics=controlMetrics();ctx.save();ctx.globalAlpha=.56;
  ctx.fillStyle='#173148';ctx.beginPath();ctx.arc(j.ox,j.oy,metrics.radius,0,TAU);ctx.fill();
  ctx.strokeStyle='rgba(255,255,255,.38)';ctx.lineWidth=3;ctx.stroke();
  let dx=j.x-j.ox,dy=j.y-j.oy,m=Math.hypot(dx,dy);
  if(m>metrics.max){dx=dx/m*metrics.max;dy=dy/m*metrics.max;}
  ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(j.ox+dx,j.oy+dy,metrics.knob,0,TAU);ctx.fill();
  ctx.restore();
}


function drawReleaseToast(){
  if(game.release.resumeToast<=0||!game.release.resumeMessage)return;
  const fade=clamp(game.release.resumeToast/.35,0,1);
  const y=game.mode==='pause'?1130:1182;
  ctx.save();ctx.globalAlpha=fade;
  roundedRect(84,y-52,552,50,18);ctx.fillStyle='rgba(17,44,66,.91)';ctx.fill();
  ctx.strokeStyle=game.release.safeMode?'#ffd45a':'#5ee8f2';ctx.lineWidth=2;ctx.stroke();
  ctx.fillStyle='#fff';ctx.font='800 15px Arial';ctx.textAlign='center';
  ctx.fillText(game.release.resumeMessage,360,y-22);
  ctx.restore();
}
function drawPerformanceBadge(){
  roundedRect(18,226,196,64,16);ctx.fillStyle='rgba(10,30,48,.82)';ctx.fill();
  ctx.textAlign='left';ctx.fillStyle=game.performance.fps>=55?'#5ee79a':game.performance.fps>=45?'#ffd45a':'#ff737b';
  ctx.font='900 17px monospace';ctx.fillText(`${game.performance.fps} FPS`,31,249);
  ctx.fillStyle=game.release.safeMode?'#ffd45a':'#d9edf5';ctx.font='700 12px monospace';
  ctx.fillText(`${qualityKey()} · ${game.release.stressActive?'STRESS':game.release.safeMode?'SAFE':'NORMAL'} · C${game.performance.culled}`,31,268);
  ctx.fillStyle='#a9c4d1';ctx.fillText(`P${game.particles.length} F${game.flyItems.length} U${game.customers.length}`,31,284);
}


function drawOperationsModal(){
  const announcement=liveOps.activeAnnouncement(),pack=CFG.liveops.starterPack;
  ctx.textAlign='left';
  ctx.fillStyle='#173148';ctx.font='900 18px Arial';
  ctx.fillText(`当前渠道：${platformBridge.channel}`,92,318);
  ctx.fillStyle='#6b8292';ctx.font='700 14px Arial';
  ctx.fillText(`内容版本 ${GCFG.contentVersion} · ${operationsActiveEvents().map(e=>e.title).join(' / ')||'暂无活动'}`,92,345);

  const rows=[
    {id:'announcement',title:'开业公告',sub:announcement?`${announcement.title} · 奖励 $${announcement.reward}`:'当前无有效公告',fill:'#3b88d5',disabled:!announcement||game.operations.announcementClaimed},
    {id:'mail',title:'运营邮件',sub:`未领取 ${unclaimedMailCount()} 封 · 共 ${operationsMail().length} 封`,fill:'#56a36e',disabled:unclaimedMailCount()===0},
    {id:'cloud',title:'云存档',sub:`状态 ${game.operations.cloudStatus} · ${platformBridge.capability('cloudSave')?'渠道支持':'当前渠道不支持'}`,fill:'#765ec4',disabled:!platformBridge.capability('cloudSave')},
    {id:'share',title:'分享工坊',sub:`分享累计营业额 $${game.totalIncome}`,fill:'#df9637',disabled:!platformBridge.capability('share')},
    {id:'starter',title:pack.title,sub:game.operations.starterPackClaimed?'已领取':`${pack.priceLabel} · $${pack.reward.money}+制服+加速`,fill:'#d85c74',disabled:game.operations.starterPackClaimed},
    {id:'update',title:'内容更新',sub:game.operations.lastUpdateMessage||`检查 ${GCFG.contentVersion}`,fill:'#52758a',disabled:false},
    {id:'commercial',title:'返回商业中心',sub:'每日奖励、离线收益、激励加速与制服',fill:'#315064',disabled:false}
  ];
  game.operationsButtons=[];let y=382;
  for(const row of rows){
    roundedRect(82,y,556,76,20);ctx.fillStyle=row.disabled?'#a6b5bd':row.fill;ctx.fill();
    ctx.fillStyle='#fff';ctx.font='900 20px Arial';ctx.fillText(row.title,108,y+30);
    ctx.font='700 13px Arial';ctx.fillText(row.sub,108,y+55);
    game.operationsButtons.push({id:row.id,x:82,y,w:556,h:76,disabled:row.disabled});y+=92;
  }
  ctx.textAlign='center';ctx.fillStyle='#7b8f9d';ctx.font='700 13px Arial';
  ctx.fillText('支付为沙盒占位；真实云存档、分享和支付需要渠道SDK',360,1057);
}
function handleOperationsPointer(p){
  const row=game.operationsButtons?.find(item=>p.x>=item.x&&p.x<=item.x+item.w&&p.y>=item.y&&p.y<=item.y+item.h);
  if(!row||row.disabled)return;
  if(row.id==='announcement')claimAnnouncement();
  else if(row.id==='mail')claimOperationsMail();
  else if(row.id==='cloud')syncCloudSave();
  else if(row.id==='share')shareFactory();
  else if(row.id==='starter')claimStarterPack();
  else if(row.id==='update')checkContentUpdate();
  else if(row.id==='commercial'){game.commercial.modal='center';game.commercial.adMessage='';}
}

function drawCommercialModal(){
  const type=game.commercial.modal;if(!type)return;
  ctx.fillStyle='rgba(8,22,35,.72)';ctx.fillRect(0,0,W,H);
  roundedRect(48,145,624,995,38);ctx.fillStyle='rgba(255,255,255,.985)';ctx.fill();
  const title=type==='operations'?'运营中心':type==='daily'?'每日奖励':type==='offline'?'离线收益':type==='skins'?'工坊制服':type==='center'?'商业中心':type==='newGame'?'重新开始':'商业功能';
  text3D(title,360,225,45,'#5bd9ec','#174e8d',7);
  ctx.textAlign='center';ctx.fillStyle='#5c7488';ctx.font='700 15px Arial';
  ctx.fillText(type==='operations'?'渠道能力、运营活动和远端内容配置':'激励广告当前使用本地模拟桥，接入平台SDK后无需重写奖励逻辑',360,275);
  if(type==='operations')drawOperationsModal();
  if(type==='center')drawCommercialCenter();
  if(type==='daily')drawDailyModal();
  if(type==='offline')drawOfflineModal();
  if(type==='skins')drawSkinsModal();
  if(type==='newGame')drawNewGameModal();
  roundedRect(575,162,64,48,16);ctx.fillStyle='#315064';ctx.fill();ctx.fillStyle='#fff';ctx.font='900 22px Arial';ctx.fillText('×',607,193);
  if(game.commercial.adMessage){ctx.fillStyle='#d16442';ctx.font='800 15px Arial';ctx.fillText(game.commercial.adMessage,360,1090);}
}
function drawCommercialCenter(){
  const buttons=[
    {y:335,label:`每日奖励${canClaimDaily()?' · 可领取':''}`,fill:'#d69d2e'},
    {y:445,label:game.commercial.offline.reward>0&&!game.commercial.offline.claimed?`离线收益 $${game.commercial.offline.reward}`:'离线收益 · 已结算',fill:'#38a86a'},
    {y:555,label:`激励加速 ${game.commercial.boostRemaining>0?Math.ceil(game.commercial.boostRemaining)+'秒':'2分钟'}`,fill:'#2e79d5'},
    {y:665,label:'应急订单 +$100',fill:'#c65c86'},
    {y:775,label:`工坊制服 · ${skinConfig().label}`,fill:'#7c68bd'}
  ];
  for(const b of buttons){roundedRect(130,b.y,460,76,25);ctx.fillStyle=b.fill;ctx.fill();ctx.fillStyle='#fff';ctx.font='900 22px Arial';ctx.fillText(b.label,360,b.y+46);}
  ctx.fillStyle='#657b8e';ctx.font='700 15px Arial';
  ctx.fillText(`版本 ${GCFG.version} · ${CFG.commercial.release.channel}`,360,930);
  ctx.fillText(CFG.commercial.release.privacy,360,965);
  if(game.commercial.update?.updateAvailable){ctx.fillStyle='#e65d65';ctx.font='900 17px Arial';ctx.fillText(`发现新版本 ${game.commercial.update.version}`,360,1010);}
}
function drawDailyModal(){
  const rewards=CFG.commercial.dailyRewards,today=game.commercial.daily.dayIndex;
  for(let i=0;i<rewards.length;i++){
    const x=82+(i%4)*144,y=335+Math.floor(i/4)*145,claimed=!canClaimDaily()&&i===today,current=i===today;
    roundedRect(x,y,126,112,20);ctx.fillStyle=current?'rgba(255,210,75,.95)':'rgba(225,238,244,.95)';ctx.fill();
    ctx.strokeStyle=current?'#c5861c':'#a9c0cb';ctx.lineWidth=3;ctx.stroke();
    ctx.fillStyle='#315064';ctx.font='900 17px Arial';ctx.fillText(`第${i+1}天`,x+63,y+30);
    ctx.fillStyle='#2a9f61';ctx.font='900 22px Arial';ctx.fillText('$'+rewards[i],x+63,y+67);
    if(claimed){ctx.fillStyle='#fff';ctx.font='900 13px Arial';ctx.fillText('今日已领',x+63,y+96);}
  }
  roundedRect(135,720,450,82,27);ctx.fillStyle=canClaimDaily()?'#d69d2e':'#9aaab3';ctx.fill();ctx.fillStyle='#fff';ctx.font='900 25px Arial';
  ctx.fillText(canClaimDaily()?`领取 $${dailyRewardValue()}`:'明天再来',360,770);
  ctx.fillStyle='#657b8e';ctx.font='700 16px Arial';ctx.fillText('连续登录会推进奖励；中断后从第1天重新开始',360,850);
}
function drawOfflineModal(){
  const o=game.commercial.offline;
  ctx.fillStyle='#173148';ctx.font='900 24px Arial';ctx.fillText(`离开工坊 ${formatDuration(o.seconds)}`,360,370);
  ctx.fillStyle='#38a86a';ctx.font='900 52px Arial Black';ctx.fillText('$'+o.reward,360,470);
  ctx.fillStyle='#657b8e';ctx.font='700 16px Arial';ctx.fillText('离线收益根据区域、员工数量和离线时长计算，最多累计4小时',360,530);
  roundedRect(120,620,480,82,27);ctx.fillStyle='#38a86a';ctx.fill();ctx.fillStyle='#fff';ctx.font='900 25px Arial';ctx.fillText('直接领取',360,670);
  roundedRect(120,735,480,82,27);ctx.fillStyle='#2e79d5';ctx.fill();ctx.fillStyle='#fff';ctx.font='900 23px Arial';ctx.fillText('激励翻倍领取 ×2',360,785);
  if(o.claimed||o.reward<=0){ctx.fillStyle='rgba(255,255,255,.76)';ctx.fillRect(120,620,480,197);ctx.fillStyle='#5c7488';ctx.font='900 22px Arial';ctx.fillText('本次离线收益已领取',360,720);}
}
function drawSkinsModal(){
  for(let i=0;i<CFG.commercial.skins.length;i++){
    const skin=CFG.commercial.skins[i],y=325+i*195,owned=!!game.commercial.ownedSkins[skin.id],selected=game.commercial.selectedSkin===skin.id;
    roundedRect(92,y,536,158,26);ctx.fillStyle=selected?'rgba(221,241,248,.98)':'rgba(239,245,248,.98)';ctx.fill();ctx.strokeStyle=skin.accent;ctx.lineWidth=4;ctx.stroke();
    ctx.fillStyle=skin.accent;ctx.beginPath();ctx.arc(155,y+79,42,0,TAU);ctx.fill();
    ctx.fillStyle='#173148';ctx.textAlign='left';ctx.font='900 24px Arial';ctx.fillText(skin.label,220,y+45);
    ctx.fillStyle='#657b8e';ctx.font='700 15px Arial';ctx.fillText(skin.description,220,y+78);
    ctx.fillStyle=owned?'#2a9f61':'#c17e1e';ctx.font='900 17px Arial';ctx.fillText(selected?'正在使用':owned?'已拥有':`解锁 $${skin.cost}`,220,y+118);
  }
  ctx.textAlign='center';ctx.fillStyle='#657b8e';ctx.font='700 14px Arial';ctx.fillText('当前为颜色与光环演示接口，正式皮肤可替换独立Blender图集',360,970);
}
function drawNewGameModal(){
  ctx.fillStyle='#173148';ctx.font='900 26px Arial';ctx.fillText('确定清空当前经营进度？',360,430);
  ctx.fillStyle='#657b8e';ctx.font='700 17px Arial';ctx.fillText('每日奖励与皮肤选择也会重置',360,485);
  roundedRect(110,620,230,82,27);ctx.fillStyle='#d75c63';ctx.fill();ctx.fillStyle='#fff';ctx.font='900 24px Arial';ctx.fillText('确认重开',225,670);
  roundedRect(380,620,230,82,27);ctx.fillStyle='#446b83';ctx.fill();ctx.fillStyle='#fff';ctx.fillText('取消',495,670);
}
function handleCommercialPointer(p){
  const type=game.commercial.modal;if(!type)return false;
  if(p.x>=570&&p.y>=150&&p.y<=220){closeCommercialModal();return true;}
  if(type==='operations'){handleOperationsPointer(p);return true;}
  if(type==='center'){
    if(p.y>=335&&p.y<=411){game.commercial.modal='daily';return true;}
    if(p.y>=445&&p.y<=521){game.commercial.modal='offline';return true;}
    if(p.y>=555&&p.y<=631){rewardedAction('productionBoost');return true;}
    if(p.y>=665&&p.y<=741){rewardedAction('instantCash');return true;}
    if(p.y>=775&&p.y<=851){game.commercial.modal='skins';return true;}
  }
  if(type==='daily'&&p.y>=720&&p.y<=802){claimDaily();return true;}
  if(type==='offline'){
    if(p.y>=620&&p.y<=702){claimOffline(false);return true;}
    if(p.y>=735&&p.y<=817){rewardedAction('offlineDouble');return true;}
  }
  if(type==='skins'){
    for(let i=0;i<CFG.commercial.skins.length;i++){const y=325+i*195;if(p.y>=y&&p.y<=y+158){chooseSkin(CFG.commercial.skins[i].id);return true;}}
  }
  if(type==='newGame'){
    if(p.y>=620&&p.y<=702&&p.x<360){game.commercial.modal=null;resetGame(true);return true;}
    if(p.y>=620&&p.y<=702&&p.x>=360){closeCommercialModal();return true;}
  }
  return true;
}

function drawRuntimeError(){
  ctx.fillStyle='rgba(8,20,31,.82)';ctx.fillRect(0,0,W,H);
  roundedRect(65,330,590,500,36);ctx.fillStyle='rgba(255,255,255,.98)';ctx.fill();
  text3D('运行已安全暂停',360,425,40,'#ff737b','#8a2932',6);
  ctx.fillStyle='#315064';ctx.textAlign='center';ctx.font='700 17px Arial';
  ctx.fillText('进度已尝试保存，可刷新页面继续。',360,485);
  ctx.font='600 13px monospace';
  const message=String(game.runtimeError.message||game.runtimeError).slice(0,70);
  ctx.fillText(message,360,535);
  roundedRect(155,620,410,78,26);ctx.fillStyle='#2e79d5';ctx.fill();
  ctx.fillStyle='#fff';ctx.font='900 25px Arial';ctx.fillText('重新载入',360,667);
}
function captureRuntimeError(error){
  try{persistProgress();}catch{}
  game.runtimeError=error instanceof Error?error:new Error(String(error));
  game.joy.active=false;setMode('pause');
  try{localStorage.setItem('snowSausageFactoryLastError',JSON.stringify({version:GCFG.version,time:Date.now(),message:game.runtimeError.message,stack:game.runtimeError.stack||''}));}catch{}
}

function drawReleaseSettings(){
  ctx.fillStyle='rgba(8,25,40,.68)';ctx.fillRect(0,0,W,H);
  roundedRect(64,70,592,1140,40);ctx.fillStyle='rgba(255,255,255,.985)';ctx.fill();
  text3D('真机与存档设置',360,142,39,'#5bd9ec','#174e8d',7);
  ctx.fillStyle='#607889';ctx.textAlign='center';ctx.font='800 15px Arial';
  ctx.fillText(`设备档位 ${game.release.deviceTier} · ${game.performance.fps} FPS · ${game.release.safeMode?'稳定模式':'正常模式'}`,360,191);
  const button=(y,label,fill='#446b83')=>{
    roundedRect(120,y,480,62,21);ctx.fillStyle=fill;ctx.fill();
    ctx.fillStyle='#fff';ctx.font='900 19px Arial';ctx.fillText(label,360,y+38);
  };
  button(235,`省电模式：${game.settings.batterySaver?'开启':'关闭'}`,game.settings.batterySaver?'#3f8f69':'#446b83');
  button(313,`摇杆位置：${game.settings.leftHanded?'右侧':'左侧'}`,'#52758a');
  button(391,`大号触控：${game.settings.largeControls?'开启':'关闭'}`,'#52758a');
  button(469,`减少动态效果：${game.settings.reducedMotion?'开启':'关闭'}`,'#596b9c');
  button(547,`高清近景镜头：${game.settings.closeCamera?'开启':'关闭'}`,'#2f8fa8');
  button(625,'安装到桌面 / 主屏幕','#d59c2e');
  button(703,'导出本地存档备份','#765ec4');
  button(781,'立即验证双备份存档','#38a86a');
  button(859,'返回暂停菜单','#315064');

  const caps=currentReleaseCaps(),status=saveManager.status?.()||{};
  roundedRect(95,948,530,164,24);ctx.fillStyle='rgba(231,241,245,.96)';ctx.fill();
  ctx.fillStyle='#315064';ctx.font='900 17px Arial';ctx.fillText('运行健康状态',360,978);
  ctx.font='700 14px Arial';ctx.fillStyle='#5d7687';
  ctx.fillText(`对象上限：粒子 ${caps.particles} · 飞行 ${caps.flights} · 顾客 ${caps.customers} · 传送 ${caps.beltItems}`,360,1012);
  ctx.fillText(`存档来源：${status.source||game.release.saveSource} · ${game.release.saveRecovered?'已从备用恢复':'主存档正常'}`,360,1042);
  ctx.fillText(`紧凑素材包 · 近景 ${game.settings.closeCamera?'开启':'关闭'} · 降级资源 ${game.release.fallbackAssets.length}项`,360,1072);
  ctx.fillText(game.release.lastHealthMessage||'角色和机器主体使用100%不透明绘制',360,1102);
  ctx.fillStyle='#8195a1';ctx.font='700 13px Arial';
  ctx.fillText('省电模式会减少天气与特效，但不改变生产、售价和奖励',360,1162);
}
function drawPause(){
  if(game.release.panelOpen){drawReleaseSettings();return;}
  ctx.fillStyle='rgba(8,25,40,.68)';ctx.fillRect(0,0,W,H);
  roundedRect(64,70,592,1140,40);ctx.fillStyle='rgba(255,255,255,.98)';ctx.fill();
  text3D('V28 完整版手机适配',360,138,42,'#5bd9ec','#174e8d',7);
  ctx.fillStyle='#173148';ctx.textAlign='center';ctx.font='800 16px Arial';
  ctx.fillText(`V${GCFG.version} · ${game.performance.fps} FPS · ${qualityKey()}画质 · ${game.release.deviceTier}设备档`,360,188);
  const button=(y,label,fill='#2e79d5')=>{
    roundedRect(135,y,450,56,20);ctx.fillStyle=fill;ctx.fill();
    ctx.fillStyle='#fff';ctx.font='900 19px Arial';ctx.fillText(label,360,y+35);
  };
  button(222,'继续营业');
  button(290,'运营中心 / 商业中心','#7c68bd');
  const qualityLabel=game.settings.quality==='auto'?`自动（当前${qualityKey()==='high'?'高':qualityKey()==='balanced'?'均衡':'低'}）`:game.settings.quality==='high'?'高':game.settings.quality==='balanced'?'均衡':'低';
  button(358,`画质：${qualityLabel}`,'#446b83');
  button(426,`粒子：${game.settings.particles?'开启':'关闭'}`,'#446b83');
  button(494,`震动：${game.settings.haptics?'开启':'关闭'}`,'#446b83');
  button(562,`性能显示：${game.settings.showFps?'开启':'关闭'}`,'#446b83');
  button(630,`关键演出镜头：${game.settings.cinematics?'开启':'关闭'}`,'#596b9c');
  button(698,'真机、触控与存档设置','#52758a');
  button(766,'立即保存','#38a86a');
  button(834,'返回主菜单','#315064');
  button(902,'清空存档并重开','#d75c63');

  const status=saveManager.status?.()||{};
  ctx.fillStyle='#657b8e';ctx.font='700 14px Arial';
  ctx.fillText(`稳定模式 ${game.release.safeMode?'已启用':'未启用'} · 存档 ${status.source||game.release.saveSource} · 降级资源 ${game.release.fallbackAssets.length}`,360,1010);
  ctx.fillText(`绘制 ${game.performance.drawn} · 裁剪 ${game.performance.culled} · 自动存档 ${game.hasSave?'正常':'待写入'}`,360,1040);
  ctx.fillText('P继续 · C近景切换 · T验收 · R压力测试',360,1080);
  ctx.fillStyle='#879ba8';ctx.font='700 13px Arial';
  ctx.fillText('完整版玩法 · 全生产线 · 移动端低内存纹理',360,1142);
}
async function requestInstall(){
  if(game.installPrompt){
    game.installPrompt.prompt();try{await game.installPrompt.userChoice;}catch{}game.installPrompt=null;
  }else popup('浏览器菜单中选择“安装应用”','#ffd45a',game.player.x,game.player.y-90);
}
function downloadSaveBackup(){
  const raw=saveManager.export();
  if(!raw){game.release.lastHealthMessage='当前没有可导出的存档';return;}
  try{
    const blob=new Blob([raw],{type:'application/json'});
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download=`snow-sausage-v26-save-${Date.now()}.json`;
    link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    game.release.lastHealthMessage='存档备份已导出';
  }catch{game.release.lastHealthMessage='浏览器不支持直接导出';}
}
function verifySaveHealth(){
  persistProgress();
  const reloaded=saveManager.load(),status=saveManager.status?.()||{};
  if(reloaded){
    game.release.lastHealthMessage=`双备份验证通过 · 来源 ${status.source}`;
    setResumeNotice('存档校验通过');
  }else{
    game.release.lastHealthMessage='存档校验失败，请立即导出备份';
    setResumeNotice('存档校验失败',5);
  }
}
function handleReleaseSettingsPointer(p){
  if(p.y>=235&&p.y<=297){
    game.settings.batterySaver=!game.settings.batterySaver;
    if(game.settings.batterySaver){game.performance.effectiveQuality='low';trimRuntimePools(true);}
    persistProgress();return true;
  }
  if(p.y>=313&&p.y<=375){
    game.settings.leftHanded=!game.settings.leftHanded;releaseJoystick();persistProgress();return true;
  }
  if(p.y>=391&&p.y<=453){game.settings.largeControls=!game.settings.largeControls;persistProgress();return true;}
  if(p.y>=469&&p.y<=531){
    game.settings.reducedMotion=!game.settings.reducedMotion;
    if(game.settings.reducedMotion){game.showcase.active=null;game.showcase.queue.length=0;game.showcase.upgradeFx.length=0;}
    persistProgress();return true;
  }
  if(p.y>=547&&p.y<=609){
    game.settings.closeCamera=!game.settings.closeCamera;
    setResumeNotice(game.settings.closeCamera?'高清近景镜头已开启':'已恢复标准镜头');
    persistProgress();return true;
  }
  if(p.y>=625&&p.y<=687){requestInstall();return true;}
  if(p.y>=703&&p.y<=765){downloadSaveBackup();return true;}
  if(p.y>=781&&p.y<=843){verifySaveHealth();return true;}
  if(p.y>=859&&p.y<=921){game.release.panelOpen=false;return true;}
  return true;
}
function handlePausePointer(p){
  if(game.release.panelOpen)return handleReleaseSettingsPointer(p);
  if(p.y>=222&&p.y<=278){setMode('play');return true;}
  if(p.y>=290&&p.y<=346){openCommercialModal('operations');return true;}
  if(p.y>=358&&p.y<=414){
    const order=['auto','high','balanced','low'];
    game.settings.quality=order[(order.indexOf(game.settings.quality)+1)%order.length];
    ctx.imageSmoothingQuality=currentQuality().imageSmoothing;persistProgress();return true;
  }
  if(p.y>=426&&p.y<=482){game.settings.particles=!game.settings.particles;persistProgress();return true;}
  if(p.y>=494&&p.y<=550){game.settings.haptics=!game.settings.haptics;persistProgress();return true;}
  if(p.y>=562&&p.y<=618){game.settings.showFps=!game.settings.showFps;persistProgress();return true;}
  if(p.y>=630&&p.y<=686){
    game.settings.cinematics=!game.settings.cinematics;
    if(!game.settings.cinematics){game.showcase.active=null;game.showcase.queue.length=0;game.showcase.upgradeFx.length=0;}
    persistProgress();return true;
  }
  if(p.y>=698&&p.y<=754){game.release.panelOpen=true;return true;}
  if(p.y>=766&&p.y<=822){persistProgress();setResumeNotice('进度已保存');return true;}
  if(p.y>=834&&p.y<=890){persistProgress();setMode('start');return true;}
  if(p.y>=902&&p.y<=958){openCommercialModal('newGame');return true;}
  return false;
}

function drawStart(){
  ctx.fillStyle='rgba(10,30,48,.56)';ctx.fillRect(0,0,W,H);
  roundedRect(44,105,632,1085,44);ctx.fillStyle='rgba(255,255,255,.97)';ctx.fill();
  text3D('雪原香肠工坊',360,205,54,'#5bd9ec','#174e8d',9);
  ctx.fillStyle='#e65d65';ctx.font='900 22px Arial';ctx.textAlign='center';ctx.fillText('V28 完整版手机适配',360,270);
  ctx.fillStyle='#657b8e';ctx.font='700 16px Arial';ctx.fillText('单Canvas稳定渲染 · 非透明主体 · 双层阴影 · 近景镜头',360,312);
  const skin=skinConfig();ctx.save();ctx.filter=skin.filter||'none';ctx.drawImage(assets.playerCarryIdleV6,0,0,PLAYER_W,PLAYER_H,280,330,160,220);ctx.restore();
  roundedRect(120,575,480,88,29);const g=ctx.createLinearGradient(120,0,600,0);g.addColorStop(0,'#2e79d5');g.addColorStop(1,'#55d9ed');ctx.fillStyle=g;ctx.fill();ctx.fillStyle='#fff';ctx.font='900 28px Arial';
  const savedSeasonComplete=game.retention.seasonComplete||bootProgress?.retention?.seasonComplete;
  ctx.fillText(game.hasSave?(savedSeasonComplete?'查看赛季结算':'继续营业'):'开始营业',360,628);
  roundedRect(120,685,480,70,24);ctx.fillStyle='#446b83';ctx.fill();ctx.fillStyle='#fff';ctx.font='900 22px Arial';ctx.fillText('新游戏',360,728);
  roundedRect(88,785,258,86,25);ctx.fillStyle=canClaimDaily()?'#d69d2e':'#9aaab3';ctx.fill();ctx.fillStyle='#fff';ctx.font='900 20px Arial';ctx.fillText(canClaimDaily()?'每日奖励可领':'每日奖励已领',217,836);
  roundedRect(374,785,258,86,25);ctx.fillStyle='#7c68bd';ctx.fill();ctx.fillStyle='#fff';ctx.fillText('工坊制服',503,836);
  const off=game.commercial.offline;
  roundedRect(88,895,258,82,25);ctx.fillStyle='#38a86a';ctx.fill();ctx.fillStyle='#fff';ctx.font='900 18px Arial';ctx.fillText(off.reward>0&&!off.claimed?`离线 $${off.reward}`:'商业中心',217,945);
  roundedRect(374,895,258,82,25);ctx.fillStyle='#3b88d5';ctx.fill();ctx.fillStyle='#fff';ctx.fillText(`运营中心 ${unclaimedMailCount()?`(${unclaimedMailCount()})`:''}`,503,945);
  ctx.fillStyle='#657b8e';ctx.font='700 14px Arial';
  ctx.fillText(`版本 ${GCFG.version} · ${game.release.deviceTier}设备档 · 渠道 ${platformBridge.channel}`,360,1025);
  const savedMeta=game.retention.medals?game.retention:bootProgress?.retention;
  ctx.fillText(`存档 ${game.release.saveRecovered?'备用恢复':'双备份正常'} · 勋章 ${savedMeta?.medals||0} · 二周目 Lv.${savedMeta?.newGamePlus||0}`,360,1055);
  if(game.commercial.update?.updateAvailable){ctx.fillStyle='#e65d65';ctx.font='900 16px Arial';ctx.fillText(`发现新版本 ${game.commercial.update.version}`,360,1085);}
  ctx.fillStyle='#879ba8';ctx.font='700 13px Arial';ctx.fillText('V20正式首发：稳定优化不改变生产和经济数值',360,1125);
}
function handleStartPointer(p){
  if(p.y>=575&&p.y<=663){resetGame(false);return true;}
  if(p.y>=685&&p.y<=755){openCommercialModal('newGame');return true;}
  if(p.y>=785&&p.y<=871&&p.x<360){resetGame(false);openCommercialModal('daily');return true;}
  if(p.y>=785&&p.y<=871&&p.x>=360){resetGame(false);openCommercialModal('skins');return true;}
  if(p.y>=895&&p.y<=977&&p.x<360){resetGame(false);openCommercialModal(game.commercial.offline.reward>0&&!game.commercial.offline.claimed?'offline':'center');return true;}
  if(p.y>=895&&p.y<=977&&p.x>=360){resetGame(false);openCommercialModal('operations');return true;}
  return true;
}
function drawEnd(){
  const grade=CFG.retention.season.grades.find(item=>item.id===game.retention.lastGrade)||seasonGrade();
  const rank=currentFactoryRank();
  ctx.fillStyle='rgba(8,24,38,.70)';ctx.fillRect(0,0,W,H);
  roundedRect(48,120,624,1050,42);ctx.fillStyle='rgba(255,255,255,.975)';ctx.fill();

  text3D('首发赛季完成',360,195,48,'#ffd45a','#9a6717',8);
  ctx.fillStyle=rank.color;ctx.font='900 31px Arial';ctx.textAlign='center';
  ctx.fillText(grade.label,360,255);

  drawRankBadge(rank,142,362,130);
  ctx.textAlign='left';ctx.fillStyle='#315064';ctx.font='900 24px Arial';
  ctx.fillText(rank.label,225,325);
  ctx.font='700 16px Arial';ctx.fillStyle='#607889';
  ctx.fillText(`工厂分 ${rank.score}`,225,360);
  ctx.fillText(`本次评级勋章 +${game.retention.lastGradeMedals}`,225,394);
  ctx.fillText(`累计雪花勋章 ${game.retention.medals}`,225,428);

  roundedRect(86,485,548,178,28);ctx.fillStyle='rgba(234,243,247,.96)';ctx.fill();
  ctx.fillStyle='#315064';ctx.textAlign='center';ctx.font='900 21px Arial';
  ctx.fillText(`累计营业额 $${game.totalIncome}`,360,525);
  ctx.font='800 16px Arial';ctx.fillStyle='#607889';
  ctx.fillText(`VIP ${game.stats.vipServed} · 最佳连击 ${game.stats.bestCombo} · 完美火腿 ${game.stats.perfectHams}`,360,566);
  ctx.fillText(`章节 ${Object.keys(game.retention.chapterRewards).length}/5 · 每日连签 ${game.retention.streak}/7`,360,601);
  ctx.fillText(`永久收入加成 ${Math.round((legacyIncomeMultiplier()-1)*100)}% · 二周目 Lv.${game.retention.newGamePlus}`,360,636);

  roundedRect(115,710,490,76,26);ctx.fillStyle='#38a86a';ctx.fill();
  ctx.fillStyle='#fff';ctx.font='900 24px Arial';ctx.fillText(`继续扩张 · 目标 $${game.goal+CFG.retention.season.endlessGoalStep}`,360,756);

  roundedRect(115,815,490,76,26);ctx.fillStyle='#8a63bd';ctx.fill();
  ctx.fillStyle='#fff';ctx.font='900 23px Arial';ctx.fillText(`开启二周目 Lv.${game.retention.newGamePlus+1}`,360,861);

  roundedRect(115,920,490,68,23);ctx.fillStyle='#315064';ctx.fill();
  ctx.fillStyle='#fff';ctx.font='900 20px Arial';ctx.fillText('返回主菜单',360,962);

  ctx.fillStyle='#7a8f9d';ctx.font='700 14px Arial';
  ctx.fillText('扩张经营保留当前工厂；二周目重置生产区并继承勋章、制服与永久加成',360,1042);
  ctx.fillText(`二周目启动资金约 $${Math.min(CFG.retention.season.maximumStartingCash,Math.round(game.retention.medals*CFG.retention.season.startingCashPerMedal))}`,360,1072);
}
function handleEndPointer(p){
  if(p.y>=700&&p.y<=796){continueEndlessFactory();return true;}
  if(p.y>=805&&p.y<=901){startNewGamePlus();return true;}
  if(p.y>=910&&p.y<=998){persistProgress();setMode('start');return true;}
  return true;
}
function disableOptionalVisuals(error){
  if(game.release.visualFallback)return;
  game.release.visualFallback=true;
  game.settings.particles=false;game.settings.cinematics=false;game.settings.batterySaver=true;
  game.showcase.active=null;game.showcase.queue.length=0;game.showcase.upgradeFx.length=0;
  const noop=()=>{};
  V25Visual.drawWorldDecor=noop;V25Visual.drawWorldFront=noop;V25Visual.beforeMachine=noop;
  V25Visual.afterMachine=noop;V25Visual.beforeCharacter=noop;V25Visual.afterCharacter=noop;
  V25Visual.drawUIChrome=noop;V25Visual.endFrame=noop;V25Visual.characterLean=()=>0;
  game.release.lastHealthMessage=`已切换核心稳定画面：${String(error?.message||error).slice(0,42)}`;
  try{persistProgress();}catch{}
}
function drawEmergencyFrame(error){
  resetCanvasState();
  ctx.fillStyle='#163a4c';ctx.fillRect(0,0,W,H);
  ctx.fillStyle='#fff';ctx.beginPath();ctx.roundRect(55,330,610,520,34);ctx.fill();
  ctx.fillStyle='#244f67';ctx.textAlign='center';ctx.font='900 35px Arial';ctx.fillText('画面已安全暂停',360,425);
  ctx.fillStyle='#587486';ctx.font='700 17px Arial';ctx.fillText('进度已保存。点击下方按钮重新载入稳定模式。',360,485);
  ctx.font='600 13px monospace';ctx.fillText(String(error?.message||error).slice(0,72),360,535);
  ctx.fillStyle='#2f87c7';ctx.beginPath();ctx.roundRect(155,625,410,78,24);ctx.fill();
  ctx.fillStyle='#fff';ctx.font='900 24px Arial';ctx.fillText('重新载入',360,671);
  window.V263RuntimeGuard?.show?.(String(error?.message||error));
}
function loop(now){
  try{
    if(!game.lastTime)game.lastTime=now;
    const frameDt=Math.min((now-game.lastTime)/1000,GCFG.performance.maxFrameDt||.05);game.lastTime=now;
    updatePerformance(frameDt);
    updateReleaseGovernor(frameDt);
    const playOpen=game.mode==='play'&&!game.guide.active&&!game.giant.helpOpen&&!game.logistics.helpOpen&&!game.ham.helpOpen&&!game.commercial.modal&&!game.retention.modal;
    if(playOpen){
      updateShowcase(frameDt);
      game.accumulator+=frameDt;
      let steps=0;
      while(game.accumulator>=game.fixedStep&&steps<8){
        const scale=showcaseTimeScale();
        physicsStep(game.fixedStep*scale);game.accumulator-=game.fixedStep;game.time+=game.fixedStep*scale;steps++;
      }
      if(steps>=8)game.accumulator=0;
    }
    render(game.accumulator/game.fixedStep);
  }catch(error){
    if(!game.release.visualFallback){
      disableOptionalVisuals(error);game.runtimeError=null;
      try{render(0);}catch(second){captureRuntimeError(second);drawEmergencyFrame(second);}
    }else{captureRuntimeError(error);drawEmergencyFrame(error);}
  }
  requestAnimationFrame(loop);
}
function pointerPosition(event){
  const rect=canvas.getBoundingClientRect();
  return{x:(event.clientX-rect.left)/rect.width*W,y:(event.clientY-rect.top)/rect.height*H};
}
canvas.addEventListener('contextlost',event=>{event.preventDefault();try{persistProgress();}catch{}window.V263RuntimeGuard?.show?.('Canvas context lost');});
canvas.addEventListener('contextrestored',()=>{location.reload();});
canvas.addEventListener('pointerdown',event=>{
  initAudio();const p=pointerPosition(event);
  if(game.runtimeError){location.reload();return;}
  if(game.retention.modal){handleRetentionPointer(p);return;}
  if(game.ham.helpOpen){game.ham.helpOpen=false;persistProgress();return;}
  if(game.logistics.helpOpen){game.logistics.helpOpen=false;persistProgress();return;}
  if(game.giant.helpOpen){game.giant.helpOpen=false;persistProgress();return;}
  if(game.commercial.modal){handleCommercialPointer(p);return;}
  if(game.guide.active){handleRecipeGuidePointer();return;}
  if(game.mode==='pause'){handlePausePointer(p);return;}
  if(game.mode==='play'&&p.x>=18&&p.x<=164&&p.y>=108&&p.y<=174){openRetentionModal();return;}
  if(game.mode==='play'&&p.x>=425&&p.x<555&&p.y>=100&&p.y<=165){openCommercialModal('operations');return;}
  if(game.mode==='play'&&p.x>=555&&p.y>=100&&p.y<=165){openRecipeGuide();return;}
  if(p.y<95&&p.x>=645){
    game.muted=!game.muted;if(game.audio)(game.muted?game.audio.suspend():game.audio.resume());persistProgress();return;
  }
  if(p.y<95&&p.x>=590){
    if(game.mode==='play'){persistProgress();setMode('pause');}
    return;
  }
  if(game.mode==='start'){handleStartPointer(p);return;}
  if(game.mode==='end'){handleEndPointer(p);return;}
  if(game.mode!=='play')return;
  if(game.joy.active&&game.joy.pointerId!==event.pointerId)return;
  const cfg=CFG.release.input;
  if(p.y<cfg.safeTop-90)return;
  const rightSide=!!game.settings.leftHanded;
  const minX=rightSide?W*.55:cfg.safeSide;
  const maxX=rightSide?W-cfg.safeSide:W*.45;
  game.joy.active=true;game.joy.pointerId=event.pointerId;
  game.joy.ox=clamp(p.x,minX,maxX);
  game.joy.oy=clamp(p.y,cfg.safeTop,H-cfg.safeBottom);
  game.joy.x=game.joy.ox;game.joy.y=game.joy.oy;
  event.preventDefault();
  canvas.setPointerCapture?.(event.pointerId);
});
canvas.addEventListener('pointermove',event=>{
  if(game.joy.active&&game.joy.pointerId===event.pointerId){
    const p=pointerPosition(event);game.joy.x=p.x;game.joy.y=p.y;event.preventDefault();
  }
});
function releaseJoystick(event){
  if(!game.joy.active)return;
  if(event&&game.joy.pointerId!==event.pointerId)return;
  game.joy.active=false;game.joy.pointerId=null;
}
canvas.addEventListener('pointerup',releaseJoystick);
canvas.addEventListener('pointercancel',releaseJoystick);
window.addEventListener('blur',()=>releaseJoystick());

function toggleQa(){game.qa=!game.qa;game.settings.showFps=game.qa||game.settings.showFps;}
function qaTeleport(index){
  const points=[[900,1110],[1390,2050],[520,2820],[1330,2820],[1390,3180],[2180,1060],[1480,1360],[2165,2890]];
  const point=points[index%points.length];game.player.x=game.player.prevX=point[0];game.player.y=game.player.prevY=point[1];
  game.camera.x=game.camera.prevX=point[0];game.camera.y=game.camera.prevY=point[1];
}
function qaShowcaseMontage(){
  qaUnlock();game.settings.cinematics=true;
  game.raw=Math.max(game.raw,72);game.giant.output=Math.max(game.giant.output,68);
  game.player.capacity=Math.max(game.player.capacity,40);
  game.player.inventoryType='giantSlice';game.player.inventory=35;
  game.ham.state='ready';game.ham.outputType='wrappedHamPerfect';
  game.ham.order.active=true;game.ham.order.remaining=90;game.ham.order.delivered=0;
  game.showcase.seen.meatMountain=false;game.showcase.seen.cargoTower=false;
  game.showcase.seen.perfectHam=false;game.showcase.seen.truckComplete=false;
  queueShowcase('giantArrival',2180,650,{once:false});
  queueShowcase('meatMountain',2410,1000,{once:false});
  queueShowcase('cargoTower',game.player.x,game.player.y-130,{once:false});
  queueShowcase('perfectHam',2240,2320,{once:false});
  queueShowcase('truckComplete',2380,2960,{once:false});
  startCustomerRush();persistProgress();
}

function qaCompleteDailyContracts(){
  ensureDailyContracts();
  for(const contract of game.retention.contracts){
    if(contract.mode==='peak'){
      if(contract.stat==='totalIncome')game.totalIncome=Math.max(game.totalIncome,contract.target);
      else if(contract.stat==='dailyBestCombo')game.retention.dailyBestCombo=Math.max(game.retention.dailyBestCombo||0,contract.target);
      else game.stats[contract.stat]=Math.max(game.stats[contract.stat]||0,contract.target);
    }else{
      const target=contract.baseline+contract.target;
      if(contract.stat==='totalIncome')game.totalIncome=Math.max(game.totalIncome,target);
      else game.stats[contract.stat]=Math.max(game.stats[contract.stat]||0,target);
    }
  }
  game.retention.modal=true;persistProgress();
}
function qaCompleteLaunchSeason(){
  qaUnlock();
  game.task.index=CFG.tasks.length;
  game.stats.bestCombo=Math.max(game.stats.bestCombo,9);
  game.stats.perfectHams=Math.max(game.stats.perfectHams,1);
  game.totalIncome=Math.max(game.totalIncome,game.goal);
  checkChapterRewards();checkRankRewards();completeSeason();
}

function qaUnlock(){
  game.totalIncome=Math.max(game.totalIncome,2300);for(const id of ['packing','cheese','spice','export','giant','logistics','ham'])unlockProgressRegion(id);persistProgress();
}

window.addEventListener('keydown',event=>{
  const key=event.key.toLowerCase();
  if(key==='b'){game.debug=!game.debug;return;}
  if(key==='c'){
    game.settings.closeCamera=!game.settings.closeCamera;
    setResumeNotice(game.settings.closeCamera?'高清近景镜头已开启':'已恢复标准镜头');
    persistProgress();return;
  }
  if(key==='o'){openCommercialModal('operations');return;}
  if(key==='g'&&game.regions.giant){game.giant.helpOpen=true;return;}
  if(key==='l'&&game.regions.logistics){game.logistics.helpOpen=true;return;}
  if(key==='h'&&game.regions.ham){game.ham.helpOpen=true;return;}
  if(key==='t'){toggleQa();return;}
  if(game.qa&&key>='1'&&key<='8'){qaTeleport(Number(key)-1);return;}
  if(game.qa&&key==='u'){qaUnlock();return;}
  if(game.qa&&key==='m'){qaShowcaseMontage();return;}
  if(game.qa&&key==='r'){toggleQaStabilityStress();return;}
  if(game.qa&&key==='k'){qaCompleteDailyContracts();return;}
  if(game.qa&&key==='y'){qaCompleteLaunchSeason();return;}
  if(key==='escape'||key==='p'){
    if(game.mode==='play'){persistProgress();setMode('pause');}
    else if(game.mode==='pause')setMode('play');
    return;
  }
  game.keys[key]=true;
  if((key===' '||key==='enter')&&game.mode==='start')resetGame(false);
});
window.addEventListener('keyup',event=>game.keys[event.key.toLowerCase()]=false);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    game.release.backgroundAt=Date.now();
    game.joy.active=false;game.joy.pointerId=null;
    if(game.mode==='play'){persistProgress();setMode('pause');}
    try{game.audio?.suspend?.();}catch{}
  }else{
    const elapsed=game.release.backgroundAt?Math.max(0,Math.floor((Date.now()-game.release.backgroundAt)/1000)):0;
    if(elapsed>=CFG.release.resume.backgroundPauseThresholdSeconds){
      setResumeNotice(`已安全恢复 · 后台 ${elapsed} 秒`,4);
    }
    if(elapsed>=CFG.release.resume.longBackgroundSeconds){
      game.commercial.offline=calculateOffline(Object.assign(progressSnapshot(),{lastActiveAt:game.release.backgroundAt}));
    }
    game.release.backgroundAt=0;
  }
  game.lastTime=performance.now();game.accumulator=0;
});
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();game.installPrompt=event;});
window.addEventListener('error',event=>captureRuntimeError(event.error||event.message));
window.addEventListener('unhandledrejection',event=>captureRuntimeError(event.reason||'Promise rejected'));
window.addEventListener('beforeunload',persistProgress);
})();
