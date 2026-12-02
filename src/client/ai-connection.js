export class AgentConnection {
 constructor(sdk,changed){this.sdk=sdk;this.changed=changed;}
 connect({port,token}){
  this.disconnect(false);
  if(!Number.isInteger(port)||port<1024||port>65535||!/^[0-9a-f]{64}$/.test(token))throw new Error('Invalid bridge connection');
  const ws=this.ws=new WebSocket('ws://127.0.0.1:'+port+'/browser');
  ws.onopen=()=>ws.send(JSON.stringify({type:'pair',token,grant:this.sdk.status()}));
  ws.onmessage=async event=>{
   if(event.data.length>65536)return ws.close();
   let message;try{message=JSON.parse(event.data);}catch{return ws.close();}
   if(message.type==='paired'){this.changed(true);return;}
   if(message.type!=='request'||typeof message.id!=='string')return;
   try{const result=await this.sdk.execute(message.method,message.args);if(this.ws===ws&&ws.readyState===1)ws.send(JSON.stringify({type:'response',id:message.id,result}));}
   catch(error){if(this.ws===ws&&ws.readyState===1)ws.send(JSON.stringify({type:'response',id:message.id,error:{code:'TOOL_ERROR',message:error.message}}));}
  };
  ws.onclose=()=>{if(this.ws===ws){this.sdk.revoke();this.ws=null;this.changed(false);}};
  ws.onerror=()=>this.changed(false);
 }
 emit(event){if(this.ws?.readyState===1&&this.sdk.canEvent(event.conversationId))this.ws.send(JSON.stringify({type:'event',event}));}
 disconnect(revoke=true){const ws=this.ws;this.ws=null;ws?.close();if(revoke)this.sdk.revoke();this.changed(false);}
}
