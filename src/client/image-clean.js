import { imageInfo,checkCancelled } from './files.js';
import { LIMITS } from '../shared/protocol.js';
// Re-encode pixels rather than copy ancillary chunks (EXIF/XMP/comments).
export async function cleanImage(file,{signal}={}){
 if(file.size>LIMITS.maxFile)throw new Error('Maximum attachment size is 10 MiB');
 checkCancelled(signal);const raw=new Uint8Array(await file.arrayBuffer());let bitmap;
 try{
  const {mime}=imageInfo(raw);checkCancelled(signal);
  bitmap=await createImageBitmap(new Blob([raw],{type:mime}),{imageOrientation:'from-image'});checkCancelled(signal);
  if(!bitmap.width||!bitmap.height||bitmap.width>4096||bitmap.height>4096)throw new Error('Image too large to preview');
  const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;canvas.getContext('2d').drawImage(bitmap,0,0);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Image cleanup failed')),mime,0.92));canvas.width=canvas.height=0;checkCancelled(signal);
  if(blob.size>LIMITS.maxFile)throw new Error('Maximum attachment size is 10 MiB');
  return new File([blob],mime==='image/png'?'image.png':'image.jpg',{type:mime});
 }finally{raw.fill(0);bitmap?.close();}
}
