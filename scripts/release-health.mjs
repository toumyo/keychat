// Retry only an otherwise valid old release while an edge deployment propagates.
export async function waitForRelease(origin,release,{fetchImpl=fetch,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),attempts=6,interval=5000,onRetry=()=>{}}={}){
 if(!Number.isInteger(attempts)||attempts<1||attempts>6||!Number.isInteger(interval)||interval<0||interval>5000)throw new Error('Invalid release check bounds');
 let observed;
 for(let attempt=1;attempt<=attempts;attempt++){
  const response=await fetchImpl(origin+'/api/v2/config',{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error('Release configuration HTTP '+response.status);
  const config=await response.json();
  if(config.version!==2||config.local!==false||typeof config.release!=='string'||!config.release||typeof config.deployment!=='string'||!config.deployment)throw new Error('Invalid production release configuration');
  if(config.release===release)return config;
  observed=config.release;if(attempt<attempts){onRetry({attempt,observed,expected:release});await sleep(interval);}
 }
 throw new Error('Release did not converge: expected '+release+', observed '+observed);
}
