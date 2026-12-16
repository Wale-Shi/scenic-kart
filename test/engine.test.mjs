import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRace} from '../engine.mjs';
import {makeServer} from '../server.mjs';
const circle=(r,x=0)=>({points:Array.from({length:160},(_,i)=>[Math.cos(i*Math.PI/80)*r+x,Math.sin(i*Math.PI/80)*r]),road:142,laps:3});
const trackData={default:'wuzhen',tracks:{wuzhen:circle(360),xihu:circle(500,200),changcheng:circle(420),jiuzhai:circle(520)}};
test('capacity, permissions, map switching, race-to-results, and items',()=>{
 const g=createRace(trackData),players=Array.from({length:8},(_,i)=>g.join('p'+i,i));
 assert.throws(()=>g.join('ninth',0),/房间已满/);
 const [h,b]=players.map(p=>g.byToken(p.token));
 assert.throws(()=>g.start(b,'race'),/房主/);
 assert.throws(()=>g.start(h,'race','constructor'),/赛道/);
 const oldSpawn=g.snapshot().players[0].x;
 g.start(h,'items','xihu');
 assert.equal(g.snapshot().track,'xihu');
 assert.equal(g.snapshot().phase,'countdown');
 assert.equal(g.snapshot().boxes.length,12);
 assert.notEqual(g.snapshot().players[0].x,oldSpawn);
 for(let j=0;j<180;j++)g.step();
 assert.equal(g.snapshot().phase,'race');
 h.item='boost';g.input(h,{use:true,throttle:1});g.step();
 assert.equal(g.snapshot().players.find(p=>p.id===h.id).boosting,true);
 h.finished=true;
 for(const p of players.slice(1))g.byToken(p.token).finished=true;
 g.step();
 assert.equal(g.snapshot().phase,'results');
 g.start(h,'race','jiuzhai');
 assert.equal(g.snapshot().track,'jiuzhai');
 assert.deepEqual(g.snapshot().boxes,[]);
 assert.equal(g.snapshot().players.every(p=>p.lap===0&&!p.finished),true);
});
test('SSE, HTTP admission, invalid token and host migration',async()=>{
 const {server,close}=await makeServer({trackData});server.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port, ctrl=new AbortController();
 const post=(url,payload)=>fetch(base+url,{method:'POST',body:JSON.stringify(payload)});
 try{
  assert.equal((await fetch(base+'/health')).status,200);
  const clients=await Promise.all(Array.from({length:8},async(_,i)=>{
   const r=await post('/api/join',{name:'p'+i,skin:i});assert.equal(r.status,200);return r.json();
  }));
  assert.equal((await post('/api/join',{name:'ninth'})).status,400);
  assert.equal((await post('/api/input',{token:'bad'})).status,401);
  const r=await fetch(base+'/api/events?token='+clients[0].token,{signal:ctrl.signal}),reader=r.body.getReader();
  const data=new TextDecoder().decode((await reader.read()).value);assert.match(data,/"players":/);
  const snap=JSON.parse(data.split('data: ')[1].split('\n\n')[0]);assert.equal(snap.players.length,8);
  const host=clients.find(p=>p.id===snap.host);
  assert.equal((await post('/api/leave',{token:host.token})).status,200);
  assert.equal((await post('/api/join',{name:'replacement'})).status,200);
  ctrl.abort();await reader.cancel().catch(()=>{});
 }finally{ctrl.abort();await close();}
});
test('an ordered path earns exactly three laps; the start grid and reverse solo crossing do not earn a lap',()=>{
 const g=createRace(trackData), {token}=g.join('driver',2),p=g.byToken(token);
 g.start(p,'race','wuzhen');
 for(let i=0;i<180;i++)g.step();
 assert.equal(p.lap,0);
 function at(i){const theta=i*Math.PI/80;p.x=360*Math.cos(theta);p.y=360*Math.sin(theta);p.v=0;g.step();}
 for(let i=-3;i>=-12;i--)at(i);assert.equal(p.lap,0);
 for(let i=-11;i<=480;i++)at(i);
 assert.equal(p.lap,3);assert.equal(p.finished,true);assert.equal(g.snapshot().phase,'results');
});
