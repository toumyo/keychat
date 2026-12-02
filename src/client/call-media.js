// Owns captures for one call. Disposed instances cannot attach late permission results.
export class CallMedia {
 constructor(pc,stream,{changed=()=>{},failed=()=>{}}={}){Object.assign(this,{pc,stream,changed,failed});this.closed=false;this.pending=new Set();this.display=null;this.preview=stream;}
 sender(kind){return this.pc.getSenders().find(s=>s.track?.kind===kind);}
 notify(){if(!this.closed)this.changed({stream:this.preview,sharing:!!this.display,busy:this.pending.size>0});}
 async share(){
  if(this.closed||this.pending.size||this.display)return;
  const sender=this.sender('video');if(!sender)throw new Error('Start a video call to share your screen');
  if(!navigator.mediaDevices?.getDisplayMedia)throw new Error('Screen sharing is unavailable in this browser');
  this.pending.add('screen');this.notify();let display;
  try{
   // Keep this call before any await: browsers require the user's transient activation.
   display=await navigator.mediaDevices.getDisplayMedia({video:{width:{ideal:1280},height:{ideal:720},frameRate:{ideal:15,max:30}},audio:false});
   if(this.closed)return;
   const track=display.getVideoTracks()[0];if(!track||track.readyState==='ended')throw new Error('Screen sharing ended');
   await sender.replaceTrack(track);if(this.closed)return;
   if(track.readyState==='ended'){await sender.replaceTrack(this.stream.getVideoTracks()[0]);return;}
   this.display=display;this.cameraEnabled=this.stream.getVideoTracks()[0].enabled;this.stream.getVideoTracks()[0].enabled=false;
   this.preview=new MediaStream([...this.stream.getAudioTracks(),track]);
   track.onended=()=>{this.stopSharing().catch(this.failed);};
  }finally{if(display!==this.display)display?.getTracks().forEach(t=>t.stop());this.pending.delete('screen');this.notify();}
 }
 async stopSharing(){
  const display=this.display;if(!display)return;
  this.display=null;for(const track of display.getTracks()){track.onended=null;track.stop();}
  const camera=this.stream.getVideoTracks()[0];if(camera)camera.enabled=this.cameraEnabled;
  this.preview=this.stream;this.pending.add('screen');this.notify();
  try{if(!this.closed)await this.sender('video')?.replaceTrack(camera||null);}
  catch(error){this.failed(error);throw error;}
  finally{this.pending.delete('screen');this.notify();}
 }
 async select(kind,deviceId){
  if(this.closed||this.pending.size||this.display)return;
  const sender=this.sender(kind),old=this.stream.getTracks().find(t=>t.kind===kind);
  if(!sender||!old)throw new Error('This call has no matching media track');
  this.pending.add(kind);this.notify();let captured;
  try{
   captured=await navigator.mediaDevices.getUserMedia({audio:kind==='audio'?{deviceId:{exact:deviceId}}:false,video:kind==='video'?{deviceId:{exact:deviceId}}:false});
   if(this.closed)return;const track=captured.getTracks().find(t=>t.kind===kind);if(!track)throw new Error('Media device unavailable');track.enabled=old.enabled;
   await sender.replaceTrack(track);if(this.closed)return;
   this.stream.removeTrack(old);this.stream.addTrack(track);old.stop();captured=null;this.preview=this.stream;
  }finally{captured?.getTracks().forEach(t=>t.stop());this.pending.delete(kind);this.notify();}
 }
 close(){this.closed=true;this.display?.getTracks().forEach(t=>{t.onended=null;t.stop();});this.display=null;this.stream.getTracks().forEach(t=>t.stop());}
}
