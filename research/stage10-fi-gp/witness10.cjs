// Synthetic single-process model, NOT a production identity or independent persistence service.
'use strict';
const {createHash}=require('node:crypto');
const sha=x=>createHash('sha256').update(x).digest('hex');
const seal=(...fields)=>sha(JSON.stringify(fields));
const ID=/^[A-Za-z0-9_-]{1,80}$/;
const KEY=/^[0-9a-f]{64}$/;
function lab(target='synthetic-document'){
 if(!ID.test(target))throw Error('TARGET');
 const genesis=Object.freeze({target,version:null,generation:0,hash:null,parent:null,actor:null,request:null,binding:null,token:seal(target,'GENESIS')});
 const receipt=new Map(), staged=new Map(), isolated=new Map();
 let history=[genesis], independentFloor=genesis, reachable=true, bodyReachable=true;
 const head=()=>history.at(-1);
 const hold=(reason,steps=[],draft=null)=>({status:'HOLD',reason,steps:steps.slice(),draft});
 const shape=p=>p && p.target===target && Number.isSafeInteger(p.generation)&&p.generation>=0 && KEY.test(p.token);
 function verify(allowAhead=false){
   if(!reachable)return 'WITNESS_UNAVAILABLE';
   if(!shape(independentFloor))return 'CHECKPOINT_MISSING_OR_INVALID';
   if(history[independentFloor.generation]?.token!==independentFloor.token)return 'CHECKPOINT_MISMATCH';
   if(!allowAhead&&independentFloor.generation!==head().generation)return 'CHECKPOINT_NOT_ADVANCED';
   if(!bodyReachable)return 'BODY_STORE_UNAVAILABLE';
   if(head().version!==null && (!staged.has(head().version)||sha(staged.get(head().version))!==head().hash))return 'HEAD_BODY_MISMATCH';
   return null;
 }
 const permitted=new WeakSet();
 function actor(name){
   if(!ID.test(name))throw Error('ACTOR');
   const opaque=Object.freeze({name});
   permitted.add(opaque);return opaque;
 }
 function read(){
   const reason=verify();
   return reason?hold(reason):{status:'VERIFIED_MODEL_ONLY',head:head(),body:head().version===null?null:staged.get(head().version)};
 }
 function write(cap,input,fault='none'){
   const steps=['EDITING','REQUESTED'];
   if(!permitted.has(cap))return hold('UNAUTHORIZED',steps);
   if(!input||input.target!==target||typeof input.request!=='string'||!ID.test(input.request)||typeof input.parent!=='string'||!KEY.test(input.parent)||typeof input.body!=='string'||input.body.length>1000000||!input.body.isWellFormed())return hold('BAD_REQUEST',steps);
   const body=input.body, hash=sha(body), binding=seal(target,cap.name,input.request,input.parent,hash);
   // Agency-local recovery: separate in-memory port for the model only.
   const quarantine=reason=>{
     steps.push('QUARANTINED');
     const key=seal(binding,'draft');
     isolated.set(key,Object.freeze({target,body,hash,state:'NOT_COMMITTED'}));
     return hold(reason,steps,key);
   };
   let state=verify();
   if(state)return quarantine(state);
   steps.push('PREPARED','CHECKPOINT_CHECKED');
   const prior=receipt.get(input.request);
   if(prior){
     if(prior.binding!==binding)return quarantine('REQUEST_CONFLICT');
     if(history[prior.generation]?.token!==prior.token)return quarantine('RECEIPT_HISTORY_MISMATCH');
     if(!staged.has(prior.version)||sha(staged.get(prior.version))!==prior.hash)return quarantine('RECEIPT_BODY_MISMATCH');
     return {status:'REPLAY',latest:head().token===prior.token,receipt:prior,steps};
   }
   if(head().token!==input.parent)return quarantine('CAS_STALE_PARENT');
   if(fault==='before_stage')return quarantine('INTERRUPTED_BEFORE_STAGE');
   if(staged.has(binding)&&sha(staged.get(binding))!==hash)return quarantine('STAGE_CONFLICT');
   staged.set(binding, body);steps.push('WRITTEN');
   if(fault==='after_stage')return quarantine('INTERRUPTED_AFTER_STAGE');
   if(sha(staged.get(binding))!==hash)return quarantine('STAGE_BODY_MISMATCH');
   steps.push('CONTENT_CHECKED');
   if(fault==='before_commit')return quarantine('INTERRUPTED_BEFORE_COMMIT');
   // Stage, authenticate, and verify inside the trusted authority. No callable raw commit port.
   state=verify();if(state)return quarantine(state);
   if(head().token!==input.parent)return quarantine('CAS_STALE_PARENT');
   const generation=head().generation+1;
   if(!Number.isSafeInteger(generation))return quarantine('GENERATION_LIMIT');
   const r=Object.freeze({target,version:binding,generation,hash,parent:input.parent,actor:cap.name,request:input.request,binding,token:seal(target,generation,hash,binding)});
   // In-process serialization only. Separate persistent services would require an authenticated CAS and reconciliation.
   history.push(r);receipt.set(input.request,r);steps.push('COMMITTED');
   if(fault==='before_witness'){
     steps.push('RECONCILE');
     return {status:'UNKNOWN',reason:'COMMITTED_CHECKPOINT_NOT_ADVANCED',steps};
   }
   independentFloor=r;steps.push('CHECKPOINT_ADVANCED');
   if(fault==='lost_ack'){
     steps.push('RECONCILE');
     return {status:'UNKNOWN',reason:'ACK_LOST',steps};
   }
   steps.push('PUBLISHED');
   return {status:'PUBLISHED',receipt:r,steps};
 }
 function recover(cap){
   if(!permitted.has(cap))return hold('UNAUTHORIZED');
   const reason=verify(true);if(reason)return hold(reason);
   independentFloor=head();return {...read(),state:'RECONCILED'};
 }
 const sandbox=Object.freeze({
   baseline(){return {history:history.slice(),floor:independentFloor,staged:new Map(staged),receipt:new Map(receipt)}},
   restore(x,planes=[]){ // Test-fixture-only snapshot restoration. Never production.
     if(planes.includes('witness')){history=x.history.slice();receipt.clear();for(const [k,v] of x.receipt)receipt.set(k,v);}
     if(planes.includes('floor'))independentFloor=x.floor;
     if(planes.includes('body')){staged.clear();for(const [k,v] of x.staged)staged.set(k,v);}
   },
   setWitness(v){reachable=v;},
   setStorage(v){bodyReachable=v;},
   clearFloor(){independentFloor=null;},
   tamperFloor(){independentFloor={...independentFloor,token:'0'.repeat(64)};},
   draft(cap,key){return permitted.has(cap)?isolated.get(key):undefined;}
 });
 return Object.freeze({services:Object.freeze({read,write,recover}),actor,sandbox});
}
module.exports={lab};
