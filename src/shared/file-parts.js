import {LIMITS} from './protocol.js';
export const FILE_PART_SIZE=1024*1024;
export const FILE_MAX_PARTS=Math.ceil(LIMITS.maxFile/FILE_PART_SIZE);
export const FILE_MAX_CIPHER_PART=FILE_PART_SIZE+4096+16;
export const filePartAAD=(id,index,count,size)=>`keychat/file-parts/v1\n${id}\n${index}\n${count}\n${size}`;
export async function boundedBody(request,limit){
 const reader=request.body?.getReader();if(!reader)throw new Error('Missing body');let size=0;const parts=[];
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw new Error('Body too large');parts.push(value);}}
 catch(error){await reader.cancel().catch(()=>{});throw error;}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}return bytes;
}
