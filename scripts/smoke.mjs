import assert from 'node:assert/strict';
const origin=process.argv[2]||'https://chat.toumyou.com';
const url=new URL(origin);assert.equal(url.protocol,'https:');
const home=await fetch(origin,{signal:AbortSignal.timeout(15000)});assert.equal(home.status,200);assert.ok(home.headers.get('content-security-policy')?.includes("object-src 'none'"));assert.match(home.headers.get('cache-control'),/no-store/);
const config=await (await fetch(origin+'/api/v2/config')).json();assert.equal(config.version,2);assert.equal(config.local,false);assert.ok(config.turnstile);assert.equal(config.release,'2.2.2');
assert.equal((await fetch(origin+'/api/room/test/ws')).status,426);
assert.equal((await fetch(origin+'/api/v2/room/'+'f'.repeat(64)+'/ws')).status,403);
assert.equal((await fetch(origin+'/api/v2/config',{headers:{Origin:'https://untrusted.example'}})).status,403);
console.log(JSON.stringify({ok:true,origin,release:config.release,deployment:config.deployment,features:config.features}));
