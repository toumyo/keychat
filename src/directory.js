import { recoverPersonal } from './shared/eth.js';
import { fresh, profileMessage } from './shared/protocol.js';
import { json } from './server-services.js';
export const normalizeUsername = value => typeof value === 'string' ? value.trim().replace(/^@/,'').toLowerCase() : '';
export const validUsername = value => /^[a-z][a-z0-9_]{2,31}$/.test(value) && !['admin','administrator','keychat','support','security','system','official'].includes(value);
const TTL = 90*86400000, HOLD = 30*86400000;
export class Directory {
  constructor(state) { this.state=state;this.tail=Promise.resolve(); }
  serial(fn) {const next=this.tail.then(fn);this.tail=next.catch(()=>{});return next;}
  fetch(request) {return this.serial(()=>this.handle(request));}
  async handle(request) {
    const {op,address,host,profile,sig,username}=await request.json();
    if(op==='lookup') {const name=normalizeUsername(username);if(!validUsername(name))return json({profile:null});const p=await this.state.storage.get('name:'+name);return json({profile:p?.expires>Date.now()?p:null});}
    if(op==='get') {const p=await this.state.storage.get('owner:'+address);return json({profile:p?.expires>Date.now()?p:null});}
    if(op!=='set'||!profile||JSON.stringify(profile).length>1024||profile.address!==address||!fresh(profile.ts)||typeof profile.public!=='boolean')return json({error:'Invalid profile'},400);
    const name=normalizeUsername(profile.username);
    if(profile.public&&(!validUsername(name)||name!==profile.username||typeof profile.displayName!=='string'||profile.displayName.length>48||profile.expires!==profile.ts+TTL))return json({error:'Invalid username or profile'},400);
    let who;try{who=recoverPersonal(profileMessage(host,profile),sig);}catch{return json({error:'Bad profile signature'},403);}
    if(who.address!==address)return json({error:'Bad profile signature'},403);
    const now=Date.now();
    const result=await this.state.storage.transaction(async tx=>{
      const old=await tx.get('owner:'+address);
      if(old&&old.ts>=profile.ts)return {error:'Profile update replayed',status:409};
      const occupied=profile.public?await tx.get('name:'+name):null;
      if(occupied&&occupied.address!==address&&occupied.reserveUntil>now)return {error:'Username unavailable',status:409};
      if(old?.username&&(!profile.public||old.username!==name)){
        const previous=await tx.get('name:'+old.username);
        if(previous?.address===address)await tx.put('name:'+old.username,{address,expires:0,reserveUntil:now+HOLD});
      }
      const record=profile.public?{...profile,sig,pubkey:who.pubkey,reserveUntil:profile.expires+HOLD}:{address,ts:profile.ts,expires:0,reserveUntil:now+HOLD};
      if(profile.public)await tx.put('name:'+name,record);
      await tx.put('owner:'+address,record);return {profile:profile.public?record:null};
    });
    const next=await this.state.storage.getAlarm();if(!next||next>now+86400000)await this.state.storage.setAlarm(now+86400000);
    return json(result,result.status||200);
  }
  alarm() {return this.serial(async()=>{let next=Infinity;for(const [key,value] of await this.state.storage.list()){if(value.reserveUntil<=Date.now())await this.state.storage.delete(key);else next=Math.min(next,value.reserveUntil);}if(next<Infinity)await this.state.storage.setAlarm(next);});}
}
