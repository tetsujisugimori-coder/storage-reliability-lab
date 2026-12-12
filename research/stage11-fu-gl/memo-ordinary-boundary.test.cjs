'use strict';
const test=require('node:test'), a=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), crypto=require('node:crypto');
const {createOrdinaryWriter,digest}=require('./memo-ordinary-boundary.cjs');
const file=process.env.MEMO_FOUNDATION||process.argv[2];
if(!file)throw Error('Set MEMO_FOUNDATION to the exact fixed upstream file');
const bytes=fs.readFileSync(file); a.equal(crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),'56f81461221bd9f9e8dbec1805ea61b9d0ddfeb3');
const env={module:{exports:{}}, structuredClone, console, queueMicrotask, setTimeout, clearTimeout};
vm.runInNewContext(bytes.toString(),env);
const {createNoteSaveFoundation,createSaveRequest}=env.module.exports;
function rig(flags={}) {
 let head={subject:'demo',state:'VERIFIED',generation:0,token:'g0'}, body=null, staged=[];
 const port={
   async observe(){return flags.missing?null:head;},
   async stage(p){staged.push(p);return {key:'fixture',hash:flags.badStage?'0'.repeat(64):p.hash,requestId:p.requestId};},
   async commitVerified(token,p,r){
     if(flags.conflict||head.token!==token||digest(p.bytes)!==r.hash) return null;
     body=p.bytes;head={subject:'demo',state:'VERIFIED',generation:p.generation,token:p.hash};
     return flags.lostAck?null:{state:'COMMITTED',hash:p.hash,generation:p.generation,requestId:p.requestId};
   }};
 const q=createNoteSaveFoundation({writeSnapshot:createOrdinaryWriter({appBuild:flags.olderBuild?'other':'stage11',authorizedBuild:'stage11',port})});
 const run=(revision=1,body='safe sample',opt={})=>q.enqueueSave(createSaveRequest({noteId:'demo',revision,snapshot:{body},saveRequestId:'r'+revision,...opt}));
 return {run, body:()=>body, staged};
}
test('actual fixed queue passes two authorized ordinary saves in isolated writer fixture',async()=>{const q=rig();await q.run();await q.run(2,'second');a.equal(JSON.parse(q.body()).body,'second');});
test('unconfirmed freshness stops before stage',async()=>{const q=rig({missing:true});await a.rejects(q.run(),/FRESHNESS/);a.equal(q.staged.length,0);a.equal(q.body(),null);});
test('generation gap holds',async()=>{const q=rig();await a.rejects(q.run(2),/FRESHNESS/);a.equal(q.body(),null);});
test('unexpected build refused at legitimate injected port',async()=>{const q=rig({olderBuild:true});await a.rejects(q.run(),/BUILD_REFUSED/);a.equal(q.body(),null);});
test('modified stage receipt refuses publication',async()=>{const q=rig({badStage:true});await a.rejects(q.run(),/STAGE_UNCONFIRMED/);a.equal(q.staged.length,1);a.equal(q.body(),null);});
test('conflict CAS refuses publication',async()=>{const q=rig({conflict:true});await a.rejects(q.run(),/COMMIT_UNCONFIRMED/);a.equal(q.body(),null);});
test('lost acknowledgement is not mislabeled confirmed, no blind retry',async()=>{const q=rig({lostAck:true});await a.rejects(q.run(),/COMMIT_UNCONFIRMED/);a.equal(JSON.parse(q.body()).body,'safe sample');a.equal(q.staged.length,1);});
test('non-note write is not accepted by the narrow boundary',async()=>{const q=rig();await a.rejects(q.run(1,'safe sample',{resourceType:'workspace'}),/SHAPE_REFUSED/);a.equal(q.body(),null);});
