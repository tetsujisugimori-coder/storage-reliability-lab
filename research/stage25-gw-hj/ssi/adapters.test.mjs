import {test} from "node:test";
import assert from "node:assert/strict";
import {memoAdapter,calculatorAdapter,eamAdapter,Projection} from "./adapters.mjs";
const A="a".repeat(64),B="b".repeat(64);
let seq=0;
const event=(type,idField,id,genField,gen,sha=A,eventId="e"+(++seq))=>({[idField]:id,[genField]:gen,type,eventId,sha256:sha,evidenceIdOfClaim:"synthetic-proof"});
const memo=(type,gen,sha=A,id="same")=>memoAdapter(event(type,"manuscriptId",id,"revision",gen,sha));
const calc=(type,gen,sha=A,id="same")=>calculatorAdapter(event(type,"noteId",id,"revision",gen,sha));
const eam=(type,gen,sha=A,id="same")=>eamAdapter(event(type,"evidenceId",id,"generation",gen,sha));
test("Memo and Calculator map semantic states, source IDs isolated",()=>{
 const p=new Projection();p.accept(memo("edit",1));p.accept(calc("expression_edit",1));
 p.accept(memo("transaction_complete",1));assert.ok(p.status("memo","same").states.includes("db_saved"));
 assert.ok(!p.status("calculator","same").states.includes("db_saved"));
});
test("Memo late completion cannot mark latest edit saved",()=>{
 const p=new Projection();p.accept(memo("edit",1));p.accept(memo("edit",2));p.accept(memo("transaction_complete",1));
 assert.equal(p.status("memo","same").gen,2);assert.ok(!p.status("memo","same").states.includes("db_saved"));
 assert.ok(p.status("memo","same",1).states.includes("db_saved"));
});
test("Calculator independent readback requires same generation commit and digest",()=>{
 const p=new Projection();p.accept(calc("expression_edit",2));p.accept(calc("commit_complete",1));
 assert.equal(p.accept(calc("independent_readback",2)),"HOLD_PREDECESSOR_MISSING");
 p.accept(calc("commit_complete",2));assert.equal(p.accept(calc("independent_readback",2,B)),"HOLD_DIGEST_CONFLICT");
 assert.deepEqual(p.status("calculator","same").states,["editing","conflict"]);
});
test("IME completion and cancellation distinct from DB evidence",()=>{
 const p=new Projection();p.accept(calc("compositionstart",1));p.accept(calc("compositioncancel",1));
 assert.ok(!p.status("calculator","same").states.includes("ime"));assert.ok(!p.status("calculator","same").states.includes("db_saved"));
});
test("proof states require digest and synthetic evidence ID",()=>{
 assert.throws(()=>memoAdapter({manuscriptId:"a",revision:0,eventId:"a",type:"transaction_complete"}),/MISSING/);
 assert.throws(()=>eamAdapter({evidenceId:"e",generation:-1,eventId:"a",type:"captured"}),/IDENTITY/);
 assert.throws(()=>calculatorAdapter({noteId:"a",revision:0,eventId:"a",type:"bogus"}),/UNKNOWN_EVENT/);
});
test("EAM receipt differs from DB save and independent retrieval",()=>{
 const p=new Projection();p.accept(eam("captured",1));p.accept(eam("receipt_issued",1));
 assert.ok(p.status("eam","same").states.includes("receipt_issued"));assert.ok(!p.status("eam","same").states.includes("db_saved"));
 assert.equal(p.accept(eam("cloud_preserved",1)),"HOLD_PREDECESSOR_MISSING");
 p.accept(eam("independent_retrieval",1));assert.equal(p.accept(eam("cloud_preserved",1)),"ACCEPTED_SYNTHETIC");
 assert.equal(p.accept(eam("isolated_restore",1)),"ACCEPTED_SYNTHETIC");
});
test("Memo restore requires verified readback, mirror and preserved generation",()=>{
 const p=new Projection();p.accept(memo("edit",1));p.accept(memo("transaction_complete",1));p.accept(memo("independent_readback",1));
 assert.equal(p.accept(memo("physical_preserved",1)),"HOLD_PREDECESSOR_MISSING");
 p.accept(memo("mirror_verified",1));assert.equal(p.accept(memo("isolated_restore",1)),"HOLD_PREDECESSOR_MISSING");
 p.accept(memo("physical_preserved",1));assert.equal(p.accept(memo("isolated_restore",1)),"ACCEPTED_SYNTHETIC");
});
test("duplicate event id with conflicting payload held",()=>{
 const p=new Projection();const e=memoAdapter(event("edit","manuscriptId","x","revision",1,A,"id"));
 assert.equal(p.accept(e),"ACCEPTED_SYNTHETIC");assert.equal(p.accept(e),"DUPLICATE");
 assert.equal(p.accept(memoAdapter(event("edit","manuscriptId","x","revision",2,A,"id"))),"HOLD_EVENT_ID_CONFLICT");
});
test("unknown identities and synthetic restriction do not claim saved",()=>{
 const p=new Projection();assert.deepEqual(p.status("memo","absent").states,["unknown"]);
 assert.equal(p.accept({...memo("transaction_complete",0),simulated:false}),"HOLD_INVALID_EVENT");
});
