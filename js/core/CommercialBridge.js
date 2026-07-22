window.V13=window.V13||{};
V13.CommercialBridge=class CommercialBridge{
  constructor(config,analytics){this.config=config;this.analytics=analytics;}
  async showRewarded(placement){
    this.analytics?.track('rewarded_request',{placement});
    try{
      if(window.GamePlatformSDK?.showRewarded){
        const result=await window.GamePlatformSDK.showRewarded(placement);
        const completed=!!(result?.completed??result===true);
        this.analytics?.track(completed?'rewarded_complete':'rewarded_cancel',{placement,provider:'platform'});
        return{completed,simulated:false};
      }
      await new Promise(resolve=>setTimeout(resolve,850));
      this.analytics?.track('rewarded_complete',{placement,provider:'simulator'});
      return{completed:true,simulated:true};
    }catch(error){this.analytics?.track('rewarded_error',{placement,message:String(error)});return{completed:false,error};}
  }
  async checkVersion(current){
    try{const response=await fetch(`version.json?t=${Date.now()}`,{cache:'no-store'});const data=await response.json();return{...data,updateAvailable:data.version!==current};}
    catch{return{version:current,updateAvailable:false,offline:true};}
  }
};
