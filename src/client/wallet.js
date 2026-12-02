import { BrowserProvider } from 'ethers';
import { accountOf, kdf, enc, normalizePriv } from './crypto.js';
import { recoverPersonal, unhex, hex } from '../shared/eth.js';
export function walletMessage(origin, address) {
  return `KeyChat v2 dedicated chat identity\nOrigin: ${origin}\nWallet: ${address.toLowerCase()}\n\nThis deterministic signature is a SECRET used to derive a chat key.\nOnly sign on your trusted KeyChat origin. Never share this signature.\nThis does not authorize a transaction or asset transfer.`;
}
export async function walletLogin(provider = window.ethereum) {
  if (!provider) throw new Error('Install MetaMask or another Ethereum wallet');
  const [address] = await provider.request({ method:'eth_requestAccounts' });
  const message = walletMessage(location.origin,address);
  const sig = await provider.request({ method:'personal_sign', params:['0x'+hex(enc.encode(message)),address] });
  if (recoverPersonal(message,sig).address.toLowerCase() !== address.toLowerCase()) throw new Error('Wallet signature mismatch');
  const seed = kdf(unhex(sig),enc.encode(location.origin),'wallet-chat/'+address.toLowerCase());
  const priv = normalizePriv(hex(seed)); seed.fill(0);
  return { priv, wallet:address, account:accountOf(priv) };
}
export async function lookupENS(address) {
  if (!window.ethereum) return null;
  const provider = new BrowserProvider(window.ethereum);
  if ((await provider.getNetwork()).chainId !== 1n) return null;
  const name = await provider.lookupAddress(address);
  if (!name || (await provider.resolveName(name))?.toLowerCase() !== address.toLowerCase()) return null;
  return name;
}
export async function resolveENS(name) {
  if (!window.ethereum) throw new Error('ENS requires an Ethereum mainnet wallet provider');
  const provider = new BrowserProvider(window.ethereum);
  if ((await provider.getNetwork()).chainId !== 1n) throw new Error('Switch wallet to Ethereum mainnet');
  const address = await provider.resolveName(name); if (!address) throw new Error('ENS name not found'); return address;
}
