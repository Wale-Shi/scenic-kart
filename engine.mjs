import {randomUUID} from 'node:crypto';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const idle=()=>({throttle:0,steer:0,drift:false,use:false});
export function createRace(catalog){
 const tracks=catalog.tracks??{wuzhen:catalog};
 let trackId=catalog.default??'wuzhen', track, length, segments;
 function load(id){
 trackId=id;track=tracks[id];
 const pts=track.points; length=0;
 segments=pts.map(([x,y],i)=>{let [u,v]=pts[(i+1)%pts.length],dx=u-x,dy=v-y,d=Math.hypot(dx,dy);let s={x,y,dx,dy,d,p:length};length+=d;return s}).filter(s=>s.d>0);
 }
 load(trackId);
 const ring=n=>((n%length)+length)%length, delta=(a,b)=>ring(a-b+length/2)-length/2;
 const locate=(p,off=0)=>{p=ring(p);let s=segments.find(s=>s.p+s.d>p)||segments.at(-1), q=(p-s.p)/s.d;return {x:s.x+s.dx*q-s.dy/s.d*off,y:s.y+s.dy*q+s.dx/s.d*off,a:Math.atan2(s.dy,s.dx)}};
 const nearest=(x,y)=>{let best={d:Infinity};for(const s of segments){let t=clamp(((x-s.x)*s.dx+(y-s.y)*s.dy)/(s.d*s.d),0,1),u=s.x+t*s.dx,v=s.y+t*s.dy,d=(x-u)**2+(y-v)**2;if(d<best.d)best={x:u,y:v,d,p:ring(s.p+s.d*t)}}return best};
 const players=new Map(), tokens=new Map(), boxes=[], hazards=[];
 let phase='lobby',mode='race',host=null,clock=0,countdown=0,deadline=0;
 const spawn=(p,i)=>{Object.assign(p,locate(-30-Math.floor(i/2)*32,(i%2?1:-1)*20),{v:0,lap:0,item:null,drifting:false,boost:0,charge:0,shield:0,hit:0,finished:false,time:null,progress:-30-Math.floor(i/2)*32,pr:ring(-30-Math.floor(i/2)*32),checkpoint:0,input:idle(),fresh:0,using:false});p.pr=nearest(p.x,p.y).p;p.progress=delta(p.pr,0);};
 function join(name,skin){if(!['lobby','results'].includes(phase))throw new Error('比赛进行中');if(players.size>=8)throw new Error('房间已满');let id=randomUUID(),token=randomUUID();
 const p={id,name:(typeof name==='string'?name.trim().replace(/[\u0000-\u001f\u007f]/g,'').slice(0,16):'')||'车手',skin:(typeof skin==='string'?skin.replace(/[^a-zA-Z0-9_-]/g,'').slice(0,24):Number.isInteger(skin)?skin:0),seen:Date.now(),token};spawn(p,players.size);players.set(id,p);tokens.set(token,p);host??=id;return {id,token};}
 function leave(p){players.delete(p.id);tokens.delete(p.token);if(host===p.id)host=players.keys().next().value??null;if(!players.size){phase='lobby';countdown=clock=0;hazards.length=boxes.length=0;}}
 function start(p,m,id=trackId){if(host!==p.id)throw new Error('只有房主可以开赛');if(!['lobby','results'].includes(phase))throw new Error('比赛已经开始');if(!['race','items'].includes(m))throw new Error('无效模式');if(typeof id!=='string'||!Object.hasOwn(tracks,id))throw new Error('无效赛道');load(id);mode=m;phase='countdown';countdown=3;clock=deadline=0;boxes.length=hazards.length=0;[...players.values()].forEach(spawn);if(mode==='items')for(let i=1;i<=4;i++)for(const o of [-32,0,32])boxes.push({...locate(length*i/5,o),cool:0});}
 function input(p,i){const axis=n=>typeof n==='number'&&Number.isFinite(n)?clamp(n,-1,1):0;p.input={throttle:axis(i.throttle),steer:axis(i.steer),drift:i.drift===true,use:i.use===true};p.fresh=Date.now();}
 function step(dt=1/60){
 const now=Date.now();for(const p of players.values())if(now-p.seen>25_000)leave(p);
 if(phase==='countdown'){countdown-=dt;if(countdown<=1e-7){phase='race';countdown=0;}return}if(phase!=='race')return;
 clock+=dt;for(const b of boxes)b.cool=Math.max(0,b.cool-dt);for(let i=hazards.length-1;i>=0;i--)if((hazards[i].ttl-=dt)<=0)hazards.splice(i,1);
 for(const p of players.values()){if(p.finished)continue;
 let i=now-p.fresh<900?p.input:idle();
 p.boost=Math.max(0,p.boost-dt);p.shield=Math.max(0,p.shield-dt);p.hit=Math.max(0,p.hit-dt);
 if(i.use&&!p.using&&p.item){if(p.item==='boost')p.boost=1.65;if(p.item==='shield')p.shield=4;if(p.item==='peel'){hazards.push({x:p.x-Math.cos(p.a)*28,y:p.y-Math.sin(p.a)*28,owner:p.id,ttl:20});if(hazards.length>40)hazards.shift()}p.item=null}p.using=i.use;
 let drift=i.drift&&Math.abs(i.steer)>.14&&p.v>76;
 if(drift)p.charge+=dt;else if(p.drifting){if(p.charge>=.53)p.boost=Math.max(p.boost,Math.min(1.05,.35+p.charge*.4));p.charge=0}
 p.drifting=drift; const off=nearest(p.x,p.y).d>(track.road*.44)**2;
 const lim=p.hit?90:off?105:p.boost?395:275;
 p.v=clamp(p.v+(i.throttle>0?i.throttle*(p.boost?540:315):i.throttle<0?i.throttle*(p.v>0?570:175):0)*dt,-72,Math.max(lim,p.v-350*dt));
 p.v*=Math.pow(i.throttle===0?.24:off?.68:.94,dt);
 p.a=(p.a+i.steer*(drift?2.6:2.14)*clamp(Math.abs(p.v)/95,0,1)*(p.v<0?-1:1)*dt)%(Math.PI*2);
 const a=p.a-(drift?i.steer*.32:0);p.x+=Math.cos(a)*p.v*dt;p.y+=Math.sin(a)*p.v*dt;
 const n=nearest(p.x,p.y),wall=track.road*.5-10;
 if(n.d>wall*wall){const f=wall/Math.sqrt(n.d);p.x=n.x+(p.x-n.x)*f;p.y=n.y+(p.y-n.y)*f;p.v*=.82;}
 let d=delta(n.p,p.pr);p.pr=n.p;if(Math.abs(d)<Math.max(30,Math.abs(p.v)*dt*5))p.progress+=d;
 // Continuous directed progress prevents reverse crossings and validates each quarter.
 const threshold=(p.lap+(p.checkpoint+1)/4)*length;
 if(p.progress+1e-7>=threshold){p.checkpoint++;if(p.checkpoint===4){p.checkpoint=0;p.lap++;if(p.lap>=track.laps){p.finished=true;p.time=clock;p.v=0;deadline ||= clock+30;}}}
 if(mode==='items'){
 if(!p.item)for(const b of boxes)if(!b.cool&&Math.hypot(p.x-b.x,p.y-b.y)<23){p.item=['boost','peel','shield'][Math.floor(Math.random()*3)];b.cool=4;break;}
 for(let h=hazards.length-1;h>=0;h--){let z=hazards[h];if((z.owner!==p.id||z.ttl<18.7)&&Math.hypot(p.x-z.x,p.y-z.y)<20){hazards.splice(h,1);if(p.shield)p.shield=0;else {p.hit=.85;p.v*=.33;}break;}}
 }
 }
 if([...players.values()].every(p=>p.finished)||(deadline&&clock>=deadline)||clock>=600)phase='results';
 }
 function snapshot(){const ordered=[...players.values()].sort((a,b)=>a.finished&&b.finished?a.time-b.time:a.finished?-1:b.finished?1:b.progress-a.progress);
 return {phase,mode,track:trackId,host,clock,countdown,max:8,players:ordered.map((p,i)=>({id:p.id,name:p.name,skin:p.skin,x:p.x,y:p.y,a:p.a,v:p.v,lap:p.lap,rank:i+1,item:p.item,drifting:p.drifting,boosting:p.boost>0,shield:p.shield>0,hit:p.hit>0,finished:p.finished,time:p.time})),boxes:boxes.map(b=>({x:b.x,y:b.y,active:b.cool===0})),hazards:hazards.map(({x,y})=>({x,y}))};}
 return {join,leave,start,input,step,snapshot,byToken:t=>tokens.get(t)};
}
