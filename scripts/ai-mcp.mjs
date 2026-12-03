import {readFile,stat} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {z} from 'zod';
import {AI_TOOLS} from '../src/shared/ai-tools.js';
const file=process.env.KEYCHAT_BRIDGE_CONFIG||join(homedir(),'.config','keychat','bridge.json');
if((await stat(file)).mode&0o077)throw new Error('Bridge config must be owner-only');
const config=JSON.parse(await readFile(file,'utf8'));if(!Number.isInteger(config.port)||config.port<1024||config.port>65535)throw new Error('Invalid bridge port');
const origin='http://127.0.0.1:'+config.port;
const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
const server=new McpServer({name:'keychat',version:pkg.version},{maxToolInputElements:100});
function schema(rule){if(rule.enum)return z.enum(rule.enum);if(rule.type==='integer')return z.number().int().min(rule.minimum).max(rule.maximum);let s=z.string();if(rule.minLength)s=s.min(rule.minLength);if(rule.maxLength)s=s.max(rule.maxLength);if(rule.pattern)s=s.regex(new RegExp(rule.pattern));return s;}
async function call(path,body){
 try{const r=await fetch(origin+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+config.apiToken,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(18000)}),value=await r.json();return {isError:!r.ok,content:[{type:'text',text:JSON.stringify(value)}]};}
 catch(error){return {isError:true,content:[{type:'text',text:JSON.stringify({error:error.message})}]};}
}
for(const tool of AI_TOOLS){const fields={};for(const [key,rule]of Object.entries(tool.schema.properties)){fields[key]=schema(rule);if(!tool.schema.required.includes(key))fields[key]=fields[key].optional();}server.registerTool('keychat_'+tool.name,{description:tool.description,inputSchema:fields,annotations:{readOnlyHint:tool.readOnly===true||tool.scope.endsWith(':read'),destructiveHint:false,openWorldHint:tool.name==='send_message'}},args=>call('/v1/call',{method:tool.name,args}));}
server.registerTool('keychat_get_events',{description:'Read authorized message-event metadata after a cursor. Message content is not included.',inputSchema:{cursor:z.number().int().min(0).optional()},annotations:{readOnlyHint:true}},({cursor=0})=>call('/v1/events?cursor='+cursor));
await server.connect(new StdioServerTransport());
