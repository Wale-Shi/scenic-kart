const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const trackInfo={
 wuzhen:['水巷夜航','灯桥 · 连续反弯','#3c7477','#203746','#162433','#bac6ab','#eba36c'],
 xihu:['苏堤春晓','长弯 · 速度赛道','#437f83','#5a7a5b','#233c3b','#f9dfad','#ffabbd'],
 changcheng:['关城云巅','山脊 · 急弯','#9b795e','#775b56','#3a3034','#e9cfad','#f4b564'],
 jiuzhai:['碧水叠瀑','彩林 · 节奏弯','#2d9a9c','#377c74','#203f4a','#d1f4df','#ffd39d']
};
const models=[
 ['橘火','orange','#f78242','#ffe4a4','shark'],
 ['青团','mint','#57d5aa','#d8fff1','round'],
 ['紫电','violet','#9c8aff','#efe1ff','wing'],
 ['金鲤','gold','#f2c54e','#fff3bf','bug']
], modeNames={race:'竞速赛',items:'道具赛'}, itemNames={boost:'氮气',peel:'油渍',shield:'护盾'};
let tracks={}, mode='race', selectedTrack='wuzhen', skin='orange', session=null, state=null,sse=null,pending=false,showLobby=false, keyboard=new Set(), touch=new Set(), previousFrame=0;
const cars=new Map(), maps=new Map();
async function api(path,obj){const r=await fetch('/api/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(obj)});const data=await r.json();if(!r.ok)throw Object.assign(new Error(data.error||'连接失败'),{code:r.status});return data}
function notice(t){$('#notice').textContent=t}
const setPressed=(list,key,value)=>list.forEach(el=>el.setAttribute('aria-pressed',el.dataset[key]===value));
function model(value){return models.find((m,i)=>m[1]===value||i===value)||models[0]}
function driverSVG([name,id,color,light,shape]){
const outlines={shark:'M14 32L44 26 75 37 72 54 13 55Z',round:'M12 39Q29 22 55 27Q75 29 77 40L74 53 14 55Z',wing:'M11 38L16 29 36 28 76 37 73 55 11 55Z',bug:'M11 38L22 26 62 29 78 41 74 54 11 54Z'};
return `<svg viewBox="0 0 88 75" aria-hidden="true"><ellipse cx="44" cy="60" rx="35" ry="6" fill="#0006"/><path d="${outlines[shape]}" fill="${color}" stroke="#0b1524" stroke-width="2"/><circle cx="24" cy="54" r="10" fill="#101c29" stroke="#344557" stroke-width="2"/><circle cx="65" cy="54" r="10" fill="#101c29" stroke="#344557" stroke-width="2"/><circle cx="24" cy="54" r="3" fill="${light}"/><circle cx="65" cy="54" r="3" fill="${light}"/><circle cx="43" cy="27" r="14" fill="${light}" stroke="#172431" stroke-width="2"/><path d="M42 23h11q4 5-1 9H42q-4-5 0-9Z" fill="#263950"/><circle cx="50" cy="26" r="2" fill="#f1faff"/><path d="M72 38l7 4-7 4z" fill="${light}"/></svg>`;}
$('#skins').replaceChildren(...models.map(m=>{const b=document.createElement('button');b.type='button';b.dataset.skin=m[1];b.innerHTML=driverSVG(m)+m[0];b.onclick=()=>{skin=m[1];setPressed($$('#skins button'),'skin',skin)};return b}));setPressed($$('#skins button'),'skin',skin);
$$('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;setPressed($$('[data-mode]'),'mode',mode)});
function createTracks(){for(const [key,t] of Object.entries(tracks)){const b=document.createElement('button'), pts=t.points.map(([x,y])=>[x/25+2,y/16+4].join(',')).join(' ');
 b.className='track';b.type='button';b.dataset.track=key;b.innerHTML=`<svg viewBox="0 0 66 65" aria-hidden="true"><polygon points="${pts}" fill="none" stroke="#f7e8bf" stroke-width="2.2" stroke-linejoin="round"/></svg><b></b><small></small>`;b.querySelector('b').textContent=t.name;b.querySelector('small').textContent=trackInfo[key][1];b.onclick=()=>{selectedTrack=key;setPressed($$('[data-track]'),'track',selectedTrack)};$('#tracks').append(b)} setPressed($$('[data-track]'),'track',selectedTrack)}
try{const r=await fetch('/track.json');tracks=(await r.json()).tracks;createTracks()}catch(e){notice('加载赛道失败，请刷新页面。')}
try{const n=localStorage.getItem('scenic-name');if(n)$('#name').value=n}catch{}
function clearConnection(){sse?.close();sse=null;session=null;state=null;showLobby=false;keyboard.clear();touch.clear();cars.clear();update()}
async function leave(){if(!session)return;const token=session.token;clearConnection();api('leave',{token}).catch(()=>{})}
$('#leave').onclick=leave;$('#raceLeave').onclick=leave;
$('#joinForm').onsubmit=async e=>{e.preventDefault();if(pending||session)return;pending=true;$('#join').disabled=true;notice('正在进房…');try{
 const name=$('#name').value.trim()||'车手';session=await api('join',{name,skin});try{localStorage.setItem('scenic-name',name)}catch{};sse=new EventSource('/api/events?token='+encodeURIComponent(session.token));
 sse.onopen=()=>notice('');sse.onmessage=e=>{try{const s=JSON.parse(e.data);if(!session)return;if(!s.players.some(p=>p.id===session.id)){clearConnection();notice('连接已失效，请重新进房。');return}
 const old=state?.phase;state=s;if(old!==s.phase && (s.phase==='countdown'||s.phase==='race'))showLobby=false;update();}catch{}};
 sse.onerror=()=>{notice('连接中断，正在重连…');if(!session)return;const token=session.token;fetch('/api/events?token='+encodeURIComponent(token),{method:'HEAD'}).then(r=>{if(r.status===401&&session?.token===token){clearConnection();notice('连接已失效，请重新进房。')}}).catch(()=>{})};
 }catch(e){notice(e.message)}finally{pending=false;$('#join').disabled=false;update()}};
$('#start').onclick=async()=>{if(!session)return;try{await api('start',{token:session.token,mode,track:selectedTrack});notice('')}catch(e){notice(e.message)}};
$('#back').onclick=()=>{showLobby=true;update()};
$('#share').onclick=async()=>{const u=location.origin;try{if(!navigator.clipboard)throw 0;await navigator.clipboard.writeText(u);$('#share').textContent='已复制';setTimeout(()=>$('#share').textContent='复制邀请地址',1600)}catch{window.prompt('复制给同一局域网的好友。若地址是 localhost，请改为开房电脑启动时显示的局域网地址。',u)}};
function format(t){const val=Math.max(0,Number(t)||0),min=Math.floor(val/60),sec=(val%60).toFixed(2).padStart(5,'0');return min+':'+sec}
let lobbyKey='', resultKey='';
function update(){const all=state?.players||[], me=all.find(p=>p.id===session?.id), isHost=state?.host===session?.id;
 $('#count').textContent=all.length+' / 8';$('#joinForm').hidden=!!session;$('#room').hidden=!session;
 const playing=!!state && !showLobby && ['countdown','race','results'].includes(state.phase);
 $('#lobby').hidden=playing;$('#race').hidden=!playing;document.body.classList.toggle('playing',playing);
 for(const b of [...$$('[data-mode]'),...$$('[data-track]')])b.disabled=!!session&&!isHost;
 const lk=JSON.stringify(all.map(p=>[p.id,p.name,p.skin]).concat(state?.host||''));
 if(lobbyKey!==lk){lobbyKey=lk;$('#players').replaceChildren(...all.map(p=>{const li=document.createElement('li'), n=document.createElement('span'),m=document.createElement('small');n.textContent=p.name+(p.id===session?.id?'（你）':'');n.style.color=model(p.skin)[3];m.textContent=p.id===state?.host?'房主':model(p.skin)[0];li.append(n,m);return li}))}
 $('#start').disabled=!state||!isHost||!['lobby','results'].includes(state.phase);
 $('#start').textContent=isHost?'发车':'等待房主发车';
 if(!playing||!me)return;
 const t=tracks[state.track];$('#currentTrack').textContent=t?.name||'';$('#rank').textContent=me.rank+' / '+all.length;$('#lap').textContent=Math.min(me.lap+1,t?.laps||3)+' / '+(t?.laps||3);$('#timer').textContent=format(me.finished?me.time:state.clock);$('#speed').textContent=Math.round(Math.abs(me.v)*.36);$('#item b').textContent=state.mode==='race'?(me.boosting?'喷射中':'竞速赛'):itemNames[me.item]||'空';
 $('#countdown').textContent=state.phase==='countdown'?Math.max(1,Math.ceil(state.countdown)):state.phase==='race'&&state.clock<.7?'GO!':'';
 const results=state.phase==='results';$('#results').hidden=!results;
 if(results){const key=JSON.stringify(all.map(p=>[p.id,p.time]));if(resultKey!==key){resultKey=key;$('#standings').replaceChildren(...all.map(p=>{const li=document.createElement('li');li.textContent=p.name+' · '+(p.finished?format(p.time):'未完成');return li}))}}
}
const aliases={KeyW:'ArrowUp',KeyA:'ArrowLeft',KeyS:'ArrowDown',KeyD:'ArrowRight',ShiftRight:'ShiftLeft',ControlRight:'ControlLeft',Space:'ControlLeft'};
const known=new Set(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ControlLeft']);
function isRace(){return state?.phase==='race'||state?.phase==='countdown'}
document.addEventListener('keydown',e=>{const k=aliases[e.code]||e.code;if(isRace()&&!$('#race').hidden&&known.has(k)){e.preventDefault();keyboard.add(k)}});
document.addEventListener('keyup',e=>{const k=aliases[e.code]||e.code;if(keyboard.delete(k)&&isRace())e.preventDefault()});
function neutral(){keyboard.clear();touch.clear();$$('.is-down').forEach(b=>b.classList.remove('is-down'))}
addEventListener('blur',neutral);document.addEventListener('visibilitychange',()=>{if(document.hidden)neutral()});
$$('[data-key]').forEach(b=>{const k=b.dataset.key;b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);touch.add(k);b.classList.add('is-down')};const clear=()=>{touch.delete(k);b.classList.remove('is-down')};b.onpointerup=b.onpointercancel=b.onlostpointercapture=clear;b.oncontextmenu=e=>e.preventDefault()});
let sending=false;
setInterval(async()=>{if(!session||!isRace()||sending)return;const h=k=>keyboard.has(k)||touch.has(k),token=session.token; sending=true;try{await api('input',{token,throttle:+h('ArrowUp')-+h('ArrowDown'),steer:+h('ArrowRight')-+h('ArrowLeft'),drift:h('ShiftLeft'),use:h('ControlLeft')})}catch(e){if(e.code===401&&session?.token===token){clearConnection();notice('连接已失效，请重新进房。')}}finally{sending=false}},42);
let ctxAudio=null, motor=null, vol=null;
$('#sound').onclick=async()=>{const b=$('#sound');if(ctxAudio?.state==='running'){await ctxAudio.suspend();b.textContent='开启声音';b.setAttribute('aria-pressed','false');return}const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;if(!ctxAudio){ctxAudio=new Audio();motor=ctxAudio.createOscillator();motor.type='triangle';vol=ctxAudio.createGain();vol.gain.value=0;motor.connect(vol).connect(ctxAudio.destination);motor.start()}await ctxAudio.resume();b.textContent='关闭声音';b.setAttribute('aria-pressed','true')};

const canvas=$('#scene'),c=canvas.getContext('2d',{alpha:false}),mini=$('#mini'),m=mini.getContext('2d');
const MW=1600,MH=960;
function rng(seed){return ()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296}}
const poly=(g,pts,fill)=>{g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fillStyle=fill;g.fill()};
function path(g,pts){g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath()}
function ellipse(g,x,y,a,b,s){g.beginPath();g.ellipse(x,y,a,b,0,0,2*Math.PI);g.fillStyle=s;g.fill()}
function fillRound(g,x,y,w,h,r,color){g.fillStyle=color;g.beginPath();g.roundRect(x,y,w,h,r);g.fill()}
const tdist=(x,y,t)=>Math.min(...t.map(([a,b])=>Math.hypot(x-a,y-b)));
function makeMap(id){const t=tracks[id],cfg=trackInfo[id],b=document.createElement('canvas');b.width=MW;b.height=MH;const g=b.getContext('2d',{alpha:false}), rnd=rng(id.split('').reduce((n,c)=>n*33+c.charCodeAt(0),72)|0);
 const grad=g.createLinearGradient(0,0,MW,MH);grad.addColorStop(0,cfg[2]);grad.addColorStop(1,cfg[3]);g.fillStyle=grad;g.fillRect(0,0,MW,MH);
 for(let i=0;i<760;i++){const x=rnd()*MW,y=rnd()*MH;g.fillStyle=i%2?'#c8f3ef27':'#13233333';g.fillRect(x,y,4+rnd()*41,1+rnd()*2)}
 if(id==='wuzhen'){poly(g,[[50,180],[1560,146],[1470,800],[530,856],[90,780]],'#354d4e');poly(g,[[320,420],[1290,375],[1510,430],[1380,565],[310,650],[70,580]],'#2a6671')}
 if(id==='xihu'){ellipse(g,800,479,503,250,'#396f79');ellipse(g,800,479,460,220,'#518e8e');for(let i=0;i<100;i++){const x=320+rnd()*950,y=290+rnd()*380;if((x-800)**2/460**2+(y-479)**2/220**2<1){g.fillStyle='#c7e6cf35';g.fillRect(x,y,8+rnd()*32,2)}}}
 if(id==='changcheng'){for(let j=0;j<8;j++)poly(g,[[0,j*118+70],[230,j*118-15],[480,j*118+68],[790,j*118-25],[1090,j*118+75],[1300,j*118-6],[1600,j*118+62],[1600,j*118+104],[0,j*118+120]],j%2?'#8e6a55':'#a17c5f')}
 if(id==='jiuzhai'){for(let i=0;i<6;i++){ellipse(g,487+i*130,360+Math.sin(i)*95,160,95,i%2?'#38baba':'#329caa')}for(let i=1;i<8;i++){g.strokeStyle='#d9f8eb82';g.lineWidth=2;g.beginPath();g.moveTo(630+i*14,375+i*8);g.quadraticCurveTo(638+i*14,410,643+i*14,432+i*7);g.stroke()}}
 for(let i=0;i<690;i++){let x=rnd()*MW,y=rnd()*MH,ds=tdist(x,y,t.points);if(ds<t.road/2+22)continue;
 const scale=.65+rnd()*.95;
 if(id==='wuzhen'&&i<470&&ds<210){
   const w=22*scale,h=35*scale;g.fillStyle='#14202b77';g.fillRect(x-3,y+3,w+8,h+6);g.fillStyle='#e1d6b6';g.fillRect(x,y,w,h);poly(g,[[x-4,y+4],[x+w/2,y-7],[x+w+4,y+4],[x+w+2,y+h-2],[x-3,y+h-2]],i%3?'#283d50':'#334454');g.fillStyle='#0d1d2c55';g.fillRect(x+w*.53,y,w*.5,h-3);if(i%3===0){ellipse(g,x+w/2,y+h-1,5,5,'#f8a24a45');ellipse(g,x+w/2,y+h-1,2.6,3,'#ffc27b');}
 }else if(id==='changcheng'&&i%9===0&&ds<140){
   g.fillStyle='#59453c';g.fillRect(x-25,y-18,50,37);g.fillStyle='#dbc09a';g.fillRect(x-23,y-22,46,29);for(let j=0;j<6;j++)g.fillRect(x-22+j*8,y-26,5,6);
 }else if((id!=='xihu'||Math.abs(x-800)>480||Math.abs(y-479)>225)&&(id!=='jiuzhai'||ds<180||rnd()<.25)){
   ellipse(g,x+5,y+7,12*scale,9*scale,'#14373266');ellipse(g,x,y,10*scale,13*scale,id==='changcheng'?'#6e6651':id==='jiuzhai'&&i%4===0?'#dfa465':'#264e49');ellipse(g,x-3,y-3,6*scale,8*scale,id==='xihu'&&i%4===0?'#94ae69':'#508173')
 }}
 g.lineJoin='round';g.lineCap='round';
 for(const [width,col] of [[t.road+27,'#17273488'],[t.road+13,cfg[4]],[t.road+4,id==='wuzhen'?'#4f5d61':'#64767a'],[t.road-3,id==='wuzhen'?'#3b4855':'#49535a']]){path(g,t.points);g.lineWidth=width;g.strokeStyle=col;g.stroke()}
 path(g,t.points);g.setLineDash([15,23]);g.lineWidth=2.1;g.strokeStyle='#ece4bb49';g.stroke();g.setLineDash([]);
 for(let j=0;j<t.points.length;j++){const [x,y]=t.points[j],p=t.points[(j+1)%t.points.length],a=Math.atan2(p[1]-y,p[0]-x);if(j%3===0){for(const k of [-1,1]){const off=(t.road/2+8)*k;ellipse(g,x-Math.sin(a)*off,y+Math.cos(a)*off,3.2,3.2,j%2?cfg[5]:'#e4e8de');}}}
 const [x,y]=t.points[0],p=t.points[1];g.save();g.translate(x,y);g.rotate(Math.atan2(p[1]-y,p[0]-x));for(let k=0;k<12;k++)for(let j=0;j<2;j++){g.fillStyle=(j+k)%2?'#f3eed4':'#263744';g.fillRect(j*7-7,k*t.road/12-t.road/2,7,t.road/12)}g.restore();
 return b;
}
function drawCar(g,p,now,isMe){const cfg=model(p.skin), [, ,color, light,shape]=cfg;g.save();g.translate(p.x,p.y);g.rotate(p.a);if(p.drifting||p.boosting){g.globalAlpha=.55;const len=p.boosting?27:18;poly(g,[[-11,-8],[-len-16,Math.sin(now/45)*6],[-10,8]],p.boosting?'#ffc167':'#a4e0d7');g.globalAlpha=1}
 ellipse(g,2,4,24,15,'#10162172');for(const x of [-13,13])for(const y of [-11,11])fillRound(g,x-5,y-3,10,6,2,'#14242f');
 if(shape==='shark')poly(g,[[-18,-11],[2,-10],[22,-6],[22,6],[2,10],[-18,11]],color);
 if(shape==='round')fillRound(g,-18,-11,40,22,10,color);
 if(shape==='wing'){poly(g,[[-21,-14],[5,-10],[22,-7],[22,7],[5,10],[-21,14]],color);g.fillStyle=light;g.fillRect(-18,-14,3,28)}
 if(shape==='bug'){fillRound(g,-19,-12,40,24,6,color);fillRound(g,-16,-12,9,24,3,light)}
 fillRound(g,12,-5,8,10,4,light);ellipse(g,-3,0,11,9,'#172c38');ellipse(g,-2,0,8.5,8,light);fillRound(g,1,-5,6,10,2,'#283d53');ellipse(g,5,-2,1.5,1.3,'#f4fffa');ellipse(g,5,2,1.5,1.3,'#f4fffa');
 if(p.shield){g.strokeStyle='#98feff';g.lineWidth=1.6;g.beginPath();g.ellipse(0,0,26,18,0,0,7);g.stroke()}
 if(p.hit)ellipse(g,1,0,22,14,'#f7d38868');
 if(isMe){g.strokeStyle='#fff0b8';g.lineWidth=1.6;g.beginPath();g.ellipse(0,0,25,17,0,0,7);g.stroke()}
 g.restore();g.textAlign='center';g.font='700 12px system-ui';g.lineWidth=3;g.strokeStyle='#14212c';g.strokeText(p.name,p.x,p.y-23);g.fillStyle=isMe?'#fff0b8':'#f7f4e8';g.fillText(p.name,p.x,p.y-23)
}
let cam=null, mapId=null;
function frame(now){requestAnimationFrame(frame); const dt=Math.min(.045,(now-(previousFrame||now))/1000);previousFrame=now;
 if(!state||$('#race').hidden||!tracks[state.track]){if(ctxAudio?.state==='running')vol.gain.setTargetAtTime(0,ctxAudio.currentTime,.05);return}
 const id=state.track, t=tracks[id];if(!maps.has(id))maps.set(id,makeMap(id));
 const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio||1,1.5);
 if(canvas.width!==Math.floor(w*dpr)||canvas.height!==Math.floor(h*dpr)){canvas.width=Math.floor(w*dpr);canvas.height=Math.floor(h*dpr)}
 for(const p of state.players){if(mapId!==id||!cars.has(p.id)){cars.set(p.id,{...p});continue}const a=cars.get(p.id),q=1-Math.exp(-17*dt), diff=Math.atan2(Math.sin(p.a-a.a),Math.cos(p.a-a.a));if(Math.hypot(p.x-a.x,p.y-a.y)>100){Object.assign(a,p)}else Object.assign(a,p,{x:a.x+(p.x-a.x)*q,y:a.y+(p.y-a.y)*q,a:a.a+diff*q})}
 const self=cars.get(session?.id)||{x:MW/2,y:MH/2,a:0};const z=Math.min(1.47,Math.max(.82,Math.min(w/650,h/440)));const frameCenter=(v,span,world)=>span>=world?world/2:Math.max(span/2,Math.min(world-span/2,v));const tx=frameCenter(self.x+Math.cos(self.a)*71,w/z,MW),ty=frameCenter(self.y+Math.sin(self.a)*71,h/z,MH);
 if(!cam||mapId!==id)cam={x:tx,y:ty};const q=1-Math.exp(-7*dt); cam.x+=(tx-cam.x)*q;cam.y+=(ty-cam.y)*q;mapId=id;
 if(ctxAudio?.state==='running'){motor.frequency.setTargetAtTime(55+Math.min(155,Math.abs(self.v||0)*.27),ctxAudio.currentTime,.06);vol.gain.setTargetAtTime(state.phase==='race'&&!self.finished? .029:0,ctxAudio.currentTime,.06)}
 c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle=trackInfo[id][3];c.fillRect(0,0,w,h);c.translate(w/2-cam.x*z,h/2-cam.y*z);c.scale(z,z);c.drawImage(maps.get(id),0,0);
 for(const box of state.boxes||[]){if(!box.active)continue;c.save();c.translate(box.x,box.y+Math.sin(now/200+box.x)*2);c.rotate(Math.PI/4);fillRound(c,-10,-10,20,20,3,'#f7ce65');fillRound(c,-6,-6,12,12,1,'#644a8c');c.restore();c.fillStyle='#fff6b9';c.font='bold 13px system-ui';c.textAlign='center';c.fillText('?',box.x,box.y+4)}
 for(const o of state.hazards||[]){ellipse(c,o.x,o.y,11,8,'#141c30');ellipse(c,o.x-2,o.y-2,7,3,'#b770c285')}
 for(const u of state.players)drawCar(c,cars.get(u.id),now,u.id===session?.id);
 m.clearRect(0,0,210,120);const sm=.117, ox=11,oy=4;m.save();m.translate(ox,oy);m.scale(sm,sm);path(m,t.points);m.strokeStyle='#aabfba';m.lineWidth=38;m.stroke();for(const u of state.players)ellipse(m,u.x,u.y,u.id===session?.id?30:20,u.id===session?.id?30:20,model(u.skin)[2]);m.restore();
}
requestAnimationFrame(frame);
