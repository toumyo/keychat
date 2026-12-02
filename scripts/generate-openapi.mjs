import {writeFile,readFile} from 'node:fs/promises';
import {buildOpenAPI} from '../src/ai/openapi.mjs';
const path=new URL('../docs/openapi.json',import.meta.url),content=JSON.stringify(buildOpenAPI(),null,2)+'\n';
if(process.argv.includes('--check')){if(await readFile(path,'utf8')!==content)throw new Error('OpenAPI contract is stale; run npm run docs:api');console.log('OpenAPI contract matches runtime tool schemas.');}
else{await writeFile(path,content);console.log('Wrote docs/openapi.json');}
