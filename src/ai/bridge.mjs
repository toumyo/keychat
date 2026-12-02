import {buildOpenAPI} from './openapi.mjs';
import {createServer} from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {WebSocketServer} from 'ws';
import {AI_TOOLS,validateTool} from '../shared/ai-tools.js';
const same=(a,b)=>typeof a==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export async function createBridge({port=8788,origin='https://chat.toumyou.com',browserToken=randomBytes(32).toString('hex'),apiToken=randomBytes(32).toString('hex')}={}) {
 const allowedOrigin=new URL(origin).origin;if(allowedOrigin!==origin)throw new Error('Use an exact browser origin');
 let browser=null,grant=null,seq=0,events=[],serial=0,requests=0,windowAt=Date.now();const pending=new Map(),listeners=new Set();
 const authorized=()=>browser?.readyState===1&&grant?.authorized&&grant.expires>Date.now();
 const write=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));};
 const revoked=()=>{browser=null;grant=null;events=[];for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error('Browser disconnected or authorization revoked'));}pending.clear();for(const socket of listeners)socket.close(1008,'Authorization revoked');listeners.clear();};
 const checkRequest=req=>req.headers.host===`127.0.0.1:${server.address().port}`;
 const authenticate=req=>!req.headers.origin&&same(req.headers.authorization,'Bearer '+apiToken);
 const eventPage=cursor=>{if(!authorized()||!grant.scopes.includes('events:read'))throw new Error('Events not authorized');if(!Number.isSafeInteger(cursor)||cursor<0)throw new Error('Invalid cursor');return {cursor:seq,reset:events.length>0&&cursor<events[0].cursor-1,events:events.filter(e=>e.cursor>cursor).slice(-100)};};
 const invoke=(method,args)=>{
  const tool=validateTool(method,args);if(!authorized())throw new Error('Pair and authorize an unlocked browser first');
  if(!grant.scopes.includes(tool.scope)||args.conversationId&&!grant.conversationIds.includes(args.conversationId))throw new Error('Permission denied');
  if(pending.size>=32)throw new Error('Too many pending requests');
  const socket=browser,id=String(++serial);
  return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Request timed out; retry writes with the same idempotencyKey'));},15000);pending.set(id,{resolve,reject,timer,socket});socket.send(JSON.stringify({type:'request',id,method,args}));});
 };
 const server=createServer(async(req,res)=>{
  try{
   if(!checkRequest(req)||!authenticate(req))return write(res,403,{error:{code:'FORBIDDEN',message:'Authenticated local clients only'}});
   if(Date.now()-windowAt>60000){windowAt=Date.now();requests=0;}if(++requests>120)return write(res,429,{error:{code:'RATE_LIMIT',message:'Rate limit exceeded'}});
   const url=new URL(req.url,'http://127.0.0.1');
   if(req.method==='GET'&&url.pathname==='/v1/openapi.json')return write(res,200,buildOpenAPI(server.address().port));
   if(req.method==='GET'&&url.pathname==='/v1/tools')return write(res,200,{tools:AI_TOOLS});
   if(req.method==='GET'&&url.pathname==='/v1/events')return write(res,200,eventPage(Number(url.searchParams.get('cursor')||0)));
   if(req.method!=='POST'||url.pathname!=='/v1/call')return write(res,404,{error:{code:'NOT_FOUND',message:'Not found'}});
   if(!req.headers['content-type']?.startsWith('application/json'))return write(res,415,{error:{code:'CONTENT_TYPE',message:'JSON required'}});
   const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>65536){write(res,413,{error:{code:'TOO_LARGE',message:'Request too large'}});return;}chunks.push(chunk);}
   const body=JSON.parse(Buffer.concat(chunks).toString());if(!body||typeof body!=='object'||Array.isArray(body)||typeof body.method!=='string'||Object.keys(body).some(k=>!['method','args'].includes(k)))throw new Error('Invalid call envelope');const {method,args={}}=body;const result=await invoke(method,args);write(res,200,{result});
  }catch(error){write(res,400,{error:{code:'REQUEST_FAILED',message:error.message}});}
 });
 const sockets=new WebSocketServer({noServer:true,maxPayload:2*1024*1024,perMessageDeflate:false});
 server.on('upgrade',(req,socket,head)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(!checkRequest(req)||sockets.clients.size>=8||(path==='/browser'?req.headers.origin!==allowedOrigin:path!=='/events'||!authenticate(req)||!authorized()||!grant.scopes.includes('events:read'))){socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');socket.destroy();return;}
  sockets.handleUpgrade(req,socket,head,ws=>{
   if(path==='/events'){listeners.add(ws);ws.send(JSON.stringify(eventPage(seq)));ws.on('close',()=>listeners.delete(ws));return;}
   let paired=false;const timeout=setTimeout(()=>ws.close(1008,'Pairing timeout'),5000);
   ws.on('error',()=>{});
   ws.on('message',raw=>{
    try{
     const m=JSON.parse(raw.toString());
     if(!paired){
      if(m.type!=='pair'||!same(m.token,browserToken)||!m.grant?.authorized||!Array.isArray(m.grant.scopes)||!Array.isArray(m.grant.conversationIds)||m.grant.conversationIds.length>32||m.grant.expires<=Date.now()||m.grant.expires>Date.now()+3601000||browser)throw new Error('Pairing denied');
      paired=true;clearTimeout(timeout);browser=ws;grant=m.grant;events=[];ws.send(JSON.stringify({type:'paired'}));return;
     }
     if(browser!==ws||!authorized())throw new Error('Authorization expired');
     if(m.type==='response'){const p=pending.get(m.id);if(p?.socket===ws){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(new Error(m.error.message||'Tool error')):p.resolve(m.result);}}
     if(m.type==='event'&&grant.scopes.includes('events:read')&&grant.conversationIds.includes(m.event?.conversationId)){
      const e={cursor:++seq,type:String(m.event.type).slice(0,30),conversationId:m.event.conversationId,messageId:String(m.event.messageId||'').slice(0,32),at:Date.now()};events.push(e);events=events.slice(-100);for(const client of listeners)if(client.readyState===1)client.send(JSON.stringify(e));
     }
    }catch{ws.close(1008,'Invalid bridge frame');}
   });
   ws.on('close',()=>{clearTimeout(timeout);if(browser===ws)revoked();});
  });
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
 const expiry=setInterval(()=>{if(browser&&!authorized()){browser.close(1008,'Authorization expired');revoked();}},1000);expiry.unref();
 return {port:server.address().port,browserToken,apiToken,close:async()=>{clearInterval(expiry);revoked();for(const s of sockets.clients)s.terminate();sockets.close();await new Promise(resolve=>server.close(resolve));}};
}
