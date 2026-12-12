// SRL9 EQ–ES: isolated reference protocol. No external I/O.
// SHA-256, authenticated identity, CAS, and anti-rollback checkpoint come from trusted adapters.
"use strict";
function makeProtocol(digest, target="synthetic/document-1") {
  if(typeof digest!=="function" || typeof target!=="string" || !target || target.length>160) throw new TypeError("protocol scope required");
  const pass=(kind,detail={})=>Object.freeze({kind,...detail});
  const stop=(reason)=>pass("HOLD",{reason});
  const initial=()=>Object.freeze({target,generation:0,version:null,hash:null,parent:null,actor:null,request:null,token:"GENESIS"});
  const tokenOf=(x)=>digest(JSON.stringify([x.target,x.generation,x.version,x.hash,x.parent,x.actor,x.request,x.restoredFrom]));
  function witness(actors) {
    const allowed=new Set(actors);
    let reachable=true, records=[initial()], receipts=new Map();
    function withAuth(actor,f) {
      if(!reachable) return stop("WITNESS_UNAVAILABLE");
      if(!allowed.has(actor)) return stop("ACTOR_UNAUTHORIZED");
      return f();
    }
    return Object.freeze({
      setReachable(v){reachable=!!v;},
      inspect(actor, floor) { return withAuth(actor,()=>{
        const head=records.at(-1);
        if(!floor || !Number.isSafeInteger(floor.generation) || floor.generation<0 ||
           typeof floor.token!=="string" || floor.target!==target) return stop("CHECKPOINT_UNKNOWN");
        const expected=records[floor.generation];
        if(!expected || expected.token!==floor.token) return stop("CHECKPOINT_MISMATCH");
        return pass("VERIFIED",{head});
      }); },
      receipt(actor, request){return withAuth(actor,()=>pass("RECEIPT",{value:receipts.get(request)||null}));},
      commit(actor, content, floor) {
        const verification=this.inspect(actor,floor);
        if(verification.kind!=="VERIFIED") return verification;
        const prior=receipts.get(content.request);
        if(prior) return prior.binding===content.binding ? pass("COMMITTED",{receipt:prior}) : stop("REQUEST_CONFLICT");
        if(verification.head.token!==content.parent) return stop("CAS_STALE_PARENT");
        const entry={target,generation:verification.head.generation+1,version:content.version,hash:content.hash,
          parent:content.parent,actor,request:content.request,restoredFrom:content.restoredFrom};
        const committed=Object.freeze({...entry,token:tokenOf(entry),binding:content.binding});
        records.push(committed);receipts.set(content.request,committed);
        return pass("COMMITTED",{receipt:committed});
      }
    });
  }
  function data() {
    const staged=new Map(), drafts=[];
    let reachable=true;
    return Object.freeze({
      setReachable(v){reachable=!!v;},
      stage(key,body){
        if(!reachable)return stop("DATA_UNAVAILABLE");
        if(staged.has(key)&&staged.get(key)!==body)return stop("IMMUTABLE_CONFLICT");
        staged.set(key,body);return pass("STAGED");
      },
      inspect(key) { return reachable ? pass("READ",{body:staged.get(key)}) : stop("DATA_UNAVAILABLE");},
      isolate(body){drafts.push(body);return drafts.length-1;},
      draft(id){return drafts[id];},
      // Fixture-only fault injection, never a production port.
      fault(key, body){if(body===undefined)staged.delete(key);else staged.set(key,body);}
    });
  }
  function evidence(data,head){
    if(head.generation===0)return pass("GENESIS");
    const x=data.inspect(head.version);
    if(x.kind!=="READ")return x;
    if(typeof x.body!=="string"||digest(x.body)!==head.hash)return stop("HEAD_DATA_MISMATCH");
    return pass("VERIFIED",{body:x.body});
  }
  function read({authority,store,actor,checkpoint}){
    const w=authority.inspect(actor,checkpoint);
    if(w.kind!=="VERIFIED")return w;
    const v=evidence(store,w.head);
    return v.kind==="VERIFIED"||v.kind==="GENESIS" ? pass(v.kind,{...v,head:w.head}) : v;
  }
  function save({authority,store,actor,checkpoint,request,parent,body,restoreRequest=null,fault=null}){
    const states=[];
    function outcome(x){return Object.freeze({...x,states:Object.freeze(states.slice())});}
    if(typeof actor!=="string" || typeof request!=="string" || !/^[A-Za-z0-9_-]{1,80}$/.test(request) ||
       typeof parent!=="string" || typeof body!=="string" || body.length>1000000 || !body.isWellFormed())
      return outcome(stop("BAD_REQUEST"));
    const w=authority.inspect(actor,checkpoint);
    if(w.kind!=="VERIFIED")return outcome(w);
    states.push("PREPARED");
    const hash=digest(body);
    if(restoreRequest!==null && (typeof restoreRequest!=="string" || restoreRequest===request))return outcome(stop("BAD_RESTORE_REFERENCE"));
    const binding=digest(JSON.stringify([target,actor,request,parent,hash,restoreRequest]));
    const version=binding;
    const prior=authority.receipt(actor,request);
    if(prior.kind!=="RECEIPT")return outcome(prior);
    if(prior.value){
      if(prior.value.binding!==binding)return outcome(stop("REQUEST_CONFLICT"));
      const original=evidence(store,prior.value);
      if(original.kind!=="VERIFIED")return outcome(original);
      // A prior receipt proves that request, not that its content is currently latest.
      return outcome(pass("REPLAY",{receipt:prior.value, latest:prior.value.token===w.head.token}));
    }
    if(w.head.token!==parent)return outcome(stop("CAS_STALE_PARENT"));
    if(restoreRequest!==null){
      const restore=authority.receipt(actor,restoreRequest);
      if(restore.kind!=="RECEIPT")return outcome(restore);
      if(!restore.value || restore.value.hash!==hash || restore.value.generation>=w.head.generation)
        return outcome(stop("RESTORE_RECEIPT_MISMATCH"));
    }
    const current=evidence(store,w.head);
    if(!["GENESIS","VERIFIED"].includes(current.kind))return outcome(current);
    if(fault==="before_write")return outcome(stop("INTERRUPTED_BEFORE_WRITE"));
    const stage=store.stage(version,body);
    if(stage.kind!=="STAGED")return outcome(stage);
    states.push("WRITTEN");
    if(fault==="after_write")return outcome(stop("INTERRUPTED_AFTER_WRITE"));
    if(fault==="corrupt_stage")store.fault(version,"fixture alteration");
    const candidate=evidence(store,{generation:1,version,hash});
    if(candidate.kind!=="VERIFIED")return outcome(candidate);
    states.push("VERIFIED");
    if(fault==="before_commit")return outcome(stop("INTERRUPTED_BEFORE_COMMIT"));
    const c=authority.commit(actor,{request,parent,binding,version,hash,restoredFrom:restoreRequest},checkpoint);
    if(c.kind!=="COMMITTED")return outcome(c);
    states.push("COMMITTED");
    if(fault==="lost_ack")return outcome(pass("UNKNOWN",{reason:"ACK_LOST"}));
    // Publish only after the authority committed; never a mutable duplicate latest pointer.
    states.push("PUBLISHED");
    return outcome(pass("PUBLISHED",{receipt:c.receipt}));
  }
  return {initial,witness,data,read,save};
}
if(typeof module!=="undefined") module.exports={makeProtocol};
