window.V14=window.V14||{};
V14.LiveOpsManager=class LiveOpsManager{
  constructor(config){this.config=config||{};}
  now(){return new Date(Date.now()+(this.config.serverTimeOffsetMinutes||0)*60000);}
  activeAnnouncement(){
    const item=this.config.announcement;if(!item)return null;
    const now=this.now().getTime();
    return now>=Date.parse(item.startAt)&&now<=Date.parse(item.endAt)?item:null;
  }
  activeEvents(){
    const weekday=this.now().getUTCDay();
    return(this.config.events||[]).filter(event=>event.enabled&&(!event.weekdays||event.weekdays.includes(weekday)));
  }
  incomeMultiplier(){
    return this.activeEvents().filter(event=>event.type==='income_multiplier').reduce((v,e)=>v*(e.multiplier||1),1);
  }
  productBonus(productId){
    return this.activeEvents().filter(event=>event.type==='product_bonus'&&event.product===productId).reduce((v,e)=>v+(e.bonus||0),0);
  }
};
