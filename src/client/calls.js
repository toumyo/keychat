import { randomId } from './crypto.js';
export class Calls {
  constructor({ show, ask, end }) { this.show = show; this.ask = ask; this.end = end; this.pc = null; this.pending = []; this.generation = 0; }
  async prepare(conv,id,video) {
    if (conv.kind !== 'dm') throw new Error('Calls require a private conversation');
    const generation = this.generation;
    this.conv = conv; this.id = id;
    const { iceServers } = await conv.sock.request('ice');
    if (generation !== this.generation) throw new Error('Call cancelled');
    const stream = await navigator.mediaDevices.getUserMedia({ audio:true,video:!!video });
    if (generation !== this.generation) { stream.getTracks().forEach(t=>t.stop()); throw new Error('Call cancelled'); }
    this.stream = stream;
    const pc = this.pc = new RTCPeerConnection({ iceServers });
    stream.getTracks().forEach(t=>pc.addTrack(t,stream));
    pc.ontrack = e=>this.show(stream,e.streams[0]);
    pc.onicecandidate = e=>{ if (e.candidate) conv.sendPayload({ type:'call',action:'ice',id,candidate:e.candidate.toJSON() }).catch(()=>{ if (this.pc === pc) this.close(); }); };
    pc.onconnectionstatechange = ()=>{ if (this.pc === pc && pc.connectionState === 'failed') this.close(); };
    this.show(stream,null);
    clearTimeout(this.timeout);
    this.timeout = setTimeout(()=>{ if (this.pc === pc && pc.connectionState !== 'connected') this.hangup().catch(()=>{}); },60000);
  }
  async flush() { for (const c of this.pending.splice(0)) await this.pc.addIceCandidate(c); }
  async start(conv,video) {
    if (this.pc || this.offering || this.incoming) throw new Error('A call is already active');
    this.offering = true; this.pending = [];
    try { await this.prepare(conv,randomId(),video); await this.pc.setLocalDescription(await this.pc.createOffer()); await conv.sendPayload({ type:'call',action:'offer',id:this.id,video:!!video,sdp:this.pc.localDescription.toJSON() }); }
    catch (e) { this.close(); throw e; } finally { this.offering = false; }
  }
  async receive(conv,m) {
    if (conv.kind !== 'dm') return;
    if (m.action === 'offer') {
      if (this.pc || this.offering || this.incoming) { await conv.sendPayload({ type:'call',action:'end',id:m.id }); return; }
      const incoming = this.incoming = { conv,id:m.id }; this.conv = conv; this.id = m.id; this.pending = [];
      this.timeout = setTimeout(()=>this.hangup().catch(()=>{}),60000);
      // No media permission request before explicit acceptance. ICE can arrive while the dialog is open.
      this.ask(conv,m,async accept=>{
        if (this.incoming !== incoming) return;
        if (!accept) { await this.hangup(); return; }
        this.offering = true;
        try { await this.prepare(conv,m.id,m.video); await this.pc.setRemoteDescription(m.sdp); await this.flush(); await this.pc.setLocalDescription(await this.pc.createAnswer()); await conv.sendPayload({ type:'call',action:'answer',id:m.id,sdp:this.pc.localDescription.toJSON() }); }
        catch { this.close(); } finally { this.incoming = null; this.offering = false; }
      }); return;
    }
    if (conv !== this.conv || m.id !== this.id) return;
    if (m.action === 'end') { this.close(); return; }
    if (m.action === 'answer' && this.pc) { await this.pc.setRemoteDescription(m.sdp); await this.flush(); }
    if (m.action === 'ice') { if (this.pc?.remoteDescription) await this.pc.addIceCandidate(m.candidate); else if (this.pending.length < 100) this.pending.push(m.candidate); }
  }
  async hangup() { const c = this.conv,id = this.id; this.close(); if (c) await c.sendPayload({ type:'call',action:'end',id }); }
  close() { ++this.generation; clearTimeout(this.timeout); this.stream?.getTracks().forEach(t=>t.stop()); this.pc?.close(); this.pc = null; this.stream = null; this.conv = null; this.incoming = null; this.pending = []; this.end(); }
}
