import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
export function buildConfig(env=process.env){
 const target=env.KEYCHAT_DEPLOY_TARGET||'production';if(!['production','staging'].includes(target))throw new Error('Invalid deployment target');
 const get=name=>env[(target==='staging'?'STAGING_':'')+name];
 const siteKey=get('TURNSTILE_SITE_KEY');if(!siteKey||/^[123]x0000/.test(siteKey))throw new Error('A real '+target+' TURNSTILE_SITE_KEY is required');
 const domain=get('DOMAIN')||(target==='production'?'chat.toumyou.com':'chat-staging.toumyou.com');if(!/^[a-z0-9.-]+$/.test(domain)||!domain.includes('.'))throw new Error('Invalid custom domain');
 const bucket=get('R2_BUCKET');if(target==='staging'&&(domain===(env.DOMAIN||'chat.toumyou.com')||bucket&&bucket===(env.R2_BUCKET||'keychat-ciphertext')||siteKey===env.TURNSTILE_SITE_KEY))throw new Error('Staging must not reuse production domain, bucket or Turnstile widget');
 const vars={LOCAL_DEV:'false',TURNSTILE_SITE_KEY:siteKey,RELEASE:pkg.version,ENVIRONMENT:target};
 for(const flag of ['FILES_ENABLED','CALLS_ENABLED','DIRECTORY_ENABLED','AI_BRIDGE_ENABLED'])vars[flag]=get(flag)==='false'?'false':'true';
 if(get('VAPID_PUBLIC_KEY')){if(!get('VAPID_SUBJECT'))throw new Error('VAPID_SUBJECT required');if(target==='staging'&&get('VAPID_PUBLIC_KEY')===env.VAPID_PUBLIC_KEY)throw new Error('Staging must use separate VAPID keys');vars.VAPID_PUBLIC_KEY=get('VAPID_PUBLIC_KEY');vars.VAPID_SUBJECT=get('VAPID_SUBJECT');}
 if(get('TURN_KEY_ID'))vars.TURN_KEY_ID=get('TURN_KEY_ID');
 const config={name:target==='production'?'keychat':'keychat-staging',main:'src/runtime.js',compatibility_date:'2026-11-01',workers_dev:false,preview_urls:false,version_metadata:{binding:'VERSION_INFO'},assets:{directory:'./public',binding:'ASSETS',run_worker_first:['/api/*']},vars,durable_objects:{bindings:[{name:'ROOMS',class_name:'Channel'},{name:'FILES',class_name:'FileObject'},{name:'GATE',class_name:'Gate'},{name:'DIRECTORY',class_name:'Directory'}]},migrations:[{tag:'v1',new_sqlite_classes:['Channel']},{tag:'v2',new_sqlite_classes:['FileObject','Gate']},{tag:'v3',new_sqlite_classes:['Directory']}],routes:[{pattern:domain,custom_domain:true}]};
 if(bucket)config.r2_buckets=[{binding:'FILES_BUCKET',bucket_name:bucket}];return {target,config};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){const {target,config}=buildConfig();await writeFile(`wrangler.${target}.json`,JSON.stringify(config,null,2)+'\n');console.log(`${target} config prepared. No secrets written.`);}
