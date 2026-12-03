// Lossless address interning. This is encoding, never a substitute for signature verification.
export const MAX_ADMISSION_CHANGES=128;
const actions=['mode','approve','reject','invite','revoke'],modes=['open','approval','invite'];
export function encodeAdmissionHistory(history){
 if(!history||!Array.isArray(history.changes)||history.changes.length>MAX_ADMISSION_CHANGES)throw new Error('Invalid group approval history');
 const addresses=[],index=new Map(),intern=value=>{if(value===null)return null;if(!index.has(value)){index.set(value,addresses.length);addresses.push(value);}return index.get(value);};
 const changes=history.changes.map(({change:c,sig})=>[actions.indexOf(c.action),intern(c.target),c.mode===null?null:modes.indexOf(c.mode),c.members.map(intern),c.version,c.previous,c.roleVersion,c.id,c.ts,sig]);
 return {format:'addresses-v1',mode:history.mode,addresses,changes};
}
export function decodeAdmissionHistory(history){
 if(!history?.format)return history;
 if(history.format!=='addresses-v1'||!Array.isArray(history.addresses)||history.addresses.length>4096||!history.addresses.every(a=>typeof a==='string'&&/^0x[0-9a-fA-F]{40}$/.test(a))||new Set(history.addresses).size!==history.addresses.length||!Array.isArray(history.changes)||history.changes.length>MAX_ADMISSION_CHANGES)throw new Error('Invalid compressed approval history');
 const address=index=>{if(index===null)return null;if(!Number.isInteger(index)||index<0||index>=history.addresses.length)throw new Error('Invalid approval address index');return history.addresses[index];};
 return {mode:history.mode,changes:history.changes.map(row=>{
  if(!Array.isArray(row)||row.length!==10||!Number.isInteger(row[0])||!actions[row[0]]||row[2]!==null&&(!Number.isInteger(row[2])||!modes[row[2]])||!Array.isArray(row[3])||row[3].length>32)throw new Error('Invalid compressed approval entry');
  return {change:{action:actions[row[0]],target:address(row[1]),mode:row[2]===null?null:modes[row[2]],members:row[3].map(address),version:row[4],previous:row[5],roleVersion:row[6],id:row[7],ts:row[8]},sig:row[9]};
 })};
}
