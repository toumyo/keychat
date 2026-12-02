import { writeFile } from 'node:fs/promises';
const {TURNSTILE_SITE_KEY,R2_BUCKET,VAPID_PUBLIC_KEY,VAPID_SUBJECT,TURN_KEY_ID}=process.env;
if(!TURNSTILE_SITE_KEY || TURNSTILE_SITE_KEY.startsWith('1x0000') || TURNSTILE_SITE_KEY.startsWith('2x0000'))throw new Error('A real production TURNSTILE_SITE_KEY is required.');
const vars={LOCAL_DEV:'false',TURNSTILE_SITE_KEY};
if(VAPID_PUBLIC_KEY){if(!VAPID_SUBJECT)throw new Error('VAPID_SUBJECT is required with VAPID_PUBLIC_KEY');vars.VAPID_PUBLIC_KEY=VAPID_PUBLIC_KEY;vars.VAPID_SUBJECT=VAPID_SUBJECT;}
if(TURN_KEY_ID)vars.TURN_KEY_ID=TURN_KEY_ID;
const config={name:'keychat',main:'src/runtime.js',compatibility_date:'2026-11-01',assets:{directory:'./public',binding:'ASSETS',run_worker_first:['/api/*']},vars,durable_objects:{bindings:[{name:'ROOMS',class_name:'Channel'},{name:'FILES',class_name:'FileObject'},{name:'GATE',class_name:'Gate'}]},migrations:[{tag:'v1',new_sqlite_classes:['Channel']},{tag:'v2',new_sqlite_classes:['FileObject','Gate']}],routes:[{pattern:'chat.toumyou.com',custom_domain:true}]};
if(R2_BUCKET)config.r2_buckets=[{binding:'FILES_BUCKET',bucket_name:R2_BUCKET}];
await writeFile('wrangler.production.json',JSON.stringify(config,null,2)+'\n');
console.log('Production config prepared for chat.toumyou.com. Secrets are not written to disk.');
