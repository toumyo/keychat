import {isAddress,toChecksum} from './eth.js';
export const defaultInvitePolicy=()=>({mode:'all',blocked:[],allowed:[]});
export function normalizeInvitePolicy(value){
 if(!value||!['all','known','none'].includes(value.mode))throw new Error('Invalid invitation policy');
 const addresses=key=>{if(!Array.isArray(value[key])||value[key].length>128||!value[key].every(isAddress))throw new Error('Invalid invitation address list');return [...new Set(value[key].map(toChecksum))];};
 return {mode:value.mode,blocked:addresses('blocked'),allowed:addresses('allowed')};
}
export function permitsInvite(policy,address){
 const p=policy||defaultInvitePolicy();
 return !p.blocked.includes(address)&&p.mode!=='none'&&(p.mode==='all'||p.allowed.includes(address));
}
