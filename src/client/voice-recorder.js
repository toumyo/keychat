export const VOICE_MAX_BYTES=8*1024*1024,VOICE_MAX_MS=120000;
export class VoiceRecorder {
 constructor({changed=()=>{},ready=()=>{},failed=()=>{}}={}){Object.assign(this,{changed,ready,failed});this.closed=false;this.chunks=[];this.size=0;}
 async start(){
  if(this.closed||this.starting||this.recorder)return;
  if(!globalThis.MediaRecorder||!navigator.mediaDevices?.getUserMedia)throw new Error('Voice recording is unavailable');
  this.starting=true;this.changed('Requesting microphone');
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});if(this.closed){stream.getTracks().forEach(t=>t.stop());return;}this.stream=stream;
   const mime=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t));if(!mime)throw new Error('Voice recording is unavailable');
   const recorder=this.recorder=new MediaRecorder(stream,{mimeType:mime,audioBitsPerSecond:64000});
   recorder.ondataavailable=e=>{if(this.closed||!e.data.size)return;this.size+=e.data.size;if(this.size>VOICE_MAX_BYTES){this.close();this.failed(new Error('Voice recording is too large'));return;}this.chunks.push(e.data);};
   recorder.onerror=()=>{this.close();this.failed(new Error('Voice recording failed'));};
   recorder.onstop=()=>{this.release();if(this.closed)return;const blob=new Blob(this.chunks,{type:mime});this.chunks=[];if(!blob.size){this.failed(new Error('Voice recording is empty'));return;}this.ready(blob);};
   recorder.start(250);this.changed('Recording voice');this.timer=setTimeout(()=>this.stop(),VOICE_MAX_MS);
  }catch(error){this.close();throw error;}finally{this.starting=false;}
 }
 release(){clearTimeout(this.timer);this.stream?.getTracks().forEach(t=>t.stop());this.stream=null;}
 stop(){if(this.closed||!this.recorder||this.recorder.state==='inactive')return;this.changed('Preparing voice preview');this.recorder.stop();this.release();}
 close(){this.closed=true;this.release();if(this.recorder?.state==='recording'||this.recorder?.state==='paused')this.recorder.stop();this.chunks=[];}
}
export function audioType(raw){
 if(raw.length>=4&&raw[0]===0x1a&&raw[1]===0x45&&raw[2]===0xdf&&raw[3]===0xa3)return 'audio/webm';
 if(raw.length>=4&&String.fromCharCode(...raw.subarray(0,4))==='OggS')return 'audio/ogg';
 if(raw.length>=12&&String.fromCharCode(...raw.subarray(4,8))==='ftyp')return 'audio/mp4';
 throw new Error('Unsupported voice recording');
}
