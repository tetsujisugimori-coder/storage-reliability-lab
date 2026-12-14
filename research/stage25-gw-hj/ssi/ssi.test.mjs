import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {SaveStateInspector,MediaLedger,sha256} from "./ssi.mjs";
import {persistMedia,persistWitness,loadMedia,loadWitness} from "./ledger-files.mjs";
async function saved(s){
  assert.equal(await s.finishSave(s.startSave()),"DB_SAVED");
  assert.equal(await s.verifyDb(),true);
  assert.equal(s.copyMirror(),true);
  assert.equal(await s.verifyMirror(),true);
  return s.source();
}
function setup(opts={}){const s=new SaveStateInspector(); const l=new MediaLedger();l.add("SSD",opts);return {s,l};}
test("actual UTF-8 SHA-256 against Node built-in",async()=>{assert.equal(await sha256("保存"),createHash("sha256").update("保存").digest("hex"));});
test("older completion cannot mark new edit saved",async()=>{
 const s=new SaveStateInspector(),t=s.startSave();s.edit("次の入力");
 assert.equal(await s.finishSave(t),"DB_SAVED");assert.equal(s.status(0).dbSaved,true);assert.equal(s.status(1).dbSaved,false);assert.equal(s.status(1).waiting,true);
 assert.equal(await s.verifyDb(),true);assert.equal(s.status(1).readbackVerified,false);
});
test("reverse completion rejects stale writes",async()=>{
 const s=new SaveStateInspector(), t0=s.startSave();s.edit("次世代");const t1=s.startSave();
 assert.equal(await s.finishSave(t1),"DB_SAVED");assert.equal(await s.finishSave(t0),"STALE_REJECTED");
 assert.equal(s.db.gen,1);assert.match(s.db.bytes,/次世代/);assert.equal(s.status(0).conflict,true);
});
test("simultaneous save completions cannot regress committed generation",async()=>{
 const s=new SaveStateInspector(),t0=s.startSave();s.edit("次世代");const t1=s.startSave();
 await Promise.all([s.finishSave(t1),s.finishSave(t0)]);
 assert.equal(s.db.gen,1);assert.equal(s.status().dbSaved,true);
});
test("IME cancel leaves no confirmed generation and save excludes pending text",async()=>{
 const s=new SaveStateInspector();s.beginComposition("未確定");s.updateComposition("保存試験");
 assert.equal(s.status().ime,true);await s.finishSave(s.startSave());s.cancelComposition();
 assert.equal(s.gen,0);assert.doesNotMatch(s.db.bytes,/未確定|保存試験/);
});
test("IME commit creates confirmed generation, not confirmed save",()=>{
 const s=new SaveStateInspector();s.beginComposition("確定");s.commitComposition();
 assert.equal(s.gen,1);assert.equal(s.status().ime,false);assert.equal(s.status().inputConfirmed,true);assert.equal(s.status().waiting,true);
});
test("write/readback/mirror are separate evidence stages",async()=>{
 const s=new SaveStateInspector();await s.finishSave(s.startSave());
 assert.equal(s.status().dbSaved,true);assert.equal(s.status().readbackVerified,false);assert.equal(s.source(),null);
 await s.verifyDb();assert.equal(s.status().mirrorVerified,false);assert.equal(s.source(),null);
 s.copyMirror();assert.equal(s.status().mirrorVerified,false);await s.verifyMirror();assert.ok(s.source());
});
test("mirror corruption invalidates readback and export source",async()=>{
 const s=new SaveStateInspector();await saved(s);s.mirror.bytes="broken";
 assert.equal(await s.verifyMirror(),false);assert.equal(s.status().mirrorVerified,false);assert.equal(s.source(),null);
});
test("DB corruption invalidates independent readback",async()=>{
 const s=new SaveStateInspector();await saved(s);s.db.bytes="broken";
 assert.equal(await s.verifyDb(),false);assert.equal(s.status().dbSaved,false);assert.equal(s.source(),null);
});
for(const fault of ["process termination","disk full","power interruption equivalent","write failed"])test("failed synthetic save: "+fault,async()=>{
 const s=new SaveStateInspector();const r=await saved(s);s.edit("次世代");const t=s.startSave();
 assert.equal(await s.finishSave(t,fault),"SAVE_FAILED");assert.equal(s.db.sha256,r.sha256);assert.equal(s.status().dbSaved,false);assert.equal(s.status().failure,true);
});
test("per-medium independent generations and restore requested minimum",async()=>{
 const {s,l}=setup();l.add("Cloud",{encrypted:true});
 const r0=await saved(s);assert.equal(await l.backup("SSD",r0),"VERIFIED_SIMULATED");s.edit("世代1");const r1=await saved(s);
 assert.equal(await l.backup("Cloud",r1),"VERIFIED_SIMULATED");
 assert.equal(l.witness.SSD.floor.gen,0);assert.equal(l.witness.Cloud.floor.gen,1);
 assert.equal(await l.restore("SSD",{requiredGeneration:1}),"HOLD_NOT_LATEST");
 assert.equal(await l.restore("Cloud",{requiredGeneration:1,expectedSha256:r1.sha256}),"RESTORED_SIMULATED");
});
test("same generation different valid digest conflicts",async()=>{
 const {s,l}=setup();const r=await saved(s);assert.equal(await l.backup("SSD",r),"VERIFIED_SIMULATED");
 const different=new SaveStateInspector(s.docId,"別内容"), forged=await saved(different);
 assert.equal(await l.backup("SSD",forged),"HOLD_CONFLICT");
});
test("combined medium + local lower-bound rollback detected by separate witness",async()=>{
 const {s,l}=setup();const r0=await saved(s);await l.backup("SSD",r0);const old=l.exportMedia();
 s.edit("新");const r1=await saved(s);await l.backup("SSD",r1);l.loadMedia(old);
 assert.equal(await l.audit("SSD"),"HOLD_ROLLBACK");
 assert.equal(await l.restore("SSD",{requiredGeneration:1}),"HOLD_ROLLBACK");
});
test("unavailable witness is UNKNOWN, cannot restore",async()=>{
 const {s,l}=setup();await l.backup("SSD",await saved(s));l.witnessAvailable("SSD",false);
 assert.equal(await l.audit("SSD"),"UNKNOWN_WITNESS");
 assert.equal(await l.restore("SSD",{requiredGeneration:0}),"UNKNOWN_WITNESS");
});
test("total rollback including trusted witness cannot be detected without independent anchor; require current generation",async()=>{
 const {s,l}=setup();await l.backup("SSD",await saved(s));const old=l.exportMedia(),w=l.exportWitness();
 s.edit("新");await l.backup("SSD",await saved(s));l.loadMedia(old);l.loadWitness(w);
 // Model is incapable of distinguishing a fully valid old universe without another current authority.
 assert.equal(await l.audit("SSD"),"VERIFIED_SIMULATED");
 assert.equal(await l.restore("SSD",{requiredGeneration:1}),"HOLD_NOT_LATEST");
});
test("interruption after write before witness: unanchored; retry readback can advance",async()=>{
 const {s,l}=setup();await l.backup("SSD",await saved(s));s.edit("新");const r=await saved(s);
 assert.equal(await l.backup("SSD",r,{fault:"after-write"}),"HOLD_UNANCHORED");assert.equal(l.witness.SSD.floor.gen,0);
 assert.equal(await l.audit("SSD"),"HOLD_UNANCHORED");assert.equal(await l.restore("SSD",{requiredGeneration:1}),"HOLD_UNANCHORED");
 assert.equal(await l.backup("SSD",r),"VERIFIED_SIMULATED");assert.equal(l.witness.SSD.floor.gen,1);
});
test("older backup cannot replace latest; old generation retained",async()=>{
 const {s,l}=setup();const r0=await saved(s);await l.backup("SSD",r0);s.edit("新");const r1=await saved(s);await l.backup("SSD",r1);
 assert.equal(await l.backup("SSD",r0),"HOLD_ROLLBACK");assert.equal(l.media.SSD.latest,1);assert.equal(l.media.SSD.records[0].sha256,r0.sha256);
});
test("disconnect/reconnect without conflating prior backup status",async()=>{
 const {s,l}=setup();await l.backup("SSD",await saved(s));l.connected("SSD",false);
 assert.equal(await l.audit("SSD"),"HOLD_DISCONNECTED");l.connected("SSD",true);assert.equal(await l.audit("SSD"),"VERIFIED_SIMULATED");
});
test("capacity and expiry are independent gates",async()=>{
 const {s,l}=setup({capacity:1});const r=await saved(s);assert.equal(await l.backup("SSD",r),"HOLD_CAPACITY");
 l.add("Expired",{expiresAt:100});assert.equal(await l.backup("Expired",r,{now:100}),"HOLD_EXPIRED");
});
test("simulated write failure does not advance witness or latest",async()=>{
 const {s,l}=setup();const r0=await saved(s);await l.backup("SSD",r0);s.edit("新");const r1=await saved(s);
 assert.equal(await l.backup("SSD",r1,{fault:"interrupted"}),"HOLD_WRITE_FAILED");assert.equal(l.media.SSD.latest,0);assert.equal(l.witness.SSD.floor.gen,0);
});
test("tampered bytes rejected; no verified readback",async()=>{
 const {s,l}=setup();await l.backup("SSD",await saved(s));l.media.SSD.records[0].bytes="tampered";
 assert.equal(await l.audit("SSD"),"HOLD_CORRUPT");assert.equal(await l.restore("SSD",{requiredGeneration:0}),"HOLD_CORRUPT");
});
test("logical file persistence and reload of independent witness detect medium + local lower-bound rollback",async()=>{
 const tmp=await mkdtemp(join(tmpdir(),"ssi25-"));try {
   const {s,l}=setup(),m=join(tmp,"medium","ledger.json"),w=join(tmp,"witness","anchor.json"),old=join(tmp,"old","ledger.json");
   await l.backup("SSD",await saved(s));await persistMedia(old,l);
   s.edit("新");await l.backup("SSD",await saved(s));await persistMedia(m,l);await persistWitness(w,l);
   const restarted=new MediaLedger();await loadMedia(m,restarted);await loadWitness(w,restarted);assert.equal(await restarted.audit("SSD"),"VERIFIED_SIMULATED");
   await loadMedia(old,restarted);assert.equal(await restarted.audit("SSD"),"HOLD_ROLLBACK");
 }finally{await rm(tmp,{recursive:true,force:true});}
});
test("concurrent backups cannot replace newer generation with older generation",async()=>{
 const {s,l}=setup();const r0=await saved(s);s.edit("新");const r1=await saved(s);
 await Promise.all([l.backup("SSD",r1), l.backup("SSD",r0)]);
 assert.equal(l.media.SSD.latest,1);assert.equal(l.witness.SSD.floor.gen,1);assert.equal(await l.audit("SSD"),"VERIFIED_SIMULATED");
});
test("adversarial in-place bytes mutation during async audit cannot yield false VERIFIED",async()=>{
 const {s,l}=setup();await l.backup("SSD",await saved(s));
 const pending=l.audit("SSD");l.media.SSD.records[0].bytes="tampered-during-digest";
 assert.equal(await pending,"HOLD_CHANGED");assert.equal(await l.audit("SSD"),"HOLD_CORRUPT");
});
test("adversarial floor mutation during async audit must invalidate the observation",async()=>{
 const {s,l}=setup();await l.backup("SSD",await saved(s));
 const pending=l.audit("SSD");l.witness.SSD.floor.sha256="tampered-during-digest";
 assert.equal(await pending,"HOLD_CHANGED");assert.equal(await l.audit("SSD"),"HOLD_CONFLICT");
});
test("expiry/connect changes during asynchronous audit invalidate observation",async()=>{
 const {s,l}=setup();await l.backup("SSD",await saved(s));
 let p=l.audit("SSD",100);l.media.SSD.expiresAt=0;assert.equal(await p,"HOLD_CHANGED");
 l.media.SSD.expiresAt=null;p=l.audit("SSD");l.connected("SSD",false);assert.equal(await p,"HOLD_CHANGED");
});
