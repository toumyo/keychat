import { DurableObject } from 'cloudflare:workers';
import worker, { Channel as ChannelCore, Gate as GateCore } from './worker.js';
import { FileObject as FileCore } from './server-services.js';
export default worker;
export class Channel extends DurableObject {
  constructor(ctx,env) { super(ctx,env); this.core = new ChannelCore(ctx,env); }
  fetch(request) { return this.core.fetch(request); }
  webSocketMessage(ws,message) { return this.core.webSocketMessage(ws,message); }
  webSocketClose(ws) { return this.core.webSocketClose(ws); }
  webSocketError(ws) { return this.core.webSocketError(ws); }
  alarm() { return this.core.alarm(); }
}
export class Gate extends DurableObject {
  constructor(ctx,env) { super(ctx,env); this.core = new GateCore(ctx,env); }
  fetch(request) { return this.core.fetch(request); }
  alarm() { return this.core.alarm(); }
}
export class FileObject extends DurableObject {
  constructor(ctx,env) { super(ctx,env); this.core = new FileCore(ctx,env); }
  fetch(request) { return this.core.fetch(request); }
  alarm() { return this.core.alarm(); }
}

import { Directory as DirectoryCore } from './directory.js';
export class Directory extends DurableObject {
  constructor(ctx,env) { super(ctx,env); this.core=new DirectoryCore(ctx); }
  fetch(request) { return this.core.fetch(request); }
  alarm() { return this.core.alarm(); }
}
