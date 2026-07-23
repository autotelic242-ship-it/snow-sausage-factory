window.V13=window.V13||{};
V13.Analytics=class Analytics{
  constructor(key,maxEvents=500){this.key=key;this.maxEvents=maxEvents;}
  read(){try{return JSON.parse(localStorage.getItem(this.key)||'[]')}catch{return[]}}
  track(name,properties={}){
    const events=this.read();events.push({name,properties,time:Date.now()});
    while(events.length>this.maxEvents)events.shift();
    try{localStorage.setItem(this.key,JSON.stringify(events))}catch{}
  }
  summary(){const result={total:0,events:{},firstAt:null,lastAt:null};for(const event of this.read()){
    result.total++;result.events[event.name]=(result.events[event.name]||0)+1;
    result.firstAt=result.firstAt===null?event.time:Math.min(result.firstAt,event.time);
    result.lastAt=result.lastAt===null?event.time:Math.max(result.lastAt,event.time);
  }return result;}
  clear(){try{localStorage.removeItem(this.key)}catch{}}
};
