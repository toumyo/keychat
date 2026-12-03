import { readFile } from 'node:fs/promises';
import { test,expect } from '@playwright/test';
import { newPrivateKey,accountOf } from '../../src/client/crypto.js';
let contextNumber=0;
async function context(browser){const c=await browser.newContext({permissions:['camera','microphone'],extraHTTPHeaders:{'CF-Connecting-IP':'192.0.2.'+(++contextNumber)}});await c.addInitScript(()=>{if(!localStorage.getItem('keychat.language'))localStorage.setItem('keychat.language','en');});return c;}
async function login(page,key,saved=false){if(process.env.DEBUG_WIRE){const label=accountOf(key).address.slice(0,8);page.on('websocket',ws=>{for(const direction of ['framesent','framereceived'])ws.on(direction,event=>{try{const d=JSON.parse(event.payload);console.log(label,direction,d.t,d.kind,d.header,d.error,d.from?.slice(0,8),d.to?.slice(0,8));}catch{}});});}await page.goto('/');await page.locator('#privInput').fill(key);if(saved){await page.locator('#saveMode').selectOption('password');await page.locator('#localPassword').fill('local-secret-password-123');}await page.locator('.login-submit').click();await expect(page.locator('#app')).toBeVisible();}
async function room(page,name,offline=false,approval=false){await page.locator('#newRoom').click();await page.locator('#roomName').fill(name);await page.locator('#roomPass').fill('room-secret-password');if(offline)await page.locator('#roomOffline').check();await page.locator('#roomApproval').setChecked(approval);await page.locator('#roomForm button.primary').click();await expect(page.locator('#roomDialog')).not.toBeVisible();await expect(page.locator('#chat')).toBeVisible();await expect(page.locator('#send')).toBeEnabled({timeout:15000});}
async function send(page,text){await page.locator('#text').fill(text);await page.locator('#send').click();}
test('group chat, safe Markdown, attachments, themes, translations and mobile',async({browser})=>{
 const ca=await context(browser),cb=await context(browser);const a=await ca.newPage(),b=await cb.newPage();const errors=[];a.on('pageerror',e=>errors.push(e.message));b.on('pageerror',e=>errors.push(e.message));
 try {
 await login(a,newPrivateKey());await login(b,newPrivateKey());const name='Weekend plans';await room(a,name);await room(b,name);
 await send(a,'Hey! A little space for our weekend plans. 🌿');await expect(b.locator('#messages')).toContainText('weekend plans');
 await send(b,'Sounds good. Coffee, a walk, and **no notifications**?');await expect(a.locator('#messages')).toContainText('Coffee');
 await send(a,'Perfect. Just between us. ☕');await expect(b.locator('#messages')).toContainText('Just between us');
 for(const theme of ['wechat','qq','imessage']){await a.locator('#settings').click();await a.locator('#theme').selectOption(theme);await a.locator('#settingsDialog [data-close]').click();await a.screenshot({path:'docs/screenshots/'+theme+'.png'});}
 await send(b,'<img src=x onerror="window.pwned=1"> [unsafe](javascript:alert(1))');await expect(a.locator('#messages')).toContainText('unsafe');expect(await a.evaluate(()=>window.pwned)).toBeUndefined();expect(await a.locator('#messages img').count()).toBe(0);expect(await a.locator('#messages a[href^="javascript:"]').count()).toBe(0);
 await a.locator('#fileInput').setInputFiles({name:'private-note.txt',mimeType:'text/plain',buffer:Buffer.from('a private attachment')});await expect(b.locator('.file-card')).toContainText('private-note.txt',{timeout:15000});const downloadPromise=b.waitForEvent('download',{timeout:10000});await b.locator('.file-card').click();const download=await downloadPromise;expect(download.suggestedFilename()).toBe('private-note.txt');
 await a.locator('#settings').click();await a.locator('#language').selectOption('ja');await expect(a.locator('#settingsDialog h2')).toHaveText('あなたらしくカスタマイズ');await a.locator('#language').selectOption('zh');await expect(a.locator('#settingsDialog h2')).toHaveText('让这里更像你');await a.locator('#settingsDialog [data-close]').click();
 await a.setViewportSize({width:390,height:844});expect(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await expect(a.locator('#notice')).not.toBeVisible({timeout:10000});await a.screenshot({path:'docs/screenshots/mobile.png'});
 await a.locator('#back').click();await expect(a.locator('.sidebar')).toBeVisible();expect(errors).toEqual([]);
 }finally{await ca.close();await cb.close();}
});
test('login waits for authenticated inbox before advertising a live session',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage(),b=await cb.newPage(),B=newPrivateKey();
 try{
  await login(a,newPrivateKey());
  await b.addInitScript(()=>{
   const NativeWebSocket=window.WebSocket;
   window.WebSocket=class extends NativeWebSocket {
    send(data){
     if(this.url.includes('/inbox/')&&JSON.parse(data).t==='auth'){
      window.releaseInboxAuthentication=()=>super.send(data);return;
     }
     super.send(data);
    }
   };
  });
  await b.goto('/');await b.locator('#privInput').fill(B);await b.locator('.login-submit').click();
  await expect.poll(()=>b.evaluate(()=>typeof window.releaseInboxAuthentication)).toBe('function');
  await expect(b.locator('#app')).toBeHidden();
  await b.evaluate(()=>window.releaseInboxAuthentication());await expect(b.locator('#app')).toBeVisible();
  await a.locator('#newDM').click();await a.locator('#dmAddr').fill(accountOf(B).address);await a.locator('#dmForm button.primary').click();
  await b.locator('#invites button.primary').click();await expect(b.locator('#send')).toBeEnabled({timeout:15000});
 }finally{await ca.close();await cb.close();}
});
test('authenticated DM double-ratchet handshake, safety code and encrypted aliases',async({browser})=>{
 const ca=await context(browser),cb=await context(browser);const a=await ca.newPage(),b=await cb.newPage();const A=newPrivateKey(),B=newPrivateKey();
 try{await login(a,A);await login(b,B);
 await a.locator('#newDM').click();await a.locator('#dmAddr').fill(accountOf(B).address);await a.locator('#dmForm button.primary').click();await b.locator('#invites button.primary').click();
 await expect(a.locator('#send')).toBeEnabled({timeout:15000});await expect(b.locator('#send')).toBeEnabled({timeout:15000});
 await send(a,'A private hello');await expect(b.locator('#messages')).toContainText('A private hello');await send(b,'A private reply');await expect(a.locator('#messages')).toContainText('A private reply');
 await a.locator('#safety').click();await b.locator('#safety').click();expect(await a.locator('#safetyCode').textContent()).toEqual(await b.locator('#safetyCode').textContent());await a.locator('#safetyDialog [data-close]').click();await b.locator('#safetyDialog [data-close]').click();
 await a.locator('#nickname').click();await a.locator('#aliasInput').fill('Private Friend');await a.locator('#aliasForm button').click();await expect(a.locator('#chatTitle')).toHaveText('Private Friend');const storage=await a.evaluate(()=>JSON.stringify(localStorage));expect(storage).not.toContain(A);expect(storage).not.toContain('Private Friend');
 // Delay acceptance until ICE has arrived; cameras must remain unopened before acceptance.
 await a.locator('#videoCall').click();await expect(b.locator('#invites')).toContainText('Incoming video call');
 await expect(b.locator('#callPanel')).not.toBeVisible();await b.waitForTimeout(1200);await b.locator('#invites button.primary').click();
 await expect.poll(()=>b.locator('#remoteVideo').evaluate(v=>v.videoWidth),{timeout:15000}).toBeGreaterThan(0);
 await expect.poll(()=>a.locator('#remoteVideo').evaluate(v=>v.videoWidth),{timeout:15000}).toBeGreaterThan(0);
 await a.locator('#callMute').click();expect(await a.locator('#localVideo').evaluate(v=>v.srcObject.getAudioTracks()[0].enabled)).toBe(false);await a.locator('#callMute').click();await a.locator('#callCamera').click();expect(await a.locator('#localVideo').evaluate(v=>v.srcObject.getVideoTracks()[0].enabled)).toBe(false);await a.locator('#callCamera').click();await a.locator('#callReconnect').click();await expect(a.locator('#callStatus')).toHaveText('Call connected',{timeout:15000});
 // Synthetic capture verifies WebRTC replacement; native OS picker still needs real-device acceptance.
 await a.evaluate(()=>{navigator.mediaDevices.getDisplayMedia=async()=>{const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;const ctx=canvas.getContext('2d');ctx.fillStyle='#ff0000';ctx.fillRect(0,0,320,180);window.testScreen=canvas.captureStream(15);window.testScreenCanvas=canvas;return window.testScreen;};});
 await a.locator('#callShare').click();await expect(a.locator('#callShare')).toHaveText('Stop sharing');await expect(a.locator('#screenShareHint')).toBeVisible();
 await expect.poll(()=>b.locator('#remoteVideo').evaluate(v=>v.videoWidth),{timeout:15000}).toBe(320);
 await a.evaluate(()=>{const track=window.testScreen.getVideoTracks()[0];track.stop();track.dispatchEvent(new Event('ended'));});
 await expect(a.locator('#callShare')).toHaveText('Share screen');await expect(a.locator('#screenShareHint')).toBeHidden();
 await expect.poll(()=>b.locator('#remoteVideo').evaluate(v=>v.videoWidth),{timeout:15000}).toBeGreaterThan(320);
 await a.locator('#callDevices').click();await expect(a.locator('#callDeviceOptions')).toBeVisible();
 await a.locator('#callShare').click();await expect(a.locator('#callShare')).toHaveText('Stop sharing');
 await a.locator('#hangup').click();await expect(b.locator('#callPanel')).not.toBeVisible();
 expect(await a.evaluate(()=>window.testScreen.getTracks().every(t=>t.readyState==='ended'))).toBe(true);
 expect(await a.locator('#localVideo').evaluate(v=>v.srcObject)).toBeNull();

 }finally{await ca.close();await cb.close();}
});
test('saved offline group session resumes after page closure and decrypts queued messages',async({browser})=>{
 const ca=await context(browser),cb=await context(browser);const a=await ca.newPage();let b=await cb.newPage();const A=newPrivateKey(),B=newPrivateKey();
 try{await login(a,A,true);await login(b,B,true);const name='Saved room '+Date.now();await room(a,name,true);await room(b,name,true);await send(a,'Before sleep');await expect(b.locator('#messages')).toContainText('Before sleep');await b.close();await send(a,'While you were away');
 b=await cb.newPage();await b.goto('/');await b.locator('#localPassword').fill('local-secret-password-123');await b.locator('#unlock').click();await expect(b.locator('#messages')).toContainText('While you were away',{timeout:15000});
 expect(await b.evaluate(()=>JSON.stringify(localStorage))).not.toContain(B);await send(b,'Back online');await expect(a.locator('#messages')).toContainText('Back online');
 }finally{await ca.close();await cb.close();}
});
test('login screenshots and legacy migration never automatically logs in plaintext key',async({browser})=>{
 const c=await context(browser),page=await c.newPage(),key=newPrivateKey();try{await page.goto('/');await expect(page.locator('#login')).toBeVisible();await expect(page.locator('#login')).toHaveCSS('display','grid');await expect(page.locator('#login .login-submit')).toHaveCSS('border-radius','10px');await page.screenshot({path:'docs/screenshots/login.png'});await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await page.screenshot({path:'docs/screenshots/login-mobile.png'});await page.setViewportSize({width:1440,height:960});await page.evaluate(k=>localStorage.setItem('keychat.priv',k),key);await page.reload();await expect(page.locator('#login')).toBeVisible();await page.locator('#migrate').click();await page.locator('#localPassword').fill('migration-password-123');await page.locator('.login-submit').click();await expect(page.locator('#app')).toBeVisible();expect(await page.evaluate(()=>localStorage.getItem('keychat.priv'))).toBeNull();expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain(key);}finally{await c.close();}
});

test('saved private ratchet resumes offline delivery without reusing the handshake secret',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage();let b=await cb.newPage();const A=newPrivateKey(),B=newPrivateKey();
 try{await login(a,A,true);await login(b,B,true);await a.locator('#newDM').click();await a.locator('#dmAddr').fill(accountOf(B).address);await a.locator('#dmOffline').check();await a.locator('#dmForm button.primary').click();await b.locator('#invites button.primary').click();await expect(a.locator('#send')).toBeEnabled({timeout:15000});await send(a,'Private before sleep');await expect(b.locator('#messages')).toContainText('Private before sleep');await send(b,'Ratchet confirmed');await expect(a.locator('#messages')).toContainText('Ratchet confirmed');await b.close();await send(a,'Private while away');b=await cb.newPage();await b.goto('/');await b.locator('#localPassword').fill('local-secret-password-123');await b.locator('#unlock').click();await expect(b.locator('#messages')).toContainText('Private while away',{timeout:15000});await send(b,'Private resumed');await expect(a.locator('#messages')).toContainText('Private resumed');}finally{await ca.close();await cb.close();}
});

test('optional username search, unique claims and withdrawal',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage(),b=await cb.newPage(),username='user_'+Date.now();
 try{
  await login(a,newPrivateKey());await login(b,newPrivateKey());
  await a.locator('#settings').click();await a.locator('#publicProfile').click();await expect(a.locator('#profileVisible')).not.toBeChecked();
  await a.locator('#profileVisible').check();await a.locator('#profileUsername').fill(username);await a.locator('#profileName').fill('Searchable Friend');await a.locator('#profileForm .primary').click();await expect(a.locator('#profileDialog')).not.toBeVisible();
  await b.locator('#newDM').click();await b.locator('#dmAddr').fill('@'+username.toUpperCase());await b.locator('#lookupUsername').click();await expect(b.locator('#usernameResult')).toContainText('Searchable Friend');await b.locator('#usernameResult button').click();await a.locator('#settingsDialog [data-close]').click();await a.locator('#invites button.primary').click();await expect(b.locator('#send')).toBeEnabled({timeout:15000});await send(b,'Found through username');await expect(a.locator('#messages')).toContainText('Found through username');
  await b.locator('#settings').click();await b.locator('#publicProfile').click();await b.locator('#profileVisible').check();await b.locator('#profileUsername').fill(username);await b.locator('#profileForm .primary').click();await expect(b.locator('#notice')).toHaveText('Username unavailable');await b.locator('#profileDialog [data-close]').click();await b.locator('#settingsDialog [data-close]').click();
  await a.locator('#settings').click();await a.locator('#publicProfile').click();await a.locator('#profileVisible').uncheck();await a.locator('#profileForm .primary').click();await expect(a.locator('#profileDialog')).not.toBeVisible();
  await b.locator('#newDM').click();await b.locator('#dmAddr').fill('@'+username);await b.locator('#lookupUsername').click();await expect(b.locator('#notice')).toHaveText('Username not found');await expect(b.locator('#usernameResult')).toBeEmpty();
 }finally{await ca.close();await cb.close();}
});

test('encrypted history and offline outbox survive reload and deliver once',async({browser})=>{
 const ca=await context(browser),cb=await context(browser);let a=await ca.newPage();const b=await cb.newPage(),A=newPrivateKey();
 try{
  await login(a,A,true);await login(b,newPrivateKey(),true);const name='Reliable '+Date.now();await room(a,name,true);await room(b,name,true);
  await a.locator('#historySettings').click();await a.locator('#keepHistory').check();await a.locator('#historyForm .primary').click();await expect(a.locator('#historyDialog')).not.toBeVisible();
  await send(a,'Saved encrypted history');await expect(b.locator('#messages')).toContainText('Saved encrypted history');await expect(a.locator('#messages')).toContainText('Received by a device');
  await ca.setOffline(true);await a.evaluate(()=>window.dispatchEvent(new Event('offline')));await expect(a.locator('#chatStatus')).toHaveText('Connecting…');await send(a,'Queued through reload');await expect(a.locator('#messages')).toContainText('Queued');
  const snapshot=await a.evaluate(async()=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('keychat-local-v1');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});return await new Promise(resolve=>{const r=db.transaction('snapshots').objectStore('snapshots').getAll();r.onsuccess=()=>{resolve(JSON.stringify(r.result));db.close();};});});expect(snapshot).not.toContain('Saved encrypted history');expect(snapshot).not.toContain('Queued through reload');expect(snapshot).not.toContain(A);
  await a.close();await ca.setOffline(false);a=await ca.newPage();await a.goto('/');await a.locator('#localPassword').fill('local-secret-password-123');await a.locator('#unlock').click();await expect(a.locator('#messages')).toContainText('Saved encrypted history');await expect(b.locator('#messages')).toContainText('Queued through reload',{timeout:15000});await expect(b.locator('.bubble').filter({hasText:'Queued through reload'})).toHaveCount(1);
  await a.locator('#messageSearch').fill('Saved encrypted');await expect(a.locator('#messages')).toContainText('Saved encrypted history');await expect(a.locator('#messages')).not.toContainText('Queued through reload');
 }finally{await ca.close();await cb.close();}
});

test('AI bridge controls the real client only within explicit grants',async({browser})=>{
 const {createBridge}=await import('../../src/ai/bridge.mjs');const bridge=await createBridge({port:0,origin:'http://127.0.0.1:8791'});
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage(),b=await cb.newPage();
 const call=async(method,args={})=>{const r=await fetch('http://127.0.0.1:'+bridge.port+'/v1/call',{method:'POST',headers:{Authorization:'Bearer '+bridge.apiToken,'Content-Type':'application/json'},body:JSON.stringify({method,args})});return {status:r.status,...await r.json()};};
 const connect=async()=>{await a.locator('#aiPort').fill(String(bridge.port));await a.locator('#aiPairCode').fill(bridge.browserToken);await a.locator('#aiForm .primary').click();await expect(a.locator('#aiStatus')).toHaveText('AI connected');};
 try{
  await login(a,newPrivateKey());await login(b,newPrivateKey());const name='Agent '+Date.now();await room(a,name);await room(b,name);await send(b,'Authorized local message');await expect(a.locator('#messages')).toContainText('Authorized local message');await send(b,'Authorized local second');await expect(a.locator('#messages')).toContainText('Authorized local second');
  await a.locator('#settings').click();await a.locator('#aiSettings').click();await connect();const list=await call('list_conversations'),id=list.result.conversations[0].id;expect((await call('read_messages',{conversationId:id})).result.messages.some(m=>m.text==='Authorized local message')).toBe(true);
  const searchArgs={conversationId:id,query:'Authorized local',messageType:'text',from:await b.locator('#meAddr').textContent(),limit:1};const newest=await call('search_messages',searchArgs);expect(newest.result.messages[0].text).toBe('Authorized local second');expect(newest.result.nextCursor).toBeTruthy();const older=await call('search_messages',{...searchArgs,before:newest.result.nextCursor});expect(older.result.messages[0].text).toBe('Authorized local message');expect(older.result.nextCursor).toBeNull();expect((await call('search_messages',{...searchArgs,messageType:'private_key'})).status).toBe(400);
  const args={conversationId:id,text:'Sent by the authorized assistant',idempotencyKey:'browser_agent_123'};expect((await call('send_message',args)).status).toBe(400);expect((await call('read_messages',{conversationId:'room:unapproved'})).status).toBe(400);
  await a.locator('#aiRevoke').click();await expect(a.locator('#aiStatus')).toHaveText('AI disconnected');await a.locator('#aiSend').check();await connect();
  const sent=await call('send_message',args);expect(sent.status).toBe(200);await expect(b.locator('#messages')).toContainText(args.text);await expect.poll(async()=>(await call('get_message_status',{conversationId:id,messageId:sent.result.messageId})).result.status).toBe('delivered');expect((await call('send_message',args)).status).toBe(200);await expect(b.locator('.bubble').filter({hasText:args.text})).toHaveCount(1);
  await a.locator('#aiRevoke').click();await expect.poll(async()=>(await call('get_status')).status).toBe(400);
 }finally{await ca.close();await cb.close();await bridge.close();}
});

test('conversation privacy controls persist encrypted and suppress optional signals',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage(),b=await cb.newPage();
 try{
  await login(a,newPrivateKey(),true);await login(b,newPrivateKey(),true);const name='Privacy '+Date.now();await room(a,name,true);await room(b,name,true);
  await a.locator('#conversationSettings').click();await a.locator('#pinConversation').check();await a.locator('#muteConversation').check();await a.locator('#shareTyping').uncheck();await a.locator('#shareReceipts').uncheck();await a.locator('#conversationSettingsForm .primary').click();await expect(a.locator('#conversationSettingsDialog')).not.toBeVisible();
  await expect(a.locator('#convs')).toContainText('Pinned');await expect(a.locator('#convs')).toContainText('Muted');
  await a.locator('#text').fill('Private typing');await send(b,'No device receipt');await expect(a.locator('#messages')).toContainText('No device receipt');await expect(b.locator('#messages')).toContainText('Relay accepted');await expect(b.locator('#typing')).toBeEmpty();
  await send(a,'Still communicating');await expect(b.locator('#messages')).toContainText('Still communicating');await expect(b.locator('.message').filter({hasText:'No device receipt'})).not.toContainText('Received by a device');
  await room(a,'Another '+Date.now());await expect(a.locator('#convs .conversation').first()).toContainText(name);
  await send(b,'muted mention @'+await a.locator('#meAddr').textContent());await expect(a.locator('#convs .conversation').first()).toContainText('muted mention');await expect(a.locator('#notice')).not.toHaveText(/You were mentioned/);await expect(a.locator('#convs .conversation').first().locator('.badge')).toHaveCount(0);
  await a.reload();await a.locator('#localPassword').fill('local-secret-password-123');await a.locator('#unlock').click();await expect(a.locator('#app')).toBeVisible();await a.locator('#convs .conversation').first().click();await a.locator('#conversationSettings').click();await expect(a.locator('#pinConversation')).toBeChecked();await expect(a.locator('#muteConversation')).toBeChecked();await expect(a.locator('#shareTyping')).not.toBeChecked();await expect(a.locator('#shareReceipts')).not.toBeChecked();
  await a.locator('#shareTyping').check();await a.locator('#shareReceipts').check();await a.locator('#conversationSettingsForm .primary').click();await expect(a.locator('#conversationSettingsDialog')).not.toBeVisible();await expect(a.locator('#chatStatus')).toContainText('End-to-end encrypted',{timeout:15000});await a.locator('#text').fill('Visible typing');await expect(b.locator('#typing')).toContainText('typing');await send(b,'Device receipt enabled');await expect(b.locator('#messages')).toContainText('Received by a device');
 }finally{await ca.close();await cb.close();}
});

test('blocked private messages stay hidden across reload and unblocking preserves the ratchet',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage(),b=await cb.newPage(),A=newPrivateKey(),B=newPrivateKey();
 const privacy=async()=>{await a.locator('#settings').click();await a.locator('#privacySettings').click();};
 try{
  await login(a,A,true);await login(b,B,true);await b.locator('#newDM').click();await b.locator('#dmAddr').fill(accountOf(A).address);await b.locator('#dmForm button.primary').click();await a.locator('#invites button.primary').click();await expect(a.locator('#send')).toBeEnabled({timeout:15000});await send(b,'Before blocking');await expect(a.locator('#messages')).toContainText('Before blocking');
  await privacy();await a.locator('#blockAddress').fill(accountOf(B).address);await a.locator('#blockPerson').click();await expect(a.locator('#blockedPeople')).toContainText(accountOf(B).address);await a.locator('#privacyDialog [data-close]').click();await a.locator('#settingsDialog [data-close]').click();await expect(a.locator('#send')).toBeDisabled();await expect(a.locator('#videoCall')).toBeDisabled();
  await send(b,'Hidden while blocked');await expect(b.locator('#messages')).toContainText('Relay accepted');await expect(a.locator('#messages')).not.toContainText('Hidden while blocked');
  await a.reload();await a.locator('#localPassword').fill('local-secret-password-123');await a.locator('#unlock').click();await expect(a.locator('#chatStatus')).toHaveText('Person blocked');await expect(a.locator('#send')).toBeDisabled();
  await privacy();await a.locator('#blockedPeople button').click();await expect(a.locator('#blockedPeople')).toBeEmpty();await a.locator('#inviteMode').selectOption('known');await a.locator('#privacyForm .primary').click();await a.locator('#settingsDialog [data-close]').click();await expect(a.locator('#send')).toBeEnabled({timeout:15000});await send(b,'After unblocking');await expect(a.locator('#messages')).toContainText('After unblocking');await expect(a.locator('#messages')).not.toContainText('Hidden while blocked');
  await send(a,'Reply after unblocking');await expect(b.locator('#messages')).toContainText('Reply after unblocking');
 }finally{await ca.close();await cb.close();}
});

test('auto-lock hides private UI, revokes AI and restores encrypted history after unlock',async({browser})=>{
 const {createBridge}=await import('../../src/ai/bridge.mjs');const bridge=await createBridge({port:0,origin:'http://127.0.0.1:8791'});const c=await context(browser),a=await c.newPage();
 const call=async()=>fetch('http://127.0.0.1:'+bridge.port+'/v1/call',{method:'POST',headers:{Authorization:'Bearer '+bridge.apiToken,'Content-Type':'application/json'},body:JSON.stringify({method:'get_status',args:{}})});
 try{
  await login(a,newPrivateKey(),true);await room(a,'Idle '+Date.now(),true);await a.locator('#historySettings').click();await a.locator('#keepHistory').check();await a.locator('#historyForm .primary').click();await expect(a.locator('#historyDialog')).not.toBeVisible();await send(a,'History survives locking');
  await a.locator('#settings').click();await a.locator('#aiSettings').click();await a.locator('#aiPort').fill(String(bridge.port));await a.locator('#aiPairCode').fill(bridge.browserToken);await a.locator('#aiForm .primary').click();await expect(a.locator('#aiStatus')).toHaveText('AI connected');expect((await call()).status).toBe(200);await a.locator('#aiDialog [data-close]').click();
  await a.locator('#autoLockMinutes').selectOption('1');await a.locator('#backupKey').click();await expect(a.locator('#privateBackup')).not.toBeEmpty();
  await a.clock.install();await a.clock.fastForward(61000);await expect(a.locator('#login')).toBeVisible();await expect(a.locator('#app')).not.toBeVisible();await expect(a.locator('#backupDialog')).not.toBeVisible();await expect(a.locator('#privateBackup')).toBeEmpty();await expect(a.locator('#messages')).toBeEmpty();await expect.poll(async()=>(await call()).status).toBe(400);
  await a.locator('#localPassword').fill('local-secret-password-123');await a.locator('#unlock').click();await expect(a.locator('#messages')).toContainText('History survives locking');await a.locator('#settings').click();await expect(a.locator('#autoLockMinutes')).toHaveValue('1');
 }finally{await c.close();await bridge.close();}
});

test('archived conversations receive messages and restore history, drafts and preferences',async({browser})=>{
 const ca=await context(browser),cb=await context(browser);let a=await ca.newPage();const b=await cb.newPage(),name='Archive '+Date.now();
 try{
  await login(a,newPrivateKey(),true);await login(b,newPrivateKey(),true);await room(a,name,true);await room(b,name,true);
  await a.locator('#historySettings').click();await a.locator('#keepHistory').check();await a.locator('#historyForm .primary').click();await expect(a.locator('#historyDialog')).not.toBeVisible();await send(b,'Before archiving');await expect(a.locator('#messages')).toContainText('Before archiving');await a.locator('#text').fill('Saved archive draft');
  await a.locator('#conversationSettings').click();await a.locator('#pinConversation').check();await a.locator('#archiveConversation').check();await a.locator('#conversationSettingsForm .primary').click();await expect(a.locator('#conversationSettingsDialog')).not.toBeVisible();await expect(a.locator('#convs .conversation')).toHaveCount(0);await expect(a.locator('#archiveCount')).toHaveText('1');
  await send(b,'Received in archive');await expect(a.locator('#archiveUnread')).toHaveText('1');await expect(a.locator('#archiveUnread')).toBeVisible();await expect(a.locator('#convs .conversation')).toHaveCount(0);
  await a.close();a=await ca.newPage();await a.goto('/');await a.locator('#localPassword').fill('local-secret-password-123');await a.locator('#unlock').click();await expect(a.locator('#app')).toBeVisible();await expect(a.locator('#archiveCount')).toHaveText('1');await expect(a.locator('#convs .conversation')).toHaveCount(0);
  await a.locator('#archivedConversations').click();await expect(a.locator('#convs')).toContainText(name);await expect(a.locator('#messages')).toContainText('Before archiving');await expect(a.locator('#messages')).toContainText('Received in archive');await expect(a.locator('#text')).toHaveValue('Saved archive draft');await expect(a.locator('#convs')).toContainText('Pinned');
  await a.locator('#conversationSettings').click();await expect(a.locator('#archiveConversation')).toBeChecked();await a.locator('#archiveConversation').uncheck();await a.locator('#conversationSettingsForm .primary').click();await expect(a.locator('#conversationSettingsDialog')).not.toBeVisible();await expect(a.locator('#archiveCount')).toHaveText('0');await a.locator('#activeConversations').click();await expect(a.locator('#convs')).toContainText(name);await a.locator('#send').click();await expect(b.locator('#messages')).toContainText('Saved archive draft');
 }finally{await ca.close();await cb.close();}
});

test('encrypted raster previews reject disguised SVG and clear on automatic lock',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage(),b=await cb.newPage();
 try{
  await login(a,newPrivateKey(),true);await login(b,newPrivateKey(),true);const name='Pictures '+Date.now();await room(a,name,true);await room(b,name,true);
  const png=await a.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=2;canvas.height=2;const ctx=canvas.getContext('2d');ctx.fillStyle='green';ctx.fillRect(0,0,2,2);return canvas.toDataURL('image/png').split(',')[1];});
  await a.locator('#fileInput').setInputFiles({name:'photo.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});const photo=b.locator('.message').filter({hasText:'photo.png'});await expect(photo).toBeVisible();await photo.getByRole('button',{name:'Preview image'}).click();await expect(b.locator('#imagePreviewDialog')).toBeVisible();await expect.poll(()=>b.locator('#previewImage').evaluate(i=>i.naturalWidth)).toBe(2);await b.locator('#imagePreviewDialog [data-close]').click();await expect(b.locator('#previewImage')).not.toHaveAttribute('src');
  await a.locator('#fileInput').setInputFiles({name:'disguised.png',mimeType:'image/png',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="window.pwned=1"></svg>')});const fake=b.locator('.message').filter({hasText:'disguised.png'});await expect(fake).toBeVisible();await fake.getByRole('button',{name:'Preview image'}).click();await expect(b.locator('#notice')).toHaveText('Image preview supports static PNG and JPEG only');await expect(b.locator('#imagePreviewDialog')).not.toBeVisible();expect(await b.evaluate(()=>window.pwned)).toBeUndefined();
  await b.locator('#settings').click();await b.locator('#autoLockMinutes').selectOption('1');await b.locator('#settingsDialog [data-close]').click();await photo.getByRole('button',{name:'Preview image'}).click();await expect(b.locator('#imagePreviewDialog')).toBeVisible();await b.clock.install();await b.clock.fastForward(61000);await expect(b.locator('#login')).toBeVisible();await expect(b.locator('#imagePreviewDialog')).not.toBeVisible();await expect(b.locator('#previewImage')).not.toHaveAttribute('src');
 }finally{await ca.close();await cb.close();}
});

test('cancelling an encrypted upload never creates an attachment message',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage(),b=await cb.newPage();let release;const gate=new Promise(r=>release=r);let started;const observed=new Promise(r=>started=r);
 try{
  await login(a,newPrivateKey());await login(b,newPrivateKey());const name='Cancel '+Date.now();await room(a,name);await room(b,name);
  await a.route('**/api/v2/file/**',async route=>{if(route.request().method()!=='PUT')return route.continue();expect(route.request().postDataBuffer().includes(Buffer.from('PRIVATE_UPLOAD_CONTENT'))).toBe(false);started();await gate;await route.abort().catch(()=>{});});
  await a.locator('#fileInput').setInputFiles({name:'cancelled.txt',mimeType:'text/plain',buffer:Buffer.from('PRIVATE_UPLOAD_CONTENT')});await observed;await expect(a.locator('#transferPanel')).toBeVisible();await expect(a.locator('#transferLabel')).toContainText('Uploading encrypted attachment');await a.locator('#cancelTransfer').click();release();await expect(a.locator('#transferPanel')).not.toBeVisible();await expect(a.locator('#notice')).toHaveText('Cancelled');
  await send(a,'After cancelled upload');await expect(b.locator('#messages')).toContainText('After cancelled upload');await expect(b.locator('.file-card')).toHaveCount(0);await expect(a.locator('.file-card')).toHaveCount(0);
 }finally{release();await ca.close();await cb.close();}
});

test('voice messages require review, use encrypted attachments and discard capture on lock',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage(),b=await cb.newPage();
 try{await login(a,newPrivateKey(),true);await login(b,newPrivateKey());const name='Voice '+Date.now();await room(a,name);await room(b,name);
 await a.locator('#recordVoice').click();await expect(a.locator('#voiceState')).toHaveText('Recording voice');await expect(a.locator('#voiceSend')).toBeDisabled();await a.waitForTimeout(800);await a.locator('#voiceStop').click();await expect(a.locator('#voiceSend')).toBeEnabled();await expect(b.locator('.file-card')).toHaveCount(0);await a.locator('#voiceSend').click();await expect(b.locator('.file-card')).toHaveCount(1);await b.getByRole('button',{name:'Play voice message',exact:true}).click();await expect(b.locator('#audioPreviewDialog')).toBeVisible();await expect.poll(()=>b.locator('#audioPlayer').evaluate(v=>v.readyState)).toBeGreaterThan(0);await b.locator('#audioPreviewDialog [data-close]').click();await expect(b.locator('#audioPlayer')).not.toHaveAttribute('src');
 await a.evaluate(()=>{const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async options=>{const stream=await original(options);window.voiceTestStream=stream;return stream;};});
 await a.locator('#settings').click();await a.locator('#autoLockMinutes').selectOption('1');await a.locator('#settingsDialog [data-close]').click();await a.locator('#recordVoice').click();await expect(a.locator('#voiceState')).toHaveText('Recording voice');await a.clock.install();await a.clock.fastForward(61000);await expect(a.locator('#login')).toBeVisible();expect(await a.evaluate(()=>window.voiceTestStream.getTracks().every(t=>t.readyState==='ended'))).toBe(true);await expect(a.locator('#voiceDialog')).toBeHidden();await expect(a.locator('#voicePlayer')).not.toHaveAttribute('src');await expect(b.locator('.file-card')).toHaveCount(1);
 }finally{await ca.close();await cb.close();}
});

test('optional image cleanup removes embedded metadata and original filename before encryption',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage(),b=await cb.newPage();
 try{await login(a,newPrivateKey());await login(b,newPrivateKey());const name='Metadata '+Date.now();await room(a,name);await room(b,name);
 const jpeg=await a.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=16;canvas.height=12;canvas.getContext('2d').fillRect(0,0,16,12);return Array.from(Uint8Array.from(atob(canvas.toDataURL('image/jpeg').split(',')[1]),c=>c.charCodeAt(0)));});
 const metadata=Buffer.from('PRIVATE_LOCATION_METADATA'),length=metadata.length+2,comment=Buffer.concat([Buffer.from([255,254,length>>8,length&255]),metadata]);const source=Buffer.concat([Buffer.from(jpeg.slice(0,2)),comment,Buffer.from(jpeg.slice(2))]);
 await a.locator('#settings').click();await a.locator('#cleanImageMetadata').check();await a.locator('#settingsDialog [data-close]').click();await a.locator('#fileInput').setInputFiles({name:'private-location.jpg',mimeType:'image/jpeg',buffer:source});await expect(b.locator('.file-card')).toContainText('image.jpg');const downloaded=b.waitForEvent('download');await b.locator('.file-card').click();const download=await downloaded;expect(download.suggestedFilename()).toBe('image.jpg');const bytes=await readFile(await download.path());expect(bytes.includes(metadata)).toBe(false);expect(bytes[0]).toBe(255);expect(bytes[1]).toBe(216);
 await b.getByRole('button',{name:'Preview image',exact:true}).click();await expect.poll(()=>b.locator('#previewImage').evaluate(v=>v.naturalWidth)).toBe(16);
 }finally{await ca.close();await cb.close();}
});

test('encrypted history restores only a read-only archive and survives vault reload',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),cc=await context(browser),a=await ca.newPage(),b=await cb.newPage(),c=await cc.newPage(),key=newPrivateKey();
 try{await login(a,key,true);const name='Backup archive '+Date.now();await room(a,name);await login(c,newPrivateKey());await room(c,name);await a.locator('#historySettings').click();await a.locator('#keepHistory').check();await a.locator('#historyForm button.primary').click();await expect(a.locator('#historyDialog')).toBeHidden();await send(a,'HISTORY_BACKUP_SECRET');await expect(a.locator('#messages')).toContainText('HISTORY_BACKUP_SECRET');await a.locator('#settings').click();await a.locator('#historyBackup').click();await a.locator('#backupPassword').fill('backup-secret-password');const pending=a.waitForEvent('download');await a.locator('#historyExport').click();const downloaded=await pending,source=await readFile(await downloaded.path());expect(source.toString()).not.toContain('HISTORY_BACKUP_SECRET');expect(source.toString()).not.toContain(key);await a.locator('#historyBackupDialog [data-close]').click();
 await login(b,key,true);await b.locator('#settings').click();await b.locator('#historyBackup').click();await b.locator('#backupPassword').fill('backup-secret-password');await b.locator('#historyBackupFile').setInputFiles({name:'history.kch',mimeType:'application/json',buffer:source});await b.locator('#historyImport').click();await expect(b.locator('#historyArchiveList .secondary')).toHaveCount(1);await b.locator('#historyArchiveList .secondary').click();await expect(b.locator('#importedHistory')).toContainText('HISTORY_BACKUP_SECRET');await expect(b.locator('#convs .conversation')).toHaveCount(0);expect(await b.evaluate(()=>JSON.stringify(localStorage))).not.toContain('HISTORY_BACKUP_SECRET');
 await b.reload();await b.locator('#localPassword').fill('local-secret-password-123');await b.locator('#unlock').click();await expect(b.locator('#app')).toBeVisible();await b.locator('#settings').click();await b.locator('#historyBackup').click();await b.locator('#historyArchiveList .secondary').click();await expect(b.locator('#importedHistory')).toContainText('HISTORY_BACKUP_SECRET');await b.getByRole('button',{name:'Delete imported archive',exact:true}).click();await expect(b.locator('#historyArchiveList .secondary')).toHaveCount(0);await expect(b.locator('#importedHistory')).toBeEmpty();
 }finally{await ca.close();await cb.close();await cc.close();}
});

test('address book is encrypted independently and invitation QR only prefills an explicit invite',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage(),b=await cb.newPage(),A=newPrivateKey(),B=newPrivateKey(),address=accountOf(B).address;
 try{await login(a,A,true);await a.locator('#settings').click();await a.locator('#contacts').click();await a.locator('#contactAddress').fill(address);await a.locator('#contactName').fill('LOCAL_CONTACT_SECRET');await a.locator('#contactForm .primary').click();await expect(a.locator('#contactList')).toContainText('LOCAL_CONTACT_SECRET');await expect(a.locator('#convs .conversation')).toHaveCount(0);expect(await a.evaluate(()=>JSON.stringify(localStorage))).not.toContain('LOCAL_CONTACT_SECRET');
 await a.locator('#myContactQR').click();const link=await a.locator('#contactLink').inputValue();expect(link).toContain('#contact='+accountOf(A).address);expect(link).not.toContain(A);expect(await a.locator('#contactQR').evaluate(c=>c.width)).toBeGreaterThan(0);await a.locator('#contactQRDialog [data-close]').click();
 await b.goto(link);await b.locator('#privInput').fill(B);await b.locator('.login-submit').click();await expect(b.locator('#dmDialog')).toBeVisible();await expect(b.locator('#dmAddr')).toHaveValue(accountOf(A).address);await expect(a.locator('#invites')).toBeEmpty();await expect(b.locator('#convs .conversation')).toHaveCount(0);await b.locator('#dmDialog [data-close]').click();
 await a.reload();await a.locator('#localPassword').fill('local-secret-password-123');await a.locator('#unlock').click();await expect(a.locator('#app')).toBeVisible();await a.locator('#settings').click();await a.locator('#contacts').click();await expect(a.locator('#contactList')).toContainText('LOCAL_CONTACT_SECRET');await a.getByRole('button',{name:'Remove contact',exact:true}).click();await expect(a.locator('#contactList')).toBeEmpty();
 }finally{await ca.close();await cb.close();}
});

test('only authors can edit or retract messages and changed history persists',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage(),b=await cb.newPage();
 try{await login(a,newPrivateKey(),true);await login(b,newPrivateKey(),true);const name='Edits '+Date.now();await room(a,name,true);await room(b,name,true);for(const page of [a,b]){await page.locator('#historySettings').click();await page.locator('#keepHistory').check();await page.locator('#historyForm .primary').click();await expect(page.locator('#historyDialog')).toBeHidden();}
 await send(a,'ORIGINAL_EDIT_MESSAGE');await expect(b.locator('#messages')).toContainText('ORIGINAL_EDIT_MESSAGE');await expect(b.getByRole('button',{name:'Edit or retract',exact:true})).toHaveCount(0);await a.getByRole('button',{name:'Edit or retract',exact:true}).click();await a.locator('#editMessageText').fill('UPDATED_EDIT_MESSAGE');await a.locator('#saveMessageEdit').click();await expect(a.locator('#editMessageDialog')).toBeHidden();await expect(b.locator('#messages')).toContainText('UPDATED_EDIT_MESSAGE');await expect(b.locator('#messages')).not.toContainText('ORIGINAL_EDIT_MESSAGE');
 await b.reload();await b.locator('#localPassword').fill('local-secret-password-123');await b.locator('#unlock').click();await expect(b.locator('#messages')).toContainText('UPDATED_EDIT_MESSAGE');await a.getByRole('button',{name:'Edit or retract',exact:true}).click();await a.locator('#retractMessage').click();await expect(b.locator('#messages')).toContainText('Message retracted');await expect(b.locator('#messages')).not.toContainText('UPDATED_EDIT_MESSAGE');await expect(a.getByRole('button',{name:'Edit or retract',exact:true})).toHaveCount(0);
 await b.reload();await b.locator('#localPassword').fill('local-secret-password-123');await b.locator('#unlock').click();await expect(b.locator('#messages')).toContainText('Message retracted');
 }finally{await ca.close();await cb.close();}
});

test('encrypted multipart upload resumes after reload without resending committed parts',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage(),b=await cb.newPage();let release;const gate=new Promise(r=>{release=r;});let second;const observed=new Promise(r=>{second=r;});let firstUploads=0;
 try{await login(a,newPrivateKey(),true);await login(b,newPrivateKey(),true);const name='Resume '+Date.now();await room(a,name,true);await room(b,name,true);const bytes=Buffer.alloc(1024*1024+64,42),file={name:'resume.bin',mimeType:'application/octet-stream',buffer:bytes};
 await a.route('**/api/v2/file/**',async route=>{const request=route.request();if(request.method()==='PUT'&&request.url().endsWith('/parts/0'))firstUploads++;if(request.method()==='PUT'&&request.url().endsWith('/parts/1')){second();await gate;await route.abort().catch(()=>{});}else await route.continue();});
 await a.locator('#fileInput').setInputFiles(file);await observed;await a.locator('#cancelTransfer').click();release();await a.unroute('**/api/v2/file/**');await expect(a.locator('#resumeUploadPanel')).toBeVisible();await expect(b.locator('.file-card')).toHaveCount(0);expect(firstUploads).toBe(1);await a.reload();await a.locator('#localPassword').fill('local-secret-password-123');await a.locator('#unlock').click();await expect(a.locator('#resumeUploadPanel')).toBeVisible();
 await a.route('**/api/v2/file/**',async route=>{if(route.request().method()==='PUT'&&route.request().url().endsWith('/parts/0'))firstUploads++;await route.continue();});await a.locator('#fileInput').setInputFiles({...file,buffer:Buffer.alloc(bytes.length,43)});await expect(a.locator('#notice')).toHaveText('Choose the exact original file to resume');await a.locator('#fileInput').setInputFiles(file);await expect(b.locator('.file-card')).toHaveCount(1);await expect(a.locator('#resumeUploadPanel')).toBeHidden();expect(firstUploads).toBe(1);const pending=b.waitForEvent('download');await b.locator('.file-card').click();const download=await pending;expect(await readFile(await download.path())).toEqual(bytes);
 }finally{release();await ca.close();await cb.close();}
});

test('group roles grant, revoke, transfer and survive offline restoration',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),cc=await context(browser),a=await ca.newPage(),b=await cb.newPage(),c=await cc.newPage();
 const A=newPrivateKey(),B=newPrivateKey(),C=newPrivateKey(),aa=accountOf(A).address,bb=accountOf(B).address,ccc=accountOf(C).address;
 const row=(page,address)=>page.locator('#membersList .member-row').filter({has:page.locator('[title="'+address+'"]')});
 try{
  await login(a,A,true);await login(b,B,true);await login(c,C,true);const name='Roles '+Date.now();await room(a,name,true);await room(b,name,true);await room(c,name,true);
  await a.locator('#members').click();await b.locator('#members').click();await c.locator('#members').click();
  await row(a,bb).getByRole('button',{name:'Make administrator',exact:true}).click();await expect(row(b,bb)).toContainText('Administrator');
  await expect(row(b,aa).getByRole('button',{name:'Remove',exact:true})).toHaveCount(0);await expect(row(b,ccc).getByRole('button',{name:'Remove',exact:true})).toBeVisible();
  await expect(c.getByRole('button',{name:'Make administrator',exact:true})).toHaveCount(0);
  await row(a,bb).getByRole('button',{name:'Revoke administrator',exact:true}).click();await expect(row(b,ccc).getByRole('button',{name:'Remove',exact:true})).toHaveCount(0);
  await row(a,bb).getByRole('button',{name:'Make administrator',exact:true}).click();await expect(row(b,bb)).toContainText('Administrator');
  await a.setViewportSize({width:390,height:844});expect(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await a.screenshot({path:'test-results/group-roles-mobile.png'});await a.setViewportSize({width:1440,height:960});
  await row(a,bb).getByRole('button',{name:'Transfer ownership',exact:true}).click();await expect(a.locator('#transferOwnerDialog')).toBeVisible();await a.locator('#transferOwnerDialog [data-close]').click();await expect(row(a,aa)).toContainText('Group owner');
  await row(a,bb).getByRole('button',{name:'Transfer ownership',exact:true}).click();await a.locator('#confirmTransferOwner').click();await expect(row(b,bb)).toContainText('Group owner');await expect(row(a,aa)).toContainText('Member');
  await a.reload();await a.locator('#localPassword').fill('local-secret-password-123');await a.locator('#unlock').click();await expect(a.locator('#chatStatus')).toContainText('End-to-end encrypted');await a.locator('#members').click();await expect(row(a,bb)).toContainText('Group owner');await expect(a.getByRole('button',{name:'Make administrator',exact:true})).toHaveCount(0);
  await row(b,ccc).getByRole('button',{name:'Remove',exact:true}).click();await expect(row(b,ccc)).toHaveCount(0);
  await a.locator('#membersDialog [data-close]').click();await b.locator('#membersDialog [data-close]').click();await send(b,'After ownership transfer');await expect(a.locator('#messages')).toContainText('After ownership transfer');await expect(c.locator('#messages')).not.toContainText('After ownership transfer');
 }finally{await ca.close();await cb.close();await cc.close();}
});

test('group approval withholds membership and history until a manager approves',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),cc=await context(browser),a=await ca.newPage(),b=await cb.newPage(),c=await cc.newPage(),A=newPrivateKey(),B=newPrivateKey(),C=newPrivateKey(),bb=accountOf(B).address,ccc=accountOf(C).address;
 const request=async(page,name)=>{await page.locator('#newRoom').click();await page.locator('#roomName').fill(name);await page.locator('#roomPass').fill('room-secret-password');await page.locator('#roomOffline').check();await page.locator('#roomForm button.primary').click();await expect(page.locator('#chatStatus')).toHaveText('Waiting for group approval');};
 const pending=(page,address)=>page.locator('#joinRequests .member-row[data-address="'+address+'"]');
 try{
  await login(a,A,true);await login(b,B,true);await login(c,C,true);const name='Approval '+Date.now();await room(a,name,true,true);await send(a,'Before approval secret');
  const received=[];b.on('websocket',ws=>{if(ws.url().includes('/room/'))ws.on('framereceived',e=>{try{received.push(JSON.parse(e.payload));}catch{}});});
  await request(b,name);await expect(b.locator('#send')).toBeDisabled();expect(received.some(d=>['ready','join','history','packet'].includes(d.t))).toBe(false);
  await a.locator('#members').click();await expect(pending(a,bb)).toBeVisible();await expect(a.locator('#membersList .member-row[data-address="'+bb+'"]')).toHaveCount(0);await a.setViewportSize({width:390,height:844});expect(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await a.screenshot({path:'test-results/group-approval-mobile.png'});await a.setViewportSize({width:1440,height:960});
  await pending(a,bb).getByRole('button',{name:'Approve join',exact:true}).click();await expect(pending(a,bb)).toHaveCount(0);await b.locator('#retryGroupJoin').click();await expect(b.locator('#chatStatus')).toContainText('End-to-end encrypted');await expect(b.locator('#messages')).not.toContainText('Before approval secret');
  await a.locator('#membersList .member-row[data-address="'+bb+'"]').getByRole('button',{name:'Make administrator',exact:true}).click();await b.locator('#members').click();await expect(b.locator('#joinRequestsSection')).toBeVisible();await expect(b.locator('#groupAdmissionToggle')).toBeHidden();
  await request(c,name);await expect(pending(b,ccc)).toBeVisible();await pending(b,ccc).getByRole('button',{name:'Decline join',exact:true}).click();await expect(pending(b,ccc)).toHaveCount(0);await c.locator('#retryGroupJoin').click();await expect(c.locator('#chatStatus')).toHaveText('Join request declined; try again later');
  await a.locator('#membersDialog [data-close]').click();await b.locator('#membersDialog [data-close]').click();await send(a,'Approved members only');await expect(b.locator('#messages')).toContainText('Approved members only');await expect(c.locator('#messages')).not.toContainText('Approved members only');
  await b.reload();await b.locator('#localPassword').fill('local-secret-password-123');await b.locator('#unlock').click();await expect(b.locator('#chatStatus')).toContainText('End-to-end encrypted');await send(b,'Approved after reload');await expect(a.locator('#messages')).toContainText('Approved after reload');
  await a.locator('#members').click();await a.locator('#groupApprovalEnabled').selectOption('open');await expect(a.locator('#groupAdmissionStatus')).toHaveText('Anyone with the room details can join');await c.locator('#retryGroupJoin').click();await expect(c.locator('#chatStatus')).toContainText('End-to-end encrypted');
  await a.locator('#groupApprovalEnabled').selectOption('approval');await expect(a.locator('#groupAdmissionStatus')).toHaveText('New members need approval');await c.reload();await c.locator('#localPassword').fill('local-secret-password-123');await c.locator('#unlock').click();await expect(c.locator('#chatStatus')).toContainText('End-to-end encrypted');
 }finally{await ca.close();await cb.close();await cc.close();}
});

 test('a signed address invitation allows first join without an application',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage(),b=await cb.newPage(),B=newPrivateKey();
 try{
 await login(a,newPrivateKey(),true);await login(b,B,true);const name='Invite '+Date.now();await room(a,name,true,true);
 await a.locator('#members').click();await a.locator('#groupInviteAddress').fill(accountOf(B).address);await a.locator('#groupInviteSubmit').click();await expect(a.locator('#groupInviteResult')).toContainText('Invitation approved');
 await room(b,name,true);await b.locator('#members').click();await expect(b.locator('#groupInviteForm')).toBeHidden();await b.locator('#membersDialog [data-close]').click();await a.locator('#membersDialog [data-close]').click();await send(b,'Joined by signed invitation');await expect(a.locator('#messages')).toContainText('Joined by signed invitation');
 }finally{await ca.close();await cb.close();}
 });

 test('revoked group approval blocks joining until explicitly approved again',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage(),b=await cb.newPage(),B=newPrivateKey(),address=accountOf(B).address;
 try{
 await login(a,newPrivateKey(),true);await login(b,B,true);const name='Revoke '+Date.now();await room(a,name,true,true);await a.locator('#members').click();
 await a.locator('#groupInviteAddress').fill(address);await a.locator('#groupInviteSubmit').click();const row=a.locator('#unusedApprovals .member-row[data-address="'+address+'"]');await expect(row).toBeVisible();await a.setViewportSize({width:390,height:844});expect(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await a.screenshot({path:'test-results/revoke-approval-mobile.png'});await row.getByRole('button',{name:'Revoke approval',exact:true}).click();await expect(row).toHaveCount(0);
 await b.locator('#newRoom').click();await b.locator('#roomName').fill(name);await b.locator('#roomPass').fill('room-secret-password');await b.locator('#roomOffline').check();await b.locator('#roomForm button.primary').click();await expect(b.locator('#chatStatus')).toHaveText('Waiting for group approval');await expect(b.locator('#send')).toBeDisabled();
 await a.locator('#joinRequests .member-row[data-address="'+address+'"]').getByRole('button',{name:'Approve join',exact:true}).click();await b.locator('#retryGroupJoin').click();await expect(b.locator('#send')).toBeEnabled();await expect(row).toHaveCount(0);await a.locator('#membersDialog [data-close]').click();await send(b,'Approved again');await expect(a.locator('#messages')).toContainText('Approved again');
 }finally{await ca.close();await cb.close();}
 });

 test('invite-only groups discard pending applications and admit only approved identities',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage(),b=await cb.newPage(),B=newPrivateKey(),address=accountOf(B).address;
 try{
 await login(a,newPrivateKey(),true);await login(b,B,true);const name='Invite only '+Date.now();await room(a,name,true,true);
 await b.locator('#newRoom').click();await b.locator('#roomName').fill(name);await b.locator('#roomPass').fill('room-secret-password');await b.locator('#roomOffline').check();await b.locator('#roomForm button.primary').click();await expect(b.locator('#chatStatus')).toHaveText('Waiting for group approval');
 await a.locator('#members').click();await expect(a.locator('#joinRequestCount')).toHaveText('1');await a.locator('#groupApprovalEnabled').selectOption('invite');await expect(a.locator('#joinRequestCount')).toHaveText('0');await b.locator('#retryGroupJoin').click();await expect(b.locator('#chatStatus')).toHaveText('This group requires an invitation');await expect(b.locator('#send')).toBeDisabled();await expect(a.locator('#joinRequestCount')).toHaveText('0');
 await a.locator('#groupInviteAddress').fill(address);await a.locator('#groupInviteSubmit').click();await expect(a.locator('#groupInviteResult')).toContainText('Invitation approved');await b.locator('#retryGroupJoin').click();await expect(b.locator('#send')).toBeEnabled();await a.locator('#membersDialog [data-close]').click();await send(b,'Invited only');await expect(a.locator('#messages')).toContainText('Invited only');
 await a.locator('#members').click();await a.locator('#groupApprovalEnabled').selectOption('open');await expect(a.locator('#groupAdmissionStatus')).toHaveText('Anyone with the room details can join');await a.locator('#groupApprovalEnabled').selectOption('invite');await expect(a.locator('#groupAdmissionStatus')).toHaveText('This group requires an invitation');await a.setViewportSize({width:390,height:844});expect(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await a.screenshot({path:'test-results/invite-only-mobile.png'});await b.reload();await b.locator('#localPassword').fill('local-secret-password-123');await b.locator('#unlock').click();await expect(b.locator('#send')).toBeEnabled();
 }finally{await ca.close();await cb.close();}
 });

test('compressed admission history passes the old 32-action limit and restores',async({browser})=>{
 const ca=await context(browser),a=await ca.newPage();try{
 await login(a,newPrivateKey(),true);await room(a,'Capacity '+Date.now(),true,true);await a.locator('#members').click();
 for(let i=0;i<34;i++){await a.locator('#groupApprovalEnabled').selectOption(i%2?'approval':'invite');await expect(a.locator('#groupApprovalBudget')).toHaveText('Approval actions remaining: '+(127-i));}
 await a.reload();await a.locator('#localPassword').fill('local-secret-password-123');await a.locator('#unlock').click();await expect(a.locator('#send')).toBeEnabled();await a.locator('#members').click();await expect(a.locator('#groupApprovalBudget')).toHaveText('Approval actions remaining: 94');
 }finally{await ca.close();}
});

test('encrypted video preview is manual, rejects disguised content and clears on lock',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage(),b=await cb.newPage();try{
 await login(a,newPrivateKey());await login(b,newPrivateKey(),true);const name='Video '+Date.now();await room(a,name);await room(b,name);
 await b.locator('#settings').click();await b.locator('#autoLockMinutes').selectOption('1');await b.locator('#settingsDialog [data-close]').click();
 await a.locator('#fileInput').setInputFiles('test/fixtures/preview.webm');const clip=b.locator('.message').filter({hasText:'preview.webm'});await expect(clip).toBeVisible();await expect(b.locator('#videoPlayer')).not.toHaveAttribute('src');await clip.getByRole('button',{name:'Preview video',exact:true}).click();await expect(b.locator('#videoPreviewDialog')).toBeVisible();await expect.poll(()=>b.locator('#videoPlayer').evaluate(v=>v.videoWidth)).toBe(160);expect(await b.locator('#videoPlayer').evaluate(v=>v.paused)).toBe(true);
 await b.locator('#videoPlayer').evaluate(v=>v.play());await expect.poll(()=>b.locator('#videoPlayer').evaluate(v=>v.currentTime)).toBeGreaterThan(0);await b.setViewportSize({width:390,height:844});expect(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await b.screenshot({path:'test-results/video-preview-mobile.png'});await b.locator('#videoPreviewDialog [data-close]').click();await expect(b.locator('#videoPlayer')).not.toHaveAttribute('src');
 await a.locator('#fileInput').setInputFiles({name:'fake.mp4',mimeType:'video/mp4',buffer:Buffer.from('<svg onload="window.pwned=1"></svg>')});await b.locator('.message').filter({hasText:'fake.mp4'}).getByRole('button',{name:'Preview video',exact:true}).click();await expect(b.locator('#notice')).toHaveText('Video preview supports MP4 and WebM only');await expect(b.locator('#videoPreviewDialog')).toBeHidden();expect(await b.evaluate(()=>window.pwned)).toBeUndefined();
 await clip.getByRole('button',{name:'Preview video',exact:true}).click();await expect(b.locator('#videoPreviewDialog')).toBeVisible();await b.clock.install();await b.clock.fastForward(61000);await expect(b.locator('#login')).toBeVisible();await expect(b.locator('#videoPreviewDialog')).toBeHidden();await expect(b.locator('#videoPlayer')).not.toHaveAttribute('src');expect(await b.locator('#videoPlayer').evaluate(v=>v.paused)).toBe(true);
 }finally{await ca.close();await cb.close();}
});
