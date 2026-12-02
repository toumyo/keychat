// Aggregate locally; never expose candidate addresses, device labels or raw SDP.
export function callQuality(stats){
 let pairId;for(const item of stats.values())if(item.type==='transport'&&item.selectedCandidatePairId){pairId=item.selectedCandidatePairId;break;}
 const pair=pairId?stats.get(pairId):null;let received=0,lost=0,jitter=0;
 for(const item of stats.values())if(item.type==='inbound-rtp'&&!item.isRemote){received+=Math.max(0,item.packetsReceived||0);lost+=Math.max(0,item.packetsLost||0);jitter=Math.max(jitter,Number.isFinite(item.jitter)?item.jitter:0);}
 const local=pair&&stats.get(pair.localCandidateId),remote=pair&&stats.get(pair.remoteCandidateId);
 return {rttMs:Number.isFinite(pair?.currentRoundTripTime)?Math.round(pair.currentRoundTripTime*1000):null,jitterMs:Math.round(jitter*1000),lossPercent:received+lost?Math.round(lost/(received+lost)*1000)/10:null,route:!pair?'unknown':local?.candidateType==='relay'||remote?.candidateType==='relay'?'relay':'direct'};
}
