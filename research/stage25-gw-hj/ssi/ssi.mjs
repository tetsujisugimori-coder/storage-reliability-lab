/* SRL25 synthetic model. No browser DB, real manuscripts, media or cloud access. */
const clone = (x) => structuredClone(x);
const key = (docId, gen) => JSON.stringify([docId, gen]);
const serialized = (docId, gen, text) => JSON.stringify({docId, gen, text});
export async function sha256(bytes) {
  const buf = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(bytes));
  return Array.from(new Uint8Array(buf), x => x.toString(16).padStart(2,"0")).join("");
}
async function record(docId, gen, bytes) {
  return {docId, gen, bytes, sha256: await sha256(bytes)};
}
async function intact(r) {
  if (!r || !Number.isSafeInteger(r.gen) || r.gen < 0 || typeof r.bytes !== "string") return false;
  try {
    const p = JSON.parse(r.bytes);
    return p.docId === r.docId && p.gen === r.gen && typeof p.text === "string"
      && serialized(p.docId,p.gen,p.text) === r.bytes && await sha256(r.bytes) === r.sha256;
  } catch { return false; }
}
const same = (a,b) => !!a && !!b && a.docId === b.docId && a.gen === b.gen && a.sha256 === b.sha256 && a.bytes === b.bytes;
const floorOf = r => ({docId:r.docId, gen:r.gen, sha256:r.sha256});
const sameFloor = (a,b) => !!a && !!b && a.docId === b.docId && a.gen === b.gen && a.sha256 === b.sha256;
const equalFloor = (a,b) => (a===null&&b===null)||sameFloor(a,b);
export class SaveStateInspector {
  constructor(docId="synthetic-01", text="保存の試験") {
    this.docId=docId; this.gen=0; this.text=text; this.composition=null;
    this.history=new Map([[0,serialized(docId,0,text)]]);
    this.pending=new Map(); this.outcomes=new Map(); this.nextToken=0;
    this.db=null; this.mirror=null; this.dbVerified=null; this.mirrorVerified=null;
    this.events=[];
  }
  log(action,gen=this.gen,detail="") { this.events.push({action,docId:this.docId,gen,detail}); }
  edit(text) {
    if(typeof text!=="string") throw Error("text must be string");
    if(this.composition!==null) throw Error("commit or cancel composition first");
    if(text!==this.text) {
      this.gen++; this.text=text; this.history.set(this.gen,serialized(this.docId,this.gen,text));
      this.log("INPUT_CONFIRMED");
    }
    return this.gen;
  }
  beginComposition(text="") { if(this.composition!==null) throw Error("composition active"); this.composition=text; this.log("IME_STARTED"); }
  updateComposition(text) { if(this.composition===null) throw Error("composition not active"); this.composition=text; this.log("IME_UPDATE"); }
  cancelComposition() { if(this.composition===null) throw Error("composition not active"); this.composition=null; this.log("IME_CANCELLED"); }
  commitComposition(text=this.composition) { if(this.composition===null) throw Error("composition not active"); this.composition=null; return this.edit(text); }
  startSave() {
    const token=++this.nextToken;
    const snap=Object.freeze({token,docId:this.docId,gen:this.gen,bytes:this.history.get(this.gen)});
    this.pending.set(token,snap); this.outcomes.set(snap.gen,"DB_WRITING"); this.log("DB_WRITING",snap.gen,String(token));
    return token;
  }
  async finishSave(token, fault=null) {
    const snap=this.pending.get(token); if(!snap) return "UNKNOWN_TOKEN";
    if(fault) { this.pending.delete(token); this.outcomes.set(snap.gen,"SAVE_FAILED"); this.log("SAVE_FAILED",snap.gen,fault); return "SAVE_FAILED"; }
    const r=await record(snap.docId,snap.gen,snap.bytes);
    // Another completion may have resolved this token during hashing.
    if(this.pending.get(token)!==snap) return "STALE_TOKEN";
    this.pending.delete(token);
    if(this.db && this.db.gen>r.gen) { this.outcomes.set(r.gen,"STALE_REJECTED"); this.log("STALE_REJECTED",r.gen); return "STALE_REJECTED"; }
    if(this.db && this.db.gen===r.gen) {
      if(!same(this.db,r)) { this.outcomes.set(r.gen,"CONFLICT"); this.log("CONFLICT",r.gen); return "CONFLICT"; }
      this.outcomes.set(r.gen,"DB_SAVED"); this.log("IDEMPOTENT",r.gen); return "DB_SAVED";
    }
    this.db=r; this.dbVerified=null;
    this.outcomes.set(r.gen,"DB_SAVED"); this.log("DB_SAVED",r.gen); return "DB_SAVED";
  }
  async verifyDb() {
    const r=this.db && clone(this.db);
    if(!r || !await intact(r) || this.history.get(r.gen)!==r.bytes || !same(this.db,r)) {
      this.dbVerified=null; this.log("DB_VERIFY_FAILED",r?.gen??this.gen); return false;
    }
    this.dbVerified=clone(r); this.log("DB_READBACK_VERIFIED",r.gen); return true;
  }
  copyMirror() {
    if(!same(this.db,this.dbVerified)) return false;
    this.mirror=clone(this.db); this.mirrorVerified=null; this.log("MIRROR_WRITTEN",this.mirror.gen); return true;
  }
  async verifyMirror() {
    const r=this.mirror && clone(this.mirror);
    if(!await intact(r) || !same(this.mirror,r) || !same(this.dbVerified,r) || !same(this.db,r)) {
      this.mirrorVerified=null; this.log("MIRROR_VERIFY_FAILED",r?.gen??this.gen); return false;
    }
    this.mirrorVerified=clone(r); this.log("MIRROR_VERIFIED",r.gen); return true;
  }
  source() { return same(this.db,this.dbVerified)&&same(this.db,this.mirrorVerified)&&same(this.mirror,this.db)? clone(this.db):null; }
  status(gen=this.gen) {
    const editing=gen===this.gen;
    const writing=[...this.pending.values()].some(x=>x.gen===gen);
    const saved=this.db?.gen===gen && this.history.get(gen)===this.db.bytes;
    const verified=saved && same(this.db,this.dbVerified);
    return {
      docId:this.docId,gen,
      editing,ime: editing && this.composition!==null,
      inputConfirmed:this.history.has(gen), waiting:editing && !writing && !saved,
      writing,dbSaved:saved,readbackVerified:verified,
      mirrorVerified:verified && same(this.db,this.mirror) && same(this.db,this.mirrorVerified),
      failure:this.outcomes.get(gen)==="SAVE_FAILED",
      conflict:["CONFLICT","STALE_REJECTED"].includes(this.outcomes.get(gen)),
      unknown:!this.history.has(gen)
    };
  }
}
export class MediaLedger {
  constructor(docId="synthetic-01"){
    this.docId=docId; this.media={}; this.witness={}; this.restorations={}; this.events=[];
  }
  add(name,{capacity=8192,expiresAt=null,encrypted=false}={}){
    if(Object.hasOwn(this.media,name)) throw Error("already exists");
    this.media[name]={connected:true, capacity, expiresAt, encryptionClaim:encrypted, records:{}, latest:null, localFloor:null};
    this.witness[name]={available:true, floor:null};
  }
  log(name,result,gen=null){this.events.push({name,result,docId:this.docId,gen});return result;}
  connected(name,value){this.media[name].connected=!!value;}
  witnessAvailable(name,value){this.witness[name].available=!!value;}
  getRecord(name){const m=this.media[name];return m?.latest===null?null:m?.records[m?.latest]??null;}
  async audit(name, now=Date.now()){
    const m=this.media[name],w=this.witness[name];
    if(!m||!w||!w.available) return "UNKNOWN_WITNESS";
    if(!m.connected)return "HOLD_DISCONNECTED";
    if(m.expiresAt!==null&&now>=m.expiresAt)return "HOLD_EXPIRED";
    const r=clone(this.getRecord(name)), external=clone(w.floor), local=clone(m.localFloor), expiry=m.expiresAt;
    if(!r) return external||m.localFloor?"HOLD_ROLLBACK":"EMPTY";
    if(!await intact(r)||r.docId!==this.docId)return "HOLD_CORRUPT";
    if(this.media[name]!==m || this.witness[name]!==w || !m.connected || !w.available || !same(r,this.getRecord(name)) || !equalFloor(w.floor,external) || !equalFloor(m.localFloor,local) || m.expiresAt!==expiry)return "HOLD_CHANGED";
    if(!external) return "HOLD_UNANCHORED";
    if(r.gen<external.gen || (m.localFloor && m.localFloor.gen<external.gen))return "HOLD_ROLLBACK";
    if(r.gen>external.gen)return "HOLD_UNANCHORED";
    if(!sameFloor(external,floorOf(r)) || !sameFloor(m.localFloor,external))return "HOLD_CONFLICT";
    return "VERIFIED_SIMULATED";
  }
  async backup(name,r,{fault=null,now=Date.now()}={}){
    r=clone(r);
    const m=this.media[name],w=this.witness[name];
    if(!m||!w||!w.available)return this.log(name,"UNKNOWN_WITNESS");
    if(!m.connected)return this.log(name,"HOLD_DISCONNECTED");
    if(m.expiresAt!==null&&now>=m.expiresAt)return this.log(name,"HOLD_EXPIRED");
    if(!await intact(r)||r.docId!==this.docId)return this.log(name,"HOLD_INVALID_SOURCE");
    const audit=await this.audit(name,now);
    if(!["EMPTY","VERIFIED_SIMULATED","HOLD_UNANCHORED"].includes(audit))return this.log(name,audit,r.gen);
    if(this.media[name]!==m || this.witness[name]!==w || !m.connected || !w.available || (m.expiresAt!==null&&now>=m.expiresAt))return this.log(name,"HOLD_CHANGED",r.gen);
    const old=this.getRecord(name), f=w.floor;
    if((f&&r.gen<f.gen)||(old&&r.gen<old.gen))return this.log(name,"HOLD_ROLLBACK",r.gen);
    if((f&&r.gen===f.gen&&!sameFloor(f,floorOf(r))) || (old&&r.gen===old.gen&&!same(old,r)))return this.log(name,"HOLD_CONFLICT",r.gen);
    const size=Object.values(m.records).reduce((s,x)=>s+new TextEncoder().encode(x.bytes).length,0);
    if(!m.records[r.gen]&&size+new TextEncoder().encode(r.bytes).length>m.capacity)return this.log(name,"HOLD_CAPACITY",r.gen);
    if(fault==="write"||fault==="interrupted")return this.log(name,"HOLD_WRITE_FAILED",r.gen);
    // Independent generation: keep existing generations and write the new generation before moving the floor.
    m.records[r.gen]=clone(r);m.latest=r.gen;m.localFloor=floorOf(r);
    if(fault==="after-write")return this.log(name,"HOLD_UNANCHORED",r.gen);
    const actual=clone(this.getRecord(name));
    if(!await intact(actual)||!same(actual,r)||!same(actual,this.getRecord(name)))return this.log(name,"HOLD_READBACK",r.gen);
    if(this.media[name]!==m || this.witness[name]!==w || !m.connected || !w.available || (m.expiresAt!==null&&now>=m.expiresAt))return this.log(name,"HOLD_CHANGED",r.gen);
    // External anchor is a separate logical object; only advance after readback.
    if(w.floor&&(w.floor.gen>r.gen || (w.floor.gen===r.gen&&!sameFloor(w.floor,floorOf(r)))))return this.log(name,"HOLD_CONFLICT",r.gen);
    w.floor=floorOf(r); return this.log(name,await this.audit(name,now),r.gen);
  }
  async restore(name,{requiredGeneration,expectedSha256=null,environment="synthetic-linux",now=Date.now()}={}){
    if(!Number.isSafeInteger(requiredGeneration)||requiredGeneration<0)return this.log(name,"UNKNOWN_REQUIRED_GENERATION");
    const a=await this.audit(name,now);if(a!=="VERIFIED_SIMULATED")return this.log(name,a);
    const r=clone(this.getRecord(name));
    if(r.gen<requiredGeneration)return this.log(name,"HOLD_NOT_LATEST",r.gen);
    if(r.gen===requiredGeneration&&expectedSha256&&r.sha256!==expectedSha256)return this.log(name,"HOLD_CONFLICT",r.gen);
    // A distinct map is only a simulated destination, not a separate machine.
    const isolated=JSON.parse(JSON.stringify(r));
    if(!await intact(isolated)||!same(r,isolated)||!same(r,this.getRecord(name)))return this.log(name,"HOLD_READBACK",r.gen);
    if(await this.audit(name,now)!=="VERIFIED_SIMULATED" || !same(r,this.getRecord(name)))return this.log(name,"HOLD_CHANGED",r.gen);
    this.restorations[name]={environment,docId:r.docId,gen:r.gen,sha256:r.sha256};
    return this.log(name,"RESTORED_SIMULATED",r.gen);
  }
  exportMedia(){return clone(this.media);}
  exportWitness(){return clone(this.witness);}
  // Fault simulation and reload, never a legitimate rollback path.
  loadMedia(m){this.media=clone(m);this.restorations={};}
  loadWitness(w){this.witness=clone(w);}
}
