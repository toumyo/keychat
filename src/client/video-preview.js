import {readAttachment,checkCancelled} from './files.js';
export const canPreviewVideo=m=>['video/mp4','video/webm'].includes(m.mime)||/\.(mp4|webm)$/i.test(m.name||'');
// Check the container independently of the sender's filename/MIME. Codec support is the browser's responsibility.
export function videoType(raw){
 const text=(start,end)=>String.fromCharCode(...raw.subarray(start,end));
 if(raw.length>=16&&text(4,8)==='ftyp'){
  const size=new DataView(raw.buffer,raw.byteOffset,raw.byteLength).getUint32(0);
  if(size<16||size>4096||size>raw.length||size%4)throw new Error('Invalid video container');
  const brands=[text(8,12)];for(let i=16;i<size;i+=4)brands.push(text(i,i+4));
  if(brands.some(b=>['isom','iso2','mp41','mp42','avc1','M4V '].includes(b)))return 'video/mp4';
 }
 if(raw.length>=8&&text(0,4)===String.fromCharCode(0x1a,0x45,0xdf,0xa3)){
  const vint=offset=>{let n=1,mask=128;while(n<=8&&!(raw[offset]&mask)){n++;mask>>=1;}if(n>4||offset+n>raw.length)throw new Error('Invalid video container');let value=raw[offset]&(mask-1);for(let i=1;i<n;i++)value=value*256+raw[offset+i];return {n,value};};
  const header=vint(4),end=4+header.n+header.value;if(end>raw.length||end>4096)throw new Error('Invalid video container');
  for(let p=4+header.n;p<end;){const idStart=p,id=vint(p);p+=id.n;const size=vint(p);p+=size.n;if(p+size.value>end)throw new Error('Invalid video container');if(id.n===2&&raw[idStart]===0x42&&raw[idStart+1]===0x82&&text(p,p+size.value)==='webm')return 'video/webm';p+=size.value;}
 }
 throw new Error('Video preview supports MP4 and WebM only');
}
export async function previewVideo(message,options={}){
 const raw=await readAttachment(message,options);try{const mime=videoType(raw);checkCancelled(options.signal);return new Blob([raw],{type:mime});}finally{raw.fill(0);}
}
