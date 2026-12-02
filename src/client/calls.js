import { randomId } from './crypto.js';
import { CallMedia } from './call-media.js';
export class Calls {
  constructor({show,ask,end,status=()=>{},mediaChanged=()=>{}}){Object.assign(this,{show,ask,end,status,mediaChanged});this.pc=null;this.pending=[];this.generation=0;this.receiveTail=Promise.resolve();}
  async prepare(conv,id,video){
    if(conv.kind!=='dm')throw new Error('Calls require a private conversation');
    const generation=this.generation;this.conv=conv;this.id=id;this.outgoing=[];this.signaled=false;this.restarts=0;this.remoteRestart=0;
    this.status('Connecting call…');const {iceServers}=await conv.sock.request('ice');
    if(generation!==this.generation)throw new Error('Call cancelled');
    const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:!!video});
    if(generation!==this.generation){stream.getTracks().forEach(t=>t.stop());throw new Error('Call cancelled');}
    this.stream=stream;const pc=this.pc=new RTCPeerConnection({iceServers});stream.getTracks().forEach(t=>pc.addTrack(t,stream));
    this.media=new CallMedia(pc,stream,{changed:state=>{if(this.pc===pc){this.show(state.stream,null);this.mediaChanged(state);}},failed:()=>{if(this.pc===pc)this.hangup('Call failed. Check network or TURN configuration.').catch(()=>{});}});
    pc.ontrack=e=>{if(this.pc===pc)this.show(this.media.preview,e.streams[0]);};
    pc.onicecandidate=e=>{if(!e.candidate||this.pc!==pc)return;const payload={type:'call',action:'ice',id,candidate:e.candidate.toJSON()};if(!this.signaled)this.outgoing.push(payload);else conv.sendPayload(payload).catch(()=>{if(this.pc===pc)this.close('Call failed. Check network or TURN configuration.');});};
    pc.onconnectionstatechange=()=>{
      if(this.pc!==pc)return;const state=pc.connectionState;
      if(state==='connected'){clearTimeout(this.timeout);clearTimeout(this.reconnectTimer);this.status('Call connected');}
      if(state==='disconnected'){this.status('Reconnecting call…');clearTimeout(this.reconnectTimer);this.reconnectTimer=setTimeout(()=>this.restart().catch(()=>this.close('Call failed. Check network or TURN configuration.')),8000);}
      if(state==='failed')this.restart().catch(()=>this.close('Call failed. Check network or TURN configuration.'));
    };
    this.show(stream,null);this.media.notify();this.deadline(pc);
  }
  deadline(pc){clearTimeout(this.timeout);this.timeout=setTimeout(()=>{if(this.pc===pc&&pc.connectionState!=='connected')this.hangup('Call failed. Check network or TURN configuration.').catch(()=>{});},60000);}
  async announce(payload){const pc=this.pc;await this.conv.sendPayload(payload);if(this.pc!==pc)return;this.signaled=true;for(const item of this.outgoing.splice(0))await this.conv.sendPayload(item);}
  async flush(){for(const c of this.pending.splice(0))await this.pc.addIceCandidate(c);}
  async start(conv,video){
    if(this.pc||this.offering||this.incoming)throw new Error('A call is already active');
    const generation=this.generation;this.offering=true;this.pending=[];this.initiator=true;
    try{await this.prepare(conv,randomId(),video);await this.pc.setLocalDescription(await this.pc.createOffer());await this.announce({type:'call',action:'offer',id:this.id,video:!!video,sdp:this.pc.localDescription.toJSON()});}
    catch(error){if(this.generation===generation)this.close();throw error;}finally{if(this.generation===generation)this.offering=false;}
  }
  receive(conv,m){const task=this.receiveTail.then(()=>this.handle(conv,m));this.receiveTail=task.catch(()=>{});return task;}
  async handle(conv,m){
    if(conv.kind!=='dm'||typeof m.id!=='string')return;
    if(m.action==='offer'){
      if(this.pc||this.offering||this.incoming){await conv.sendPayload({type:'call',action:'end',id:m.id});return;}
      const incoming=this.incoming={conv,id:m.id};this.conv=conv;this.id=m.id;this.pending=[];this.initiator=false;
      this.timeout=setTimeout(()=>this.hangup().catch(()=>{}),60000);
      this.ask(conv,m,async accept=>{
        if(this.incoming!==incoming)return;if(!accept){await this.hangup();return;}
        const generation=this.generation;this.offering=true;
        try{await this.prepare(conv,m.id,m.video);await this.pc.setRemoteDescription(m.sdp);await this.flush();await this.pc.setLocalDescription(await this.pc.createAnswer());await this.announce({type:'call',action:'answer',id:m.id,sdp:this.pc.localDescription.toJSON()});}
        catch{if(this.generation===generation)this.close('Call failed. Check network or TURN configuration.');}finally{if(this.generation===generation){this.incoming=null;this.offering=false;}}
      });return;
    }
    if(conv!==this.conv||m.id!==this.id)return;
    if(m.action==='end'){this.close();return;}
    if(m.action==='answer'&&this.pc){await this.pc.setRemoteDescription(m.sdp);await this.flush();}
    if(m.action==='ice'){if(this.pc?.remoteDescription)await this.pc.addIceCandidate(m.candidate);else if(this.pending.length<100)this.pending.push(m.candidate);}
    if(m.action==='restart-request'&&this.initiator)await this.restart();
    if(m.action==='reoffer'&&this.pc&&!this.initiator&&Number.isInteger(m.revision)&&m.revision>this.remoteRestart&&m.revision<=2){
      this.remoteRestart=m.revision;this.status('Reconnecting call…');this.signaled=false;this.outgoing=[];
      await this.pc.setRemoteDescription(m.sdp);await this.flush();await this.pc.setLocalDescription(await this.pc.createAnswer());await this.announce({type:'call',action:'reanswer',id:this.id,revision:m.revision,sdp:this.pc.localDescription.toJSON()});this.deadline(this.pc);if(this.pc.connectionState==='connected')this.status('Call connected');
    }
    if(m.action==='reanswer'&&this.pc&&this.initiator&&m.revision===this.restarts&&this.pc.signalingState==='have-local-offer'){await this.pc.setRemoteDescription(m.sdp);await this.flush();if(this.pc.connectionState==='connected')this.status('Call connected');}
  }
  async restart(){
    const pc=this.pc;if(!pc||this.restarting)return;
    if(this.restarts>=2)return this.hangup('Call failed. Check network or TURN configuration.');
    this.status('Reconnecting call…');this.restarting=true;
    try{
      if(!this.initiator){this.restarts++;await this.conv.sendPayload({type:'call',action:'restart-request',id:this.id});this.deadline(pc);return;}
      if(pc.signalingState!=='stable')return;
      this.restarts++;this.signaled=false;this.outgoing=[];
      pc.restartIce();await pc.setLocalDescription(await pc.createOffer({iceRestart:true}));await this.announce({type:'call',action:'reoffer',id:this.id,revision:this.restarts,sdp:pc.localDescription.toJSON()});this.deadline(pc);
    }finally{this.restarting=false;}
  }
  toggle(kind){if(kind==='video'&&this.media?.display)return false;const tracks=this.stream?.getTracks().filter(t=>t.kind===kind)||[];if(!tracks.length)return false;const enabled=!tracks[0].enabled;tracks.forEach(t=>t.enabled=enabled);return enabled;}
  async hangup(reason){const c=this.conv,id=this.id;this.close(reason);if(c)await c.sendPayload({type:'call',action:'end',id});}
  close(reason){++this.generation;clearTimeout(this.timeout);clearTimeout(this.reconnectTimer);this.media?.close();this.media=null;this.stream?.getTracks().forEach(t=>t.stop());this.pc?.close();this.pc=null;this.stream=null;this.conv=null;this.incoming=null;this.pending=[];this.outgoing=[];this.offering=false;this.restarting=false;this.end(reason);}
}
