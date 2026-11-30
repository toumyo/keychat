// Run locally; redirect output to a private file. Never commit the private JWK.
import { webcrypto } from 'node:crypto';
const pair=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const privateJwk=await webcrypto.subtle.exportKey('jwk',pair.privateKey);
const pub=Buffer.from(await webcrypto.subtle.exportKey('raw',pair.publicKey)).toString('base64url');
console.log(JSON.stringify({VAPID_PUBLIC_KEY:pub,VAPID_PRIVATE_JWK:JSON.stringify(privateJwk)},null,2));
