import {isAddress,toChecksum} from '../shared/eth.js';
export function normalizeContacts(value){
 if(!Array.isArray(value)||value.length>500)throw new Error('Invalid address book');const seen=new Set();
 return value.map(c=>{if(!c||!isAddress(c.address)||typeof c.name!=='string'||c.name.length>64)throw new Error('Invalid address book');const address=toChecksum(c.address);if(seen.has(address))throw new Error('Duplicate contact');seen.add(address);return {address,name:c.name.trim()};});
}
export function contactAddress(value,origin){
 if(typeof value!=='string'||value.length>500)throw new Error('Invalid contact address');value=value.trim();if(isAddress(value))return toChecksum(value);
 let url;try{url=new URL(value);}catch{throw new Error('Invalid contact address');}
 if(url.origin!==origin||url.pathname!=='/'||url.search||url.username||url.password||!/^#contact=0x[0-9a-fA-F]{40}$/.test(url.hash))throw new Error('Invalid contact address');
 return toChecksum(url.hash.slice(9));
}
export function contactLink(address,origin){if(!isAddress(address))throw new Error('Invalid contact address');return origin+'/#contact='+toChecksum(address);}
