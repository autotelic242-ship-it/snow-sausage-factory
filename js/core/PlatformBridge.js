window.V14=window.V14||{};
V14.PlatformBridge=class PlatformBridge{
  constructor(config){this.config=config||{};this.channel=this.detectChannel();}
  detectChannel(){
    if(window.wx&&typeof window.wx.getSystemInfoSync==='function')return'wechat';
    if(window.AndroidGameBridge)return'android_webview';
    const value=new URLSearchParams(location.search).get('channel');
    return this.config.supported?.includes(value)?value:(this.config.default||'web');
  }
  capability(name){return!!this.config[this.channel]?.[name];}
  guestId(){
    try{
      let id=localStorage.getItem('snowFactoryGuestId');
      if(!id){
        id='guest_'+Math.random().toString(36).slice(2)+Date.now().toString(36);
        localStorage.setItem('snowFactoryGuestId',id);
      }
      return id;
    }catch{
      if(!this._memoryGuestId)this._memoryGuestId='guest_'+Math.random().toString(36).slice(2)+Date.now().toString(36);
      return this._memoryGuestId;
    }
  }
  async login(){
    if(this.channel==='wechat'&&window.wx?.login)return new Promise((resolve,reject)=>window.wx.login({success:resolve,fail:reject}));
    if(this.channel==='android_webview'&&window.AndroidGameBridge?.login){
      try{return JSON.parse(window.AndroidGameBridge.login());}catch{}
    }
    return{channel:this.channel,guest:true,userId:this.guestId()};
  }
  async cloudSave(payload){
    if(!this.capability('cloudSave'))return{ok:false,reason:'unsupported'};
    if(this.channel==='wechat'&&window.wx?.setUserCloudStorage){
      return new Promise(resolve=>window.wx.setUserCloudStorage({
        KVDataList:[{key:'save',value:JSON.stringify(payload)}],
        success:()=>resolve({ok:true}),fail:error=>resolve({ok:false,error})
      }));
    }
    if(this.channel==='android_webview'&&window.AndroidGameBridge?.cloudSave){
      try{return JSON.parse(window.AndroidGameBridge.cloudSave(JSON.stringify(payload)));}catch{}
    }
    return{ok:false,reason:'bridge_missing'};
  }
  async share(data){
    if(this.channel==='wechat'&&window.wx?.shareAppMessage){
      window.wx.shareAppMessage({title:data.title,imageUrl:data.imageUrl,query:data.query||''});return{ok:true};
    }
    if(navigator.share){
      try{await navigator.share({title:data.title,text:data.text,url:location.href});return{ok:true};}catch(error){return{ok:false,error};}
    }
    try{await navigator.clipboard.writeText(location.href);return{ok:true,copied:true};}catch{return{ok:false};}
  }
  async purchase(product){
    if(!this.capability('payments'))return{ok:false,sandbox:true,reason:'unsupported'};
    if(this.channel==='android_webview'&&window.AndroidGameBridge?.purchase){
      try{return JSON.parse(window.AndroidGameBridge.purchase(JSON.stringify(product)));}catch{}
    }
    return{ok:false,sandbox:true,reason:'sdk_not_connected'};
  }
  track(name,payload={}){
    const event={name,payload,channel:this.channel,at:Date.now()};
    try{
      const events=JSON.parse(localStorage.getItem('snowFactoryV14Events')||'[]');
      events.push(event);localStorage.setItem('snowFactoryV14Events',JSON.stringify(events.slice(-1000)));
    }catch{}
    try{window.GameAnalytics?.track?.(name,payload);}catch{}
    try{window.AndroidGameBridge?.track?.(JSON.stringify(event));}catch{}
  }
};
