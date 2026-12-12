"use strict";
// Synthetic decision kernel, not an authenticated source, network service or write gate.
const HEX=/^[a-f0-9]{64}$/;
const nonempty=x=>typeof x==="string"&&x.length>0&&x.length<=128;
function valid(x){
  return !!x&&nonempty(x.stream)&&Number.isSafeInteger(x.generation)&&x.generation>=0&&
    HEX.test(typeof x.hash==="string"?x.hash:"")&&
    (x.generation===0?x.parent===null:HEX.test(typeof x.parent==="string"?x.parent:""))&&x.committed===true;
}
const equal=(a,b)=>a.stream===b.stream&&a.generation===b.generation&&a.hash===b.hash&&a.parent===b.parent;
function decide(input){
  const r=(status,reason,domains=0)=>({status,reason,domains,mayWrite:false,scope:"SYNTHETIC_DECISION_ONLY"});
  if(!input||typeof input!=="object"||Array.isArray(input))return r("UNKNOWN","INVALID_REQUEST");
  const {body,ledger,anchors,domainRegistry,minDomains=2}=input;
  if(!valid(body)||!valid(ledger))return r("HOLD","BAD_OR_MISSING_LOCAL_RECORD");
  if(!equal(body,ledger))return r("HOLD","BODY_LEDGER_DISAGREE");
  if(!Array.isArray(anchors)||!domainRegistry||!Number.isInteger(minDomains)||minDomains<2)
    return r("UNKNOWN","INDEPENDENT_OBSERVATIONS_REQUIRED");
  const unique=new Set(),domains=new Set();
  let unavailable=false;
  for(const a of anchors){
    if(!a||!nonempty(a.source)||!Object.hasOwn(domainRegistry,a.source)||unique.has(a.source))
      return r("UNKNOWN","INVALID_OR_DUPLICATE_SOURCE_ID");
    unique.add(a.source);
    const domain=domainRegistry[a.source];
    if(!nonempty(domain))return r("UNKNOWN","UNKNOWN_DOMAIN");
    if(a.state==="UNAVAILABLE"){unavailable=true;continue;}
    if(a.state!=="OBSERVED"||!valid(a.record)||a.record.stream!==body.stream)
      return r("UNKNOWN","MISSING_OR_INVALID_OBSERVATION");
    domains.add(domain);
    if(!equal(body,a.record))return r("HOLD","INDEPENDENT_RECORD_DISAGREES",domains.size);
  }
  if(unavailable||domains.size<minDomains)return r("UNKNOWN","INDEPENDENT_OBSERVATIONS_REQUIRED",domains.size);
  return r("MATCHED_OBSERVED_RECORDS","NOT_PROOF_AGAINST_CO_ROLLBACK",domains.size);
}
if(typeof module==="object")module.exports={decide};
