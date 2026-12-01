import {mkdir,writeFile,readFile,stat} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {createBridge} from '../src/ai/bridge.mjs';
const dir=join(homedir(),'.config','keychat');await mkdir(dir,{recursive:true,mode:0o700});
const configPath=process.env.KEYCHAT_BRIDGE_CONFIG||join(dir,'bridge.json');
let config;try{if((await stat(configPath)).mode&0o077)throw new Error('Bridge config must be readable only by its owner');config=JSON.parse(await readFile(configPath,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
const bridge=await createBridge({...config,port:Number(process.env.KEYCHAT_BRIDGE_PORT||config?.port||8788),origin:process.env.KEYCHAT_APP_ORIGIN||'https://chat.toumyou.com'});
await writeFile(configPath,JSON.stringify({port:bridge.port,browserToken:bridge.browserToken,apiToken:bridge.apiToken},null,2),{mode:0o600});
console.log('KeyChat AI Bridge: http://127.0.0.1:'+bridge.port);
console.log('Browser pairing code (keep private): '+bridge.browserToken);
console.log('In KeyChat Settings → AI access, choose conversations and permissions, then enter this code.');
console.log('MCP clients run: node scripts/ai-mcp.mjs');
console.log('Credentials: '+configPath+' (owner-only; never commit)');
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{await bridge.close();process.exit(0);});
