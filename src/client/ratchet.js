// Classical DH Double Ratchet. Not Signal wire-compatible; bounded skipped keys.
import { dh, keypair, kdf, chainStep, encrypt, decrypt } from './crypto.js';
import { hex, unhex } from '../shared/eth.js';
import { canonical, LIMITS } from '../shared/protocol.js';
const rootStep = (root, secret) => { const out = kdf(secret, root, 'ratchet-root', 64); secret.fill(0); return [out.slice(0, 32), out.slice(32)]; };
export class DoubleRatchet {
  constructor(root, local, remote, initiator) {
    this.rk = root; this.dhs = { ...local }; this.dhr = null; this.cks = null; this.ckr = null;
    this.ns = 0; this.nr = 0; this.pn = 0; this.skipped = new Map();
    if (initiator) { this.dhr = remote; this.dhs = keypair(); [this.rk, this.cks] = rootStep(this.rk, dh(this.dhs.priv, remote)); }
  }
  export() { return { rk: hex(this.rk), dhs: this.dhs, dhr: this.dhr, cks: this.cks && hex(this.cks), ckr: this.ckr && hex(this.ckr), ns: this.ns, nr: this.nr, pn: this.pn, skipped: [...this.skipped].map(([k, v]) => [k, hex(v)]) }; }
  static restore(s) { const r = Object.create(this.prototype); Object.assign(r, s); for (const k of ['rk', 'cks', 'ckr']) r[k] = s[k] && unhex(s[k]); r.skipped = new Map(s.skipped.map(([k, v]) => [k, unhex(v)])); return r; }
  async send(text, context) {
    if (!this.cks) throw new Error('Waiting for handshake');
    const header = { dh: this.dhs.pub, pn: this.pn, n: this.ns };
    const { key, next } = chainStep(this.cks);
    const body = await encrypt(key, text, context + canonical(header)); key.fill(0); this.cks.fill(0); this.cks = next; this.ns++;
    return { header, ...body };
  }
  skip(until) {
    if (!this.ckr) { if (until !== 0) throw new Error('Invalid previous chain'); return; }
    if (until < this.nr || until - this.nr + this.skipped.size > LIMITS.maxSkip) throw new Error('Skipped-key limit');
    while (this.nr < until) { const { key, next } = chainStep(this.ckr); this.skipped.set(this.dhr + ':' + this.nr++, key); this.ckr.fill(0); this.ckr = next; }
  }
  async receive(message, context) {
    // Work on a clone: unauthenticated packets must never advance the ratchet.
    const r = DoubleRatchet.restore(this.export()); const h = message.header;
    if (!Number.isSafeInteger(h.n) || !Number.isSafeInteger(h.pn) || h.n < 0 || h.pn < 0 || !/^(02|03)[0-9a-f]{64}$/.test(h.dh)) throw new Error('Invalid ratchet header');
    const label = h.dh + ':' + h.n;
    let key = r.skipped.get(label);
    if (key) r.skipped.delete(label);
    else {
      if (h.dh !== r.dhr) {
        r.skip(h.pn); r.pn = r.ns; r.ns = 0; r.nr = 0; r.dhr = h.dh;
        [r.rk, r.ckr] = rootStep(r.rk, dh(r.dhs.priv, r.dhr));
        r.dhs = keypair(); [r.rk, r.cks] = rootStep(r.rk, dh(r.dhs.priv, r.dhr));
      }
      r.skip(h.n); const step = chainStep(r.ckr); key = step.key; r.ckr.fill(0); r.ckr = step.next; r.nr++;
    }
    const text = await decrypt(key, message.iv, message.ct, context + canonical(h)); key.fill(0);
    Object.assign(this, r); return text;
  }
}
export class SenderChain {
  constructor(key, epoch, n = 0) { this.key = key; this.epoch = epoch; this.n = n; this.skipped = new Map(); }
  export() { return { key: hex(this.key), epoch: this.epoch, n: this.n, skipped: [...this.skipped].map(([k,v]) => [k,hex(v)]) }; }
  static restore(s) { const c = new SenderChain(unhex(s.key), s.epoch, s.n); c.skipped = new Map(s.skipped.map(([k,v])=>[k,unhex(v)])); return c; }
  async send(text, context, extra = {}) {
    const header = { epoch: this.epoch, n: this.n, ...extra };
    const { key, next } = chainStep(this.key); const body = await encrypt(key, text, context + canonical(header));
    key.fill(0); this.key.fill(0); this.key = next; this.n++; return { header, ...body };
  }
  async receive(m, context) {
    const c = SenderChain.restore(this.export()), h = m.header;
    if (h.epoch !== c.epoch || !Number.isSafeInteger(h.n) || h.n < 0 || h.n - c.n + c.skipped.size > LIMITS.maxSkip) throw new Error('Invalid sender chain');
    let key = c.skipped.get(h.n);
    if (key) c.skipped.delete(h.n);
    else {
      if (h.n < c.n) throw new Error('Replay');
      while (c.n <= h.n) { const s = chainStep(c.key); c.key.fill(0); c.key = s.next; if (c.n === h.n) key = s.key; else c.skipped.set(c.n, s.key); c.n++; }
    }
    const text = await decrypt(key, m.iv, m.ct, context + canonical(h)); key.fill(0); Object.assign(this, c); return text;
  }
}
