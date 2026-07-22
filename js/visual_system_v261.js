(() => {
'use strict';
const V = {
  cfg:null, assets:null, canvas:null, time:0, footprints:[], snow:[], audioReady:false, ambient:null, chime:null,
  glCanvas:null, gl:null, program:null, texture:null, uniforms:null,
  lastFootprint:0, webglActive:false, contextLost:false, textureReady:false,
  consecutiveGlErrors:0, glFrameCounter:0, renderScale:1,
  init(canvas, assets, cfg){
    this.canvas=canvas;this.assets=assets;this.cfg=cfg||{stage:20};this.time=0;
    this.seedSnow();
    if(this.cfg.stage>=21&&this.cfg.webgl?.enabled!==false)this.setupWebGL();
    if(this.cfg.stage>=24)this.setupAudio();
    canvas.addEventListener('pointerdown',()=>this.activateAudio(),{passive:true});
  },
  seedSnow(){
    this.snow=[];const count=this.cfg?.weather?.snowCount||0;
    for(let i=0;i<count;i++)this.snow.push({x:Math.random()*720,y:Math.random()*1280,s:8+Math.random()*20,v:18+Math.random()*42,a:.25+Math.random()*.65,phase:Math.random()*6.28});
  },
  setupAudio(){
    try{
      this.ambient=new Audio('assets/audio/factory_ambient_v24.wav');this.ambient.loop=true;this.ambient.volume=.0;this.ambient.preload='auto';
      this.chime=new Audio('assets/audio/reward_chime_v24.wav');this.chime.volume=.22;this.chime.preload='auto';
    }catch{}
  },
  activateAudio(){
    if(this.audioReady||!this.ambient)return;this.audioReady=true;
    this.ambient.play().catch(()=>{});
  },
  chooseRenderScale(){
    const cfg=this.cfg.webgl||{};
    const memory=Number(navigator.deviceMemory||0);
    const cores=Number(navigator.hardwareConcurrency||0);
    const dpr=Math.max(1,Math.min(3,window.devicePixelRatio||1));

    let scale=1.5; // 1080×1920: full-HD portrait ceiling.
    if((memory&&memory<=4)||(cores&&cores<=4))scale=1.0;
    else if((memory&&memory<=6)||(cores&&cores<=6)||dpr<1.5)scale=1.25;

    const requested=Number(cfg.renderScale||scale);
    const maximum=Math.min(1.5,Number(cfg.maximumDeviceScale||1.5));
    scale=Math.min(scale,requested,maximum);

    // Hard pixel budget prevents oversized framebuffers on narrow/old devices.
    const maxPixels=2073600;
    const pixels=this.canvas.width*this.canvas.height*scale*scale;
    if(pixels>maxPixels)scale=Math.sqrt(maxPixels/(this.canvas.width*this.canvas.height));

    return Math.max(1,Math.min(1.5,scale));
  },

  createWebGLResources(){
    const gl=this.gl;
    if(!gl)throw new Error('WebGL context unavailable');

    const vs=`attribute vec2 a_pos;varying vec2 v_uv;void main(){
      v_uv=(a_pos+1.0)*0.5;gl_Position=vec4(a_pos,0.0,1.0);
    }`;
    const fs=`precision highp float;
    uniform sampler2D u_tex;
    uniform vec2 u_texel;
    uniform float u_time;
    uniform float u_night;
    uniform float u_exposure;
    uniform float u_contrast;
    uniform float u_saturation;
    uniform float u_warmth;
    uniform float u_blackPoint;
    uniform float u_sharpen;
    uniform float u_clarity;
    uniform float u_vignette;
    uniform float u_grain;
    varying vec2 v_uv;

    float luminance(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
    void main(){
      vec2 uv=vec2(v_uv.x,1.0-v_uv.y);
      vec3 center=texture2D(u_tex,uv).rgb;
      vec3 north=texture2D(u_tex,uv+vec2(0.0,u_texel.y)).rgb;
      vec3 south=texture2D(u_tex,uv-vec2(0.0,u_texel.y)).rgb;
      vec3 east=texture2D(u_tex,uv+vec2(u_texel.x,0.0)).rgb;
      vec3 west=texture2D(u_tex,uv-vec2(u_texel.x,0.0)).rgb;
      vec3 average=(north+south+east+west)*.25;

      vec3 color=center+(center-average)*u_sharpen;
      float luma=luminance(color);
      color=mix(vec3(luma),color,u_saturation);
      color=(color-.5)*u_contrast+.5;
      color*=u_exposure;
      color.r+=u_warmth*.052;
      color.g+=u_warmth*.018;
      color.b-=u_warmth*.034;
      color=mix(color,color*vec3(.99,.985,1.015),u_night*.08);

      float local=luminance(average);
      color+=(luma-local)*u_clarity;
      color=max(color-vec3(u_blackPoint),vec3(0.0))/max(.001,1.0-u_blackPoint);

      float distanceFromCenter=distance(v_uv,vec2(.5));
      color*=1.0-u_vignette*smoothstep(.36,.79,distanceFromCenter);

      float grain=fract(sin(dot(v_uv*vec2(121.7,247.1)+u_time,vec2(12.9898,78.233)))*43758.5453);
      color+=(grain-.5)*u_grain;
      gl_FragColor=vec4(clamp(color,0.0,1.0),1.0);
    }`;

    const compile=(type,source)=>{
      const shader=gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
        const message=gl.getShaderInfoLog(shader)||'shader compile failed';
        gl.deleteShader(shader);
        throw new Error(message);
      }
      return shader;
    };

    const vertex=compile(gl.VERTEX_SHADER,vs);
    const fragment=compile(gl.FRAGMENT_SHADER,fs);
    const program=gl.createProgram();
    gl.attachShader(program,vertex);
    gl.attachShader(program,fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
      throw new Error(gl.getProgramInfoLog(program)||'program link failed');
    }

    gl.useProgram(program);

    const buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),
      gl.STATIC_DRAW
    );
    const position=gl.getAttribLocation(program,'a_pos');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);

    const texture=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);

    // Allocate once. Per-frame updates use texSubImage2D without reallocating GPU memory.
    gl.texImage2D(
      gl.TEXTURE_2D,0,gl.RGBA,
      this.canvas.width,this.canvas.height,0,
      gl.RGBA,gl.UNSIGNED_BYTE,null
    );

    const names=[
      'u_tex','u_texel','u_time','u_night','u_exposure','u_contrast',
      'u_saturation','u_warmth','u_blackPoint','u_sharpen','u_clarity',
      'u_vignette','u_grain'
    ];
    const uniforms={};
    for(const name of names)uniforms[name]=gl.getUniformLocation(program,name);

    this.program=program;
    this.texture=texture;
    this.uniforms=uniforms;
    this.textureReady=true;
    this.consecutiveGlErrors=0;
  },

  fallbackWebGL(reason='WebGL fallback'){
    this.webglActive=false;
    this.contextLost=true;
    this.textureReady=false;
    this.webglError=String(reason);
    if(this.glCanvas){
      this.glCanvas.style.display='none';
      this.glCanvas.style.visibility='hidden';
    }
  },

  setupWebGL(){
    try{
      const app=document.getElementById('app');
      app.style.position='relative';

      const c=document.createElement('canvas');
      const renderScale=this.chooseRenderScale();
      c.width=Math.round(this.canvas.width*renderScale);
      c.height=Math.round(this.canvas.height*renderScale);
      c.dataset.renderScale=String(renderScale);
      c.id='visual-postprocess';

      Object.assign(c.style,{
        position:'absolute',
        pointerEvents:'none',
        zIndex:'2',
        opacity:'1',
        mixBlendMode:'normal',
        imageRendering:'auto',
        visibility:'hidden',
        display:'block'
      });

      app.appendChild(c);
      window.V261Viewport?.registerOverlay(c);

      const gl=c.getContext('webgl',{
        alpha:false,
        antialias:false,
        preserveDrawingBuffer:false,
        premultipliedAlpha:false,
        powerPreference:'high-performance',
        failIfMajorPerformanceCaveat:false
      });
      if(!gl)throw new Error('WebGL unavailable');

      this.glCanvas=c;
      this.gl=gl;
      this.renderScale=renderScale;

      c.addEventListener('webglcontextlost',(event)=>{
        event.preventDefault();
        this.fallbackWebGL('WebGL context lost');
      },false);

      c.addEventListener('webglcontextrestored',()=>{
        try{
          this.contextLost=false;
          this.createWebGLResources();
          this.webglActive=true;
          window.V261Viewport?.fit(true);
        }catch(error){
          this.fallbackWebGL(error?.message||error);
        }
      },false);

      this.createWebGLResources();
      this.contextLost=false;
      this.webglActive=true;
    }catch(error){
      this.fallbackWebGL(error?.message||error);
    }
  },

  update(dt,game){
    this.time+=dt;if(!this.cfg)return;
    if(this.cfg.stage>=22&&game?.player?.moving){
      this.lastFootprint-=dt; if(this.lastFootprint<=0){this.lastFootprint=.18;this.footprints.push({x:game.player.x,y:game.player.y+8,a:Math.atan2(game.player.vy,game.player.vx),life:8,side:this.footprints.length%2});if(this.footprints.length>45)this.footprints.shift();}
    }
    for(const f of this.footprints)f.life-=dt;this.footprints=this.footprints.filter(f=>f.life>0);
    if(this.cfg.stage>=23){for(const s of this.snow){s.y+=s.v*dt;s.x+=Math.sin(this.time*.7+s.phase)*7*dt;if(s.y>1300){s.y=-30;s.x=Math.random()*720;}}}
    if(this.ambient&&this.audioReady){const target=game?.muted?0:(game?.mode==='play'?(this.cfg.audio?.ambientVolume||.12):.035);this.ambient.volume+=(target-this.ambient.volume)*Math.min(1,dt*2.5);}
  },
  worldToScreen(x,y,camX,camY,zoom){return{x:(x-camX)*zoom+360,y:(y-camY)*zoom+640};},
  drawWorldDecor(ctx,game,camX,camY,zoom){
    if(!this.cfg)return;
    if(this.cfg.stage>=21&&this.assets.snowSurfaceV21){ctx.save();ctx.globalAlpha=.16;ctx.globalCompositeOperation='screen';const pat=ctx.createPattern(this.assets.snowSurfaceV21,'repeat');ctx.fillStyle=pat;ctx.translate((-camX*zoom)%512,(-camY*zoom)%512);ctx.fillRect(-512,-512,1744,2304);ctx.restore();}
    if(this.cfg.stage>=22&&this.assets.footprintsV22){ctx.save();for(const f of this.footprints){const p=this.worldToScreen(f.x,f.y,camX,camY,zoom);ctx.save();ctx.globalAlpha=Math.min(.32,f.life/8*.32);ctx.translate(p.x,p.y);ctx.rotate(f.a+Math.PI/2);ctx.drawImage(this.assets.footprintsV22,f.side*80,0,80,80,-22*zoom,-16*zoom,44*zoom,44*zoom);ctx.restore();}ctx.restore();}
    if(this.cfg.stage>=23&&this.assets.factoryPropsV23){for(const prop of this.cfg.props||[]){if(prop.layer==='front')continue;const p=this.worldToScreen(prop.x,prop.y,camX,camY,zoom);if(p.x<-180||p.x>900||p.y<-180||p.y>1460)continue;const s=(prop.scale||1)*zoom;ctx.drawImage(this.assets.factoryPropsV23,prop.frame*180,0,180,180,p.x-90*s,p.y-150*s,180*s,180*s);}}
    if(this.cfg.stage>=23){const phase=(this.time%(this.cfg.dayCycleSeconds||180))/(this.cfg.dayCycleSeconds||180);const night=Math.max(0,Math.sin((phase-.52)*Math.PI*2)*.5+.5);if(night>.15){ctx.save();ctx.globalCompositeOperation='screen';for(const l of this.cfg.lights||[]){const p=this.worldToScreen(l.x,l.y,camX,camY,zoom),r=(l.radius||150)*zoom;const g=ctx.createRadialGradient(p.x,p.y,3,p.x,p.y,r);g.addColorStop(0,`rgba(255,201,96,${.32*night})`);g.addColorStop(1,'rgba(255,160,45,0)');ctx.fillStyle=g;ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill();}ctx.restore();}}
  },
  beforeMachine(ctx,type,machine,screen,scale,game){
    if(this.cfg.stage<26){
      if(this.cfg.stage>=21&&this.assets.softShadowV21){
        ctx.save();ctx.globalAlpha=.34;
        ctx.drawImage(this.assets.softShadowV21,screen.x-130*scale,screen.y-44*scale,260*scale,110*scale);
        ctx.restore();
      }
      return;
    }
    const shadow=this.cfg.shadows||{};
    const bodyWidth=Math.max(190,Math.min(450,(machine.w||300)*.64))*scale;
    const projectedHeight=bodyWidth*.43;
    if(this.assets.projectedShadowV26){
      ctx.save();ctx.globalAlpha=shadow.projectedAlpha??.24;
      ctx.drawImage(
        this.assets.projectedShadowV26,
        screen.x-bodyWidth*.35+(shadow.directionX||34)*scale,
        screen.y-projectedHeight*.42+(shadow.directionY||18)*scale,
        bodyWidth,projectedHeight
      );
      ctx.restore();
    }
    if(this.assets.contactShadowV26){
      const contactWidth=Math.max(175,Math.min(410,(machine.w||300)*.57))*scale;
      ctx.save();ctx.globalAlpha=shadow.contactAlpha??.54;
      ctx.drawImage(
        this.assets.contactShadowV26,
        screen.x-contactWidth*.5,screen.y-contactWidth*.115,
        contactWidth,contactWidth*.5
      );
      ctx.restore();
    }
  },
  afterMachine(ctx,type,machine,screen,scale,game){
    if(this.cfg.stage<23)return;const active=(type==='oven'&&game.ovenQueue>0)||(type==='slicer'&&game.raw>0)||(type==='giantSlicer'&&game.giant.state!=='empty')||(type==='hamWrapper'&&game.ham.state!=='empty')||(type==='beltRouter'&&game.regions.logistics);
    if(active&&this.assets.steamSheetV23&&['oven','cheeseMixer','spiceMixer','hamWrapper'].includes(type)){const frame=Math.floor(this.time*8)%12;ctx.save();ctx.globalAlpha=.52;ctx.drawImage(this.assets.steamSheetV23,frame*180,0,180,220,screen.x-70*scale,screen.y-330*scale,140*scale,170*scale);ctx.restore();}
    if(active&&this.assets.lightBloomV21){const idx=type==='hamWrapper'?2:type==='oven'?1:0;ctx.save();ctx.globalCompositeOperation='screen';ctx.globalAlpha=.12+.035*Math.sin(this.time*5);ctx.drawImage(this.assets.lightBloomV21,idx*256,0,256,256,screen.x-100*scale,screen.y-180*scale,200*scale,200*scale);ctx.restore();}
    if(this.cfg.stage>=26&&this.assets.materialRimV26){
      const level=typeof machineVisualLevel==='function'?machineVisualLevel(type):0;
      const rimSize=(178+Math.min(5,level)*10)*scale;
      ctx.save();ctx.globalCompositeOperation='screen';ctx.globalAlpha=.075+(active?.025:0);
      ctx.drawImage(this.assets.materialRimV26,screen.x-rimSize*.5,screen.y-rimSize*.78,rimSize,rimSize);
      ctx.restore();
    }
  },
  characterLean(actor){if(this.cfg.stage<22)return 0;const speed=Math.hypot(actor.vx||0,actor.vy||0);return Math.max(-.055,Math.min(.055,(actor.vx||0)/5200))*Math.min(1,speed/180);},
  beforeCharacter(ctx,screen,zoom,kind,actor){
    if(this.cfg.stage<26){
      if(this.cfg.stage>=21&&this.assets.softShadowV21){
        const width=kind==='player'?105:82;ctx.save();ctx.globalAlpha=kind==='player'?.38:.28;
        ctx.drawImage(this.assets.softShadowV21,screen.x-width*.5*zoom,screen.y-28*zoom,width*zoom,54*zoom);ctx.restore();
      }
      return;
    }
    const shadow=this.cfg.shadows||{};
    const width=(kind==='player'?112:88)*zoom;
    if(this.assets.projectedShadowV26){
      ctx.save();ctx.globalAlpha=kind==='player'?(shadow.characterProjectedAlpha??.20):.15;
      ctx.drawImage(
        this.assets.projectedShadowV26,
        screen.x-width*.16+(shadow.directionX||34)*zoom,
        screen.y-width*.52+(shadow.directionY||18)*zoom,
        width*1.18,width*.69
      );
      ctx.restore();
    }
    if(this.assets.contactShadowV26){
      ctx.save();ctx.globalAlpha=kind==='player'?(shadow.characterContactAlpha??.48):.36;
      ctx.drawImage(this.assets.contactShadowV26,screen.x-width*.5,screen.y-width*.14,width,width*.5);
      ctx.restore();
    }
  },
  afterCharacter(ctx,screen,zoom,kind,actor){
    if(this.cfg.stage<22||!this.assets.winterAccessoriesV22)return;const frame=kind==='player'?0:((actor.kind||0)+1)%8;const y=kind==='player'?screen.y-196*zoom:screen.y-184*zoom;const s=(kind==='player'?.62:.54)*zoom;ctx.save();ctx.globalAlpha=1;ctx.drawImage(this.assets.winterAccessoriesV22,frame*120,0,120,100,screen.x-60*s,y-28*s,120*s,100*s);ctx.restore();
  },
  drawWorldFront(ctx,game,camX,camY,zoom){
    if(this.cfg.stage>=23&&this.assets.factoryPropsV23){for(const prop of this.cfg.props||[]){if(prop.layer!=='front')continue;const p=this.worldToScreen(prop.x,prop.y,camX,camY,zoom);if(p.x<-200||p.x>920||p.y<-200||p.y>1500)continue;const s=(prop.scale||1)*zoom;ctx.drawImage(this.assets.factoryPropsV23,prop.frame*180,0,180,180,p.x-90*s,p.y-155*s,180*s,180*s);}}
    if(this.cfg.stage>=23&&this.assets.snowFlakesV23&&!game.settings?.batterySaver){ctx.save();for(let i=0;i<this.snow.length;i++){const s=this.snow[i],frame=i%4,sz=s.s*(this.cfg.weather?.intensity||1);ctx.globalAlpha=s.a;ctx.drawImage(this.assets.snowFlakesV23,frame*64,0,64,64,s.x-sz/2,s.y-sz/2,sz,sz);}ctx.restore();}
  },
  drawUIChrome(ctx,game){
    if(this.cfg.stage<24)return;if(this.assets.uiChromeV24){ctx.save();ctx.globalAlpha=.72;ctx.drawImage(this.assets.uiChromeV24,0,0,720,1280);ctx.restore();}
    if(game.retention?.banner&&this.assets.rewardBurstV24){const frame=Math.floor(this.time*10)%8;ctx.save();ctx.globalCompositeOperation='screen';ctx.globalAlpha=.35;ctx.drawImage(this.assets.rewardBurstV24,frame*320,0,320,320,200,140,320,320);ctx.restore();}
    if(this.cfg.stage>=25&&this.assets.launchLogoV25&&game.mode==='start'){ctx.save();ctx.globalAlpha=.92;ctx.drawImage(this.assets.launchLogoV25,85,190,550,231);ctx.restore();}
  },
  endFrame(game){
    if(!this.glCanvas)return;

    const enabled=
      this.webglActive &&
      !this.contextLost &&
      this.textureReady &&
      !game.release?.safeMode &&
      !game.settings?.batterySaver &&
      game.settings?.quality!=='low' &&
      !document.hidden;

    if(!enabled){
      this.glCanvas.style.display='none';
      this.glCanvas.style.visibility='hidden';
      return;
    }

    const gl=this.gl;
    if(!gl||gl.isContextLost?.()){
      this.fallbackWebGL('WebGL context unavailable');
      return;
    }

    try{
      this.glCanvas.style.display='block';
      window.V261Viewport?.fit();

      gl.viewport(0,0,this.glCanvas.width,this.glCanvas.height);
      gl.useProgram(this.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,this.texture);

      // Update existing texture storage. This avoids a new allocation every frame.
      gl.texSubImage2D(
        gl.TEXTURE_2D,0,0,0,
        gl.RGBA,gl.UNSIGNED_BYTE,this.canvas
      );

      const phase=(this.time%(this.cfg.dayCycleSeconds||180))/(this.cfg.dayCycleSeconds||180);
      const night=this.cfg.stage>=23
        ?Math.max(0,Math.sin((phase-.52)*Math.PI*2)*.5+.5)
        :0;
      const webgl=this.cfg.webgl||{};
      const u=this.uniforms;

      gl.uniform1i(u.u_tex,0);
      gl.uniform2f(u.u_texel,1/this.canvas.width,1/this.canvas.height);
      gl.uniform1f(u.u_time,this.time);
      gl.uniform1f(u.u_night,night);
      gl.uniform1f(u.u_exposure,webgl.exposure||1);
      gl.uniform1f(u.u_contrast,webgl.contrast||1);
      gl.uniform1f(u.u_saturation,webgl.saturation||1);
      gl.uniform1f(u.u_warmth,webgl.warmth||0);
      gl.uniform1f(u.u_blackPoint,webgl.blackPoint||0);
      gl.uniform1f(u.u_sharpen,webgl.sharpen||0);
      gl.uniform1f(u.u_clarity,webgl.clarity||0);
      gl.uniform1f(u.u_vignette,webgl.vignette||0);
      gl.uniform1f(u.u_grain,webgl.grain||0);
      gl.drawArrays(gl.TRIANGLES,0,6);

      this.glFrameCounter++;
      if(this.glFrameCounter%180===0){
        const error=gl.getError();
        if(error!==gl.NO_ERROR)throw new Error(`WebGL error ${error}`);
      }

      this.consecutiveGlErrors=0;
      this.glCanvas.style.visibility='visible';
    }catch(error){
      this.consecutiveGlErrors++;
      this.glCanvas.style.visibility='hidden';
      if(this.consecutiveGlErrors>=2){
        this.fallbackWebGL(error?.message||error);
        if(game.release){
          game.release.lastHealthMessage='高清后处理已安全回退，游戏仍可继续';
        }
      }
    }
  }
};
window.V25Visual=V;window.V26Visual=V;window.V261Visual=V;
})();
