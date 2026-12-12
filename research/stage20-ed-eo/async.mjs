import { createHash, randomUUID } from 'node:crypto';

const hash = s => createHash('sha256').update(Buffer.from(s, 'utf16le')).digest('hex');
function capture(o) {
  if (!o || typeof o.id !== 'string' || !o.id || typeof o.name !== 'string' ||
      !Number.isSafeInteger(o.generation) || o.generation < 0 || typeof o.text !== 'string')
    throw new TypeError('Invalid synthetic manuscript');
  return Object.freeze({id:o.id,name:o.name,generation:o.generation,text:o.text,sha256:hash(o.text)});
}
const ident = o => ({id:o.id,name:o.name,generation:o.generation,sha256:o.sha256});
const same = (a,b) => !!a && !!b && a.id === b.id && a.name === b.name &&
  a.generation === b.generation && a.sha256 === b.sha256;
const ok = (status, fields={}) => ({status,...fields});

/** Solo-process synthetic observation only; no in-place external write or filesystem I/O. */
export class RescueVerification {
  #req; #state='none'; #verified; #committing; #commits=[]; #rescue=[];
  get display() {
    const r=this.#req,v=this.#verified;
    return Object.freeze({state:this.#state,request:r?.request,id:r?.id,
      ...(v ? {name:v.name,generation:v.generation,sha256:v.sha256} : {})});
  }
  get commitments() { return this.#commits.slice(); }
  get rescueCandidates() { return this.#rescue.slice(); }
  async select(id, read) {
    if (typeof id !== 'string' || !id || typeof read !== 'function')
      throw new TypeError('A synthetic object ID and read adapter are required');
    const req = {request:randomUUID(), id, read};
    this.#req=req; this.#verified=undefined; this.#state='checking';
    try {
      const snapshot=capture(await read());
      if (this.#req!==req) return ok('stale');
      if (snapshot.id!==id) throw new TypeError('Read target changed');
      this.#verified=snapshot; this.#state='verified';
      return ok('verified',{display:this.display});
    } catch {
      if (this.#req!==req) return ok('stale');
      this.#state='failed'; return ok('failed');
    }
  }
  cancel() { this.#req=undefined; this.#verified=undefined; this.#state='cancelled'; }
  async commit(display) {
    const req=this.#req, v=this.#verified;
    if (!req || !v || this.#state!=='verified' || this.#committing===req ||
        display?.state!=='verified' || display.request!==req.request || !same(display,v))
      return ok('not-eligible');
    this.#committing=req;
    try {
      const now = capture(await req.read());
      if (!same(now,v) || now.text !== v.text) {
        this.#rescue.push(Object.freeze({request:req.request,verified:v,observed:now}));
        if (this.#req===req) {this.#state='changed'; this.#verified=undefined;}
        return ok('changed');
      }
      if (req!==this.#req || v!==this.#verified || this.#state!=='verified')
        return ok('stale');
      // No second lookup or await: publish only the immutable rechecked copy.
      this.#commits.push(Object.freeze({request:req.request,...now}));
      this.#state='committed'; return ok('committed',{identity:ident(now)});
    } catch {
      if (this.#req!==req) return ok('stale');
      this.#state='recheck-failed'; this.#verified=undefined;
      return ok('recheck-failed');
    } finally {
      if (this.#committing===req) this.#committing=undefined;
    }
  }
}
