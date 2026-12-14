/* Synthetic event contract adapters; no product code, no DB/network/writes. */
const mappings = Object.freeze({
  memo: Object.freeze({
    id:"manuscriptId", generation:"revision",
    states:Object.freeze({
      compositionstart:"ime",compositionend:"input_confirmed",compositioncancel:"ime_cancelled",
      edit:"editing",confirmed:"input_confirmed",queued:"save_waiting",transaction_started:"db_writing",
      transaction_complete:"db_saved",independent_readback:"db_readback",mirror_verified:"mirror_verified",
      physical_preserved:"physical_preserved",cloud_preserved:"cloud_preserved",isolated_restore:"isolated_restore",
      conflict:"conflict",failure:"failure",unknown:"unknown"
    })
  }),
  calculator: Object.freeze({
    id:"noteId",generation:"revision",
    states:Object.freeze({
      expression_edit:"editing",compositionstart:"ime",compositionend:"input_confirmed",compositioncancel:"ime_cancelled",
      expression_confirmed:"input_confirmed",save_queued:"save_waiting",save_started:"db_writing",
      commit_complete:"db_saved",independent_readback:"db_readback",projection_verified:"mirror_verified",
      physical_preserved:"physical_preserved",cloud_preserved:"cloud_preserved",isolated_restore:"isolated_restore",
      conflict:"conflict",failure:"failure",unknown:"unknown"
    })
  }),
  eam: Object.freeze({
    id:"evidenceId",generation:"generation",
    states:Object.freeze({
      captured:"captured",register_started:"receipt_pending",receipt_issued:"receipt_issued",
      independent_retrieval:"evidence_readback",physical_preserved:"physical_preserved",
      cloud_preserved:"cloud_preserved",isolated_restore:"isolated_restore",
      conflict:"conflict",failure:"failure",unknown:"unknown"
    })
  })
});
const evidenceStates=new Set(["db_saved","db_readback","mirror_verified","captured","receipt_issued","evidence_readback","physical_preserved","cloud_preserved","isolated_restore"]);
const SHA=/^[0-9a-f]{64}$/;
const label = x=>typeof x==="string"&&x.length>0&&x.length<=128;
export function normalize(source,raw){
  const m=mappings[source];
  if(!m||!raw||!Object.hasOwn(m.states,raw.type))throw Error("UNKNOWN_EVENT");
  const id=raw[m.id],gen=raw[m.generation],state=m.states[raw.type];
  if(!label(id)||!Number.isSafeInteger(gen)||gen<0||!label(raw.eventId))throw Error("INVALID_IDENTITY");
  const needsEvidence=evidenceStates.has(state);
  if(needsEvidence&&(!SHA.test(raw.sha256??"")||!label(raw.evidenceIdOfClaim)))throw Error("MISSING_EVIDENCE_ID_OR_DIGEST");
  return Object.freeze({source,id,gen,state,eventId:raw.eventId,sha256:needsEvidence?raw.sha256:null,evidenceId:needsEvidence?raw.evidenceIdOfClaim:null,simulated:true});
}
export const memoAdapter=raw=>normalize("memo",raw);
export const calculatorAdapter=raw=>normalize("calculator",raw);
export const eamAdapter=raw=>normalize("eam",raw);
const k=(source,id)=>JSON.stringify([source,id]);
const dependencies=(source,state)=>{
 if(source==="eam"){
   if(state==="receipt_issued")return ["captured"];
   if(state==="evidence_readback")return ["receipt_issued"];
   if(state==="physical_preserved"||state==="cloud_preserved")return ["evidence_readback"];
 }else {
   if(state==="db_readback")return ["db_saved"];
   if(state==="mirror_verified")return ["db_readback"];
   if(state==="physical_preserved"||state==="cloud_preserved")return ["db_readback","mirror_verified"];
 }
 return [];
};
export class Projection{
 #docs=new Map();
 accept(e){
   // Only normalized synthetic events; no direct external capability or claim of proof.
   if(!e?.simulated||!Object.hasOwn(mappings,e.source)||!Object.values(mappings[e.source].states).includes(e.state)||!label(e.id)||!Number.isSafeInteger(e.gen)||e.gen<0||!label(e.eventId))return "HOLD_INVALID_EVENT";
   const needsEvidence=evidenceStates.has(e.state);
   if(needsEvidence&&(!SHA.test(e.sha256??"")||!label(e.evidenceId)))return "HOLD_MISSING_EVIDENCE";
   const key=k(e.source,e.id),d=this.#docs.get(key)??{latest:null,generations:new Map(),seen:new Map()};
   const payload=JSON.stringify(e),oldEvent=d.seen.get(e.eventId);
   if(oldEvent!==undefined)return oldEvent===payload?"DUPLICATE":"HOLD_EVENT_ID_CONFLICT";
   const g=d.generations.get(e.gen)??{sha256:null,states:new Set(),events:[]};
   this.#docs.set(key,d);d.generations.set(e.gen,g);
   if(g.states.has("conflict")&&needsEvidence)return "HOLD_GENERATION_CONFLICT";
   if(needsEvidence&&g.sha256!==null&&g.sha256!==e.sha256){
      g.states.add("conflict");return "HOLD_DIGEST_CONFLICT";
   }
   if(dependencies(e.source,e.state).some(x=>!g.states.has(x)))return "HOLD_PREDECESSOR_MISSING";
   if(e.state==="isolated_restore"&&!(g.states.has("physical_preserved")||g.states.has("cloud_preserved")))return "HOLD_PREDECESSOR_MISSING";
   d.seen.set(e.eventId,payload);
   if(needsEvidence)g.sha256=e.sha256;
   g.states.add(e.state);g.events.push(e);
   if(e.state==="ime_cancelled"||e.state==="input_confirmed")g.states.delete("ime");
   if(e.state==="db_saved"){g.states.delete("db_writing");g.states.delete("save_waiting");}
   // For EAM latest is captured generation; for editor latest only explicitly observed edit/confirmation.
   if(["editing","ime","input_confirmed","captured"].includes(e.state))d.latest=d.latest===null?e.gen:Math.max(d.latest,e.gen);
   return "ACCEPTED_SYNTHETIC";
 }
 status(source,id,gen=undefined){
   const d=this.#docs.get(k(source,id));
   const requested=gen??d?.latest;
   const g=d?.generations.get(requested);
   if(!g)return {source,id,gen:requested??null,latestObserved:d?.latest??null,states:["unknown"],sha256:null,simulated:true};
   const conflict=g.states.has("conflict");
   return {source,id,gen:requested,latestObserved:d.latest,states:[...g.states].filter(s=>!conflict||!evidenceStates.has(s)),sha256:g.sha256,simulated:true};
 }
}
