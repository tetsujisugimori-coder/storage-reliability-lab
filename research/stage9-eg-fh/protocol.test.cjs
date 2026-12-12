// Run: node --test protocol.test.cjs
"use strict";
const {test}=require("node:test");
const a=require("node:assert/strict");
const {createHash}=require("node:crypto");
const {makeProtocol}=require("./protocol.cjs");
const digest=s=>createHash("sha256").update(s,"utf8").digest("hex");
const p=makeProtocol(digest);
function setup(){
  const authority=p.witness(["writer-a","writer-b"]),store=p.data(), actor="writer-a";
  const checkpoint=p.initial();
  const req={authority,store,actor,checkpoint,request:"one",parent:checkpoint.token,body:"合成 draft 1"};
  return {authority,store,actor,checkpoint,req};
}
const first=(c)=>{const r=p.save(c.req);a.equal(r.kind,"PUBLISHED");return r.receipt;};
test("normal: prepared→written→verified→committed→published; verify exact UTF-8",()=>{
  const c=setup(); const r=p.save(c.req);
  a.equal(r.kind,"PUBLISHED");
  a.deepEqual(r.states,["PREPARED","WRITTEN","VERIFIED","COMMITTED","PUBLISHED"]);
  a.equal(r.receipt.generation,1);a.equal(r.receipt.hash,digest(c.req.body));
  a.equal(p.read({...c,checkpoint:r.receipt}).body,c.req.body);
});
test("receipt replay must be exact",()=>{
  const c=setup();const entry=first(c);const r=p.save(c.req);
  a.equal(r.kind,"REPLAY");a.equal(r.latest,true);a.strictEqual(r.receipt,entry);
  a.equal(c.authority.inspect(c.actor,entry).head.generation,1);
});
test("same request with changed body is rejected",()=>{
  const c=setup();first(c);a.equal(p.save({...c.req,body:"changed"}).reason,"REQUEST_CONFLICT");
});
test("same request with different verified actor is rejected",()=>{
  const c=setup();first(c);a.equal(p.save({...c.req,actor:"writer-b"}).reason,"REQUEST_CONFLICT");
});
test("same request with changed parent is rejected",()=>{
  const c=setup();const entry=first(c);
  a.equal(p.save({...c.req,parent:entry.token}).reason,"REQUEST_CONFLICT");
});
test("stale new request stops; local draft remains if isolated",()=>{
  const c=setup();const entry=first(c);const id=c.store.isolate("別案");
  a.equal(p.save({...c.req,request:"two"}).reason,"CAS_STALE_PARENT");
  a.equal(c.store.draft(id),"別案");a.strictEqual(c.authority.inspect(c.actor,entry).head,entry);
});
test("CAS race between verification and authority commit defeats lost update",()=>{
  const c=setup();let winner;
  const hooked={inspect:c.authority.inspect,receipt:c.authority.receipt,commit(...args){
    winner=p.save({...c.req,authority:c.authority,actor:"writer-b",request:"race",body:"winner"});
    return c.authority.commit(...args);
  }};
  a.equal(p.save({...c.req,authority:hooked}).reason,"CAS_STALE_PARENT");
  a.equal(winner.kind,"PUBLISHED");
  a.equal(p.read(c).body,"winner");
});
test("interruption before write keeps head empty",()=>{
  const c=setup();const r=p.save({...c.req,fault:"before_write"});
  a.deepEqual(r.states,["PREPARED"]);a.equal(p.read(c).kind,"GENESIS");
  first(c);
});
test("interruption after write leaves uncommitted object unpublished",()=>{
  const c=setup(); const r=p.save({...c.req,fault:"after_write"});
  a.deepEqual(r.states,["PREPARED","WRITTEN"]);a.equal(p.read(c).kind,"GENESIS");
  first(c);
});
test("interruption after verification before witness is retryable",()=>{
  const c=setup();const r=p.save({...c.req,fault:"before_commit"});
  a.deepEqual(r.states,["PREPARED","WRITTEN","VERIFIED"]);a.equal(p.read(c).kind,"GENESIS");
  first(c);
});
test("corrupt staged bytes never become authoritative",()=>{
  const c=setup();const r=p.save({...c.req,fault:"corrupt_stage"});
  a.equal(r.reason,"HEAD_DATA_MISMATCH");a.equal(p.read(c).kind,"GENESIS");
  a.equal(p.save(c.req).reason,"IMMUTABLE_CONFLICT");
});
test("lost ACK is initially unknown; receipt replay does not double commit",()=>{
  const c=setup();const r=p.save({...c.req,fault:"lost_ack"});
  a.equal(r.kind,"UNKNOWN");a.equal(r.states.at(-1),"COMMITTED");
  const res=p.save(c.req);a.equal(res.kind,"REPLAY");
  a.equal(res.receipt.generation,1);a.equal(res.latest,true);
});
test("historical receipt cannot present old edit as current",()=>{
  const c=setup();const r=first(c);
  a.equal(p.save({...c.req,checkpoint:r,parent:r.token,request:"two",body:"new"}).kind,"PUBLISHED");
  const old=p.save(c.req);a.equal(old.kind,"REPLAY");a.equal(old.latest,false);
  a.equal(p.read(c).body,"new");
});
test("checkpoint detects witness rollback when retained outside fault domain",()=>{
  const c=setup();const entry=first(c);const restoredAuthority=p.witness([c.actor]);
  a.equal(p.read({...c,authority:restoredAuthority,checkpoint:entry}).reason,"CHECKPOINT_MISMATCH");
});
test("known token on wrong branch/same generation is rejected",()=>{
  const c=setup();const entry=first(c);
  const unrelated=setup();const other=p.save({...unrelated.req,body:"another"}).receipt;
  a.equal(p.read({...c,checkpoint:other}).reason,"CHECKPOINT_MISMATCH");
  a.equal(p.read({...c,checkpoint:entry}).kind,"VERIFIED");
});
test("missing external checkpoint and witness outage fail closed",()=>{
  const c=setup();
  a.equal(p.save({...c.req,checkpoint:null}).reason,"CHECKPOINT_UNKNOWN");
  c.authority.setReachable(false);a.equal(p.read(c).reason,"WITNESS_UNAVAILABLE");
  a.equal(p.save(c.req).reason,"WITNESS_UNAVAILABLE");
  c.authority.setReachable(true);first(c);
});
test("corrupted head data blocks read + further write",()=>{
  const c=setup();const entry=first(c);
  c.store.fault(entry.version,"bad body");
  a.equal(p.read(c).reason,"HEAD_DATA_MISMATCH");
  a.equal(p.save({...c.req,parent:entry.token,request:"two"}).reason,"HEAD_DATA_MISMATCH");
});
test("missing saved data stops; cannot recover by guessing from witness",()=>{
  const c=setup();const entry=first(c);c.store.fault(entry.version,undefined);
  a.equal(p.read(c).reason,"HEAD_DATA_MISMATCH");
  a.equal(p.save(c.req).reason,"HEAD_DATA_MISMATCH");
});
test("data outage stops and does not change authority",()=>{
  const c=setup();c.store.setReachable(false);
  a.equal(p.save(c.req).reason,"DATA_UNAVAILABLE");a.equal(p.read(c).kind,"GENESIS");
});
test("untrusted actor and malformed request fail closed",()=>{
  const c=setup(); a.equal(p.save({...c.req,actor:"not-permitted"}).reason,"ACTOR_UNAUTHORIZED");
  a.equal(p.save({...c.req,request:"spaces bad"}).reason,"BAD_REQUEST");
  a.equal(p.save({...c.req,body:"\uD800"}).reason,"BAD_REQUEST");
});
test("fault-domain limit: witness AND checkpoint wrongly restored, no visible contradiction",()=>{
  const c=setup();first(c);const rolled=setup();
  // Synthetic expected *limitation*, not evidence that simultaneous rollback is prevented.
  a.equal(p.read(rolled).kind,"GENESIS");
});

test("adopt historical body explicitly as a new generation without resetting head",()=>{
  const c=setup(); const one=first(c);
  const two=p.save({...c.req,request:"two",body:"second",parent:one.token}).receipt;
  a.equal(p.save({...c.req,request:"three",body:"neither",parent:two.token,restoreRequest:"one"}).reason,"RESTORE_RECEIPT_MISMATCH");
  const three=p.save({...c.req,request:"three",parent:two.token,restoreRequest:"one"}).receipt;
  a.equal(three.generation,3);a.equal(three.parent,two.token);a.equal(three.restoredFrom,"one");
  a.equal(p.read(c).body,c.req.body);
});
test("external checkpoint from a different stream cannot be used",()=>{
  const c=setup();first(c);
  const other=makeProtocol(digest,"synthetic/document-2").initial();
  a.equal(p.read({...c,checkpoint:other}).reason,"CHECKPOINT_UNKNOWN");
});
