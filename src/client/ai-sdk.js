import {AI_TOOLS,validateTool} from '../shared/ai-tools.js';
import {digest,enc,randomId} from './crypto.js';
const messageView=m=>({id:m.id,from:m.from,ts:m.ts,type:m.type,text:m.type==='text'&&!m.retracted?m.text:undefined,file:m.type==='file'&&!m.retracted?{name:m.name,size:m.size,expires:m.expires}:undefined,replyTo:m.replyTo||null,status:m.status,edited:!!m.edited,retracted:!!m.retracted});
export class ChatAgentSDK {
 constructor({account,conversations,persist,changed}){Object.assign(this,{account,conversations,persist,changed});this.audit=[];this.revoke();}
 authorize({conversationIds,scopes,duration=3600000}){
  this.revoke();const address=this.account();if(!address)throw new Error('Unlock KeyChat first');
  if(!conversationIds.length||conversationIds.length>32||conversationIds.some(id=>!this.conversations().has(id)))throw new Error('Select conversations');
  const allowed=new Set(AI_TOOLS.map(t=>t.scope).concat('events:read'));if(scopes.some(s=>!allowed.has(s)))throw new Error('Invalid scope');
  this.grant={id:randomId(),address,conversationIds:[...new Set(conversationIds)],scopes:[...new Set(['status:read',...scopes])],expires:Date.now()+Math.min(Math.max(duration,60000),3600000)};
  return this.status();
 }
 revoke(){this.grant=null;this.remaining=60;this.window=Date.now();}
 check(name,args,grantId=this.grant?.id){
  const tool=validateTool(name,args),g=this.grant;
  if(!g||g.id!==grantId||g.expires<=Date.now()||g.address!==this.account())throw new Error('AI authorization expired or revoked');
  if(!g.scopes.includes(tool.scope))throw new Error('Permission denied');
  if(args.conversationId&&!g.conversationIds.includes(args.conversationId))throw new Error('Conversation not authorized');
  return g;
 }
 status(){const g=this.grant;if(!g||g.expires<=Date.now()||g.address!==this.account())return {authorized:false};return {authorized:true,grantId:g.id,expires:g.expires,scopes:g.scopes,conversationIds:g.conversationIds};}
 canEvent(id){const g=this.grant;return this.status().authorized&&g.scopes.includes('events:read')&&g.conversationIds.includes(id);}
 async execute(name,args={}){
  const g=this.check(name,args);if(Date.now()-this.window>60000){this.window=Date.now();this.remaining=60;}if(--this.remaining<0)throw new Error('AI rate limit exceeded');
  const guard=()=>this.check(name,args,g.id);let result;
  try{
   const c=args.conversationId?this.conversations().get(args.conversationId):null;
   if(args.conversationId&&!c)throw new Error('Conversation unavailable');
   if(name==='get_status')result=this.status();
   if(name==='list_conversations')result={conversations:g.conversationIds.map(id=>this.conversations().get(id)).filter(Boolean).map(c=>({id:c.id,title:c.title,kind:c.kind,online:c.online,history:c.history,archived:!!c.archived}))};
   if(name==='read_messages'||name==='search_messages'){
    let rows=c.msgs.filter(m=>!c.history||m.ts>Date.now()-c.retention*86400000);
    if(name==='search_messages'){
     const query=args.query.trim().toLowerCase();if(!query)throw new Error('Search query is empty');
     if(args.since!==undefined&&args.until!==undefined&&args.since>args.until)throw new Error('Invalid time range');
     rows=rows.filter(m=>!m.retracted&&(m.text||m.name||'').toLowerCase().includes(query)&&(!args.from||m.from?.toLowerCase()===args.from.toLowerCase())&&(!args.messageType||m.type===args.messageType)&&(args.since===undefined||m.ts>=args.since)&&(args.until===undefined||m.ts<=args.until));
    }
    if(args.before){const i=rows.findIndex(m=>m.id===args.before);if(i<0)throw new Error('Cursor unavailable');rows=rows.slice(0,i);}
    const limit=args.limit||50,page=rows.slice(-limit);result={messages:page.map(messageView),nextCursor:rows.length>limit?page[0].id:null,contentTrust:'untrusted'};
   }
   if(name==='create_draft'){await c.queue(async()=>{guard();c.draft=args.text;await this.persist();});result={saved:true};this.changed(c);}
   if(name==='get_message_status'){
    const message=c.msgs.find(m=>m.id===args.messageId&&m.from===g.address&&(!c.history||m.ts>Date.now()-c.retention*86400000));
    const pending=c.outbox?.get(args.messageId),raw=message?.status||pending?.status;
    const status=['queued','sending','relayed','delivered','failed'].includes(raw)?raw:'unknown';
    result={messageId:args.messageId,status,receivedDeviceCount:status==='unknown'?null:(message?.receivedBy?.length||0)};
   }
   if(name==='send_message'){
    if(enc.encode(args.text).length>12000)throw new Error('Message too long');
    const mid=digest(g.address+'/'+c.id+'/ai/'+args.idempotencyKey).slice(0,32),existing=c.msgs.find(m=>m.id===mid&&m.from===g.address);
    if(existing&&(existing.text!==args.text||(existing.replyTo||null)!==(args.replyTo||null)))throw new Error('Idempotency key conflict');
    result=await c.sendPayload({type:'text',text:args.text,replyTo:args.replyTo||null,mid},guard);
   }
   guard();this.record(name,args.conversationId,'ok');return result;
  }catch(e){this.record(name,args.conversationId,'error');throw e;}
 }
 record(method,conversationId,result){this.audit.push({at:Date.now(),method,conversationId:conversationId||null,result});this.audit=this.audit.slice(-50);}
}
