import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {networkInterfaces} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve,sep,extname} from 'node:path';
import {createRace} from './engine.mjs';

const publicPath=fileURLToPath(new URL('./public/',import.meta.url));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon','.mp3':'audio/mpeg','.wav':'audio/wav'};
function json(res,status,data){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(data));}
function body(req){return new Promise((ok,fail)=>{let raw='',tooLarge=false;req.setEncoding('utf8');req.on('data',s=>{if(tooLarge)return;raw+=s;if(raw.length>2048){tooLarge=true;raw='';fail(new Error('请求过大'));}});req.on('end',()=>{if(tooLarge)return;try{const parsed=JSON.parse(raw);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw 0;ok(parsed);}catch{fail(new Error('无效 JSON'));}});req.on('error',fail);});}
export async function makeServer({trackData,publicDir=publicPath}={}){
 const race=createRace(trackData??JSON.parse(await readFile(join(publicDir,'track.json'),'utf8'))), streams=new Map();let tick=0;
 const broadcast=()=>{let msg='data: '+JSON.stringify(race.snapshot())+'\n\n';for(const [token,res] of streams){if(!race.byToken(token)||res.writableLength>64*1024){res.end();streams.delete(token);continue;}res.write(msg);}};
 const server=createServer(async(req,res)=>{let url;try{url=new URL(req.url,'http://localhost')}catch{return json(res,400,{error:'无效地址'});}
 const p=url.pathname;
 if(req.method==='GET'&&p==='/health')return json(res,200,{ok:true});
 if(['GET','HEAD'].includes(req.method)&&p==='/api/events'){
  const token=url.searchParams.get('token'), player=race.byToken(token);if(!player)return json(res,401,{error:'连接已失效'});
  if(req.method==='HEAD'){res.writeHead(204,{'cache-control':'no-store'});return res.end();}
  player.seen=Date.now();streams.get(token)?.end();
  res.writeHead(200,{'content-type':'text/event-stream; charset=utf-8','cache-control':'no-cache, no-transform','connection':'keep-alive','x-accel-buffering':'no','referrer-policy':'no-referrer'});
  streams.set(token,res);res.write('retry: 1000\ndata: '+JSON.stringify(race.snapshot())+'\n\n');
  res.on('close',()=>{if(streams.get(token)===res)streams.delete(token);});return;
 }
 if(req.method==='POST'&&['/api/join','/api/start','/api/input','/api/leave'].includes(p)){
  try{const payload=await body(req);
   if(p==='/api/join'){let j=race.join(payload.name,payload.skin);json(res,200,j);broadcast();return;}
   const player=race.byToken(payload.token);if(!player)return json(res,401,{error:'连接已失效'});
   player.seen=Date.now();
   if(p==='/api/start')race.start(player,payload.mode,payload.track);
   if(p==='/api/input')race.input(player,payload);
   if(p==='/api/leave')race.leave(player);
   json(res,200,{ok:true});if(p!=='/api/input')broadcast();
  }catch(e){json(res,400,{error:e.message||'请求无效'});}return;
 }
 if(p.startsWith('/api/')||!['GET','HEAD'].includes(req.method))return json(res,404,{error:'未找到'});
 try{const root=resolve(publicDir),file=resolve(root,'.'+decodeURIComponent(p==='/'?'/index.html':p));if(!file.startsWith(root+sep))return json(res,404,{error:'未找到'});
  const bytes=await readFile(file);res.writeHead(200,{'content-type':mime[extname(file)]??'application/octet-stream','content-length':bytes.length,'cache-control':'no-cache','x-content-type-options':'nosniff','referrer-policy':'no-referrer'});res.end(req.method==='HEAD'?undefined:bytes);
 }catch{json(res,404,{error:'未找到'});}
 });
 const interval=setInterval(()=>{const now=Date.now();for(const token of streams.keys()){const p=race.byToken(token);if(p)p.seen=now;}race.step(1/60);if(++tick%3===0)broadcast();},1000/60);
 interval.unref();
 server.on('close',()=>clearInterval(interval));
 return {server,race,close(){clearInterval(interval);for(const r of streams.values())r.end();server.closeAllConnections?.();return new Promise(done=>server.close(done));}};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const HOST=process.env.HOST||'0.0.0.0',PORT=Number(process.env.PORT||3000);
 const {server,close}=await makeServer();
 server.listen(PORT,HOST,()=>{const port=server.address().port;console.log('风物卡丁：http://localhost:'+port);
 if(HOST==='0.0.0.0'){try{for(const entries of Object.values(networkInterfaces()))for(const n of entries??[])if(n.family==='IPv4'&&!n.internal)console.log('局域网：http://'+n.address+':'+port);}catch{console.log('无法自动读取局域网 IP，可在系统网络设置中查看。');}}
 else if(HOST!=='127.0.0.1'&&HOST!=='localhost')console.log('访问地址：http://'+HOST+':'+port);
 });
 for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>void close().then(()=>process.exit(0)));
}
