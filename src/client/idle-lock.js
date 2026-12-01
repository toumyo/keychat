export const LOCK_MINUTES=[0,1,5,15,30];
export class IdleLock {
 constructor(expire,now=()=>Date.now()){this.expire=expire;this.now=now;this.stop();}
 configure(minutes){if(!LOCK_MINUTES.includes(minutes))throw new Error('Invalid auto-lock interval');this.duration=minutes*60000;this.deadline=this.duration?this.now()+this.duration:0;}
 stop(){this.duration=0;this.deadline=0;}
 check(){if(this.deadline&&this.now()>=this.deadline){this.stop();this.expire();return true;}return false;}
 activity(){if(this.check())return;if(this.duration)this.deadline=this.now()+this.duration;}
}
