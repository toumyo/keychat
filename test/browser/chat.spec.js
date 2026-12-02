import { test,expect } from '@playwright/test';
import { newPrivateKey,accountOf } from '../../src/client/crypto.js';
async function context(browser){const c=await browser.newContext({permissions:['camera','microphone']});await c.addInitScript(()=>{if(!localStorage.getItem('keychat.language'))localStorage.setItem('keychat.language','en');});return c;}
async function login(page,key,saved=false){if(process.env.DEBUG_WIRE){const label=accountOf(key).address.slice(0,8);page.on('websocket',ws=>{for(const direction of ['framesent','framereceived'])ws.on(direction,event=>{try{const d=JSON.parse(event.payload);console.log(label,direction,d.t,d.kind,d.header,d.error,d.from?.slice(0,8),d.to?.slice(0,8));}catch{}});});}await page.goto('/');await page.locator('#privInput').fill(key);if(saved){await page.locator('#saveMode').selectOption('password');await page.locator('#localPassword').fill('local-secret-password-123');}await page.locator('.login-submit').click();await expect(page.locator('#app')).toBeVisible();}
async function room(page,name,offline=false){await page.locator('#newRoom').click();await page.locator('#roomName').fill(name);await page.locator('#roomPass').fill('room-secret-password');if(offline)await page.locator('#roomOffline').check();await page.locator('#roomForm button.primary').click();await expect(page.locator('#roomDialog')).not.toBeVisible();await expect(page.locator('#chat')).toBeVisible();await expect(page.locator('#send')).toBeEnabled({timeout:15000});}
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
 await a.locator('#fileInput').setInputFiles({name:'private-note.txt',mimeType:'text/plain',buffer:Buffer.from('a private attachment')});await expect(b.locator('.file-card')).toContainText('private-note.txt');const downloadPromise=b.waitForEvent('download',{timeout:10000});await b.locator('.file-card').click();const download=await downloadPromise;expect(download.suggestedFilename()).toBe('private-note.txt');
 await a.locator('#settings').click();await a.locator('#language').selectOption('ja');await expect(a.locator('#settingsDialog h2')).toHaveText('あなたらしくカスタマイズ');await a.locator('#language').selectOption('zh');await expect(a.locator('#settingsDialog h2')).toHaveText('让这里更像你');await a.locator('#settingsDialog [data-close]').click();
 await a.setViewportSize({width:390,height:844});expect(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await expect(a.locator('#notice')).not.toBeVisible({timeout:10000});await a.screenshot({path:'docs/screenshots/mobile.png'});
 await a.locator('#back').click();await expect(a.locator('.sidebar')).toBeVisible();expect(errors).toEqual([]);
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
 await a.locator('#hangup').click();await expect(b.locator('#callPanel')).not.toBeVisible();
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
 const c=await context(browser),page=await c.newPage(),key=newPrivateKey();try{await page.goto('/');await page.screenshot({path:'docs/screenshots/login.png'});await page.evaluate(k=>localStorage.setItem('keychat.priv',k),key);await page.reload();await expect(page.locator('#login')).toBeVisible();await page.locator('#migrate').click();await page.locator('#localPassword').fill('migration-password-123');await page.locator('.login-submit').click();await expect(page.locator('#app')).toBeVisible();expect(await page.evaluate(()=>localStorage.getItem('keychat.priv'))).toBeNull();expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain(key);}finally{await c.close();}
});

test('saved private ratchet resumes offline delivery without reusing the handshake secret',async({browser})=>{
 const ca=await context(browser),cb=await context(browser),a=await ca.newPage();let b=await cb.newPage();const A=newPrivateKey(),B=newPrivateKey();
 try{await login(a,A,true);await login(b,B,true);await a.locator('#newDM').click();await a.locator('#dmAddr').fill(accountOf(B).address);await a.locator('#dmOffline').check();await a.locator('#dmForm button.primary').click();await b.locator('#invites button.primary').click();await expect(a.locator('#send')).toBeEnabled({timeout:15000});await send(a,'Private before sleep');await expect(b.locator('#messages')).toContainText('Private before sleep');await send(b,'Ratchet confirmed');await expect(a.locator('#messages')).toContainText('Ratchet confirmed');await b.close();await send(a,'Private while away');b=await cb.newPage();await b.goto('/');await b.locator('#localPassword').fill('local-secret-password-123');await b.locator('#unlock').click();await expect(b.locator('#messages')).toContainText('Private while away',{timeout:15000});await send(b,'Private resumed');await expect(a.locator('#messages')).toContainText('Private resumed');}finally{await ca.close();await cb.close();}
});
