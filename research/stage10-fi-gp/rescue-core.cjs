(function(g) {
'use strict';
const MAX=262144, MAX_BATCH=8, decoder=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}), enc=new TextEncoder(), raw=new WeakMap();
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
function requireOk(x,name){if(!x)throw Error(name)}
async function digest(b){return hex(new Uint8Array(await g.crypto.subtle.digest("SHA-256",b)))}
async function candidate(input,source){
 requireOk(input instanceof Uint8Array&&input.byteLength<=MAX,"SIZE_OR_BYTES");
 const b=new Uint8Array(input), hash=await digest(b);
 let body=null, memo=null,title=null,time=null,gen=null,kind="UNKNOWN_FORMAT",warning=null;
 try {
  const s=decoder.decode(b);
  if(!s.length){kind="EMPTY_FILE";body=""}
  else if(s.startsWith("---\n")||s.startsWith("---\r\n")){
   const m=/^---(?:\r\n|\n)([\s\S]*?)\r?\n---\r?\n\r?\n/.exec(s);requireOk(m,"MALFORMED_HEADER");
   const h=Object.create(null);
   for(const row of m[1].split(/\r?\n/)){
    const a=/^([A-Za-z][A-Za-z0-9]*):[ \t]*(.+)$/.exec(row);
    requireOk(a&&!Object.hasOwn(h,a[1]),"DUPLICATE_OR_INVALID_HEADER");
    h[a[1]]=JSON.parse(a[2]);
   }
   if(h.formatVersion!==1){kind="UNKNOWN_FORMAT";warning="UNKNOWN_VERSION"}
   else {
    requireOk(typeof h.memoNexusId==="string"&&/^[\w.-]{1,128}$/.test(h.memoNexusId)&&typeof h.title==="string"&&h.title.length<=1024&&Array.isArray(h.attachments),"MALFORMED_METADATA");
    body=s.slice(m[0].length);memo=h.memoNexusId;title=h.title;time=typeof h.updatedAt==="string"?h.updatedAt:null;
    gen=Number.isSafeInteger(h.generation)&&h.generation>=0?h.generation:null;
    kind="MEMO_V1";if(h.attachments.length||/(?:attachment:\/\/|\.\.\/assets\/)/.test(body))warning="ATTACHMENTS_NOT_INCLUDED";
   }
  }
 }catch(e){kind="DAMAGED_OR_INVALID";warning=e.message}
 const item=Object.freeze({source:String(source??"UNKNOWN").slice(0,250),kind,warning,memo,title,time,generation:gen,bytes:b.length,rawSha256:hash,characters:body===null?null:[...body].length,body,bodySha256:body===null?null:await digest(enc.encode(body)),latestness:"UNKNOWN"});
 raw.set(item,b); return item;
}
function compare(a,b){
 requireOk(raw.has(a)&&raw.has(b),"UNBOUND");
 if(a.body===null||b.body===null)return {comparable:false,rawIdentical:a.rawSha256===b.rawSha256,latestness:"UNKNOWN"};
 const ac=a.body.split("\n"),bc=b.body.split("\n");let n=0;while(n<ac.length&&n<bc.length&&ac[n]===bc[n])n++;
 return {comparable:true,identical:a.body===b.body,firstDifferentLine:a.body===b.body?null:n+1,a:ac[n]??null,b:bc[n]??null,latestness:"UNKNOWN"};
}
async function packageSelected(rows){
 requireOk(Array.isArray(rows)&&rows.length>=1&&rows.length<=MAX_BATCH&&new Set(rows).size===rows.length,"SELECTION");
 const entries=[];
 for(const item of rows) {
  const b=raw.get(item); requireOk(b instanceof Uint8Array&&await digest(b)===item.rawSha256,"SOURCE_BINDING");
  const {body,...metadata}=item; entries.push({metadata,rawHex:hex(b)});
 }
 return JSON.stringify({type:"SRL10-RECOVERY-NOT-COMMIT",latestness:"UNKNOWN",entries});
}
async function verifyExport(serialized,rows){
 requireOk(typeof serialized==="string"&&serialized.length<=2*MAX_BATCH*MAX+65536,"SIZE_OR_BYTES");
 requireOk(Array.isArray(rows)&&rows.length,"EXPECTED_REQUIRED");
 const obj=JSON.parse(serialized);requireOk(obj?.type==="SRL10-RECOVERY-NOT-COMMIT"&&obj.latestness==="UNKNOWN"&&Array.isArray(obj.entries)&&obj.entries.length===rows.length,"EXPORT_SHAPE");
 for(let i=0;i<rows.length;i++){
  const item=rows[i], b=raw.get(item), e=obj.entries[i];requireOk(b&&e?.rawHex===hex(b),"EXPORT_BYTES");
  const {body,...expectedMetadata}=item; requireOk(JSON.stringify(e.metadata)===JSON.stringify(expectedMetadata),"EXPORT_METADATA");
 }
 return true;
}
function uniqueName(suffix,occupied=new Set()){
 requireOk(typeof suffix==="string"&&/^[0-9a-f-]{8,64}$/.test(suffix),"TOKEN");
 for(let i=0;i<100;i++){const name="SRL10-quarantine-"+suffix+(i?"-"+i:"")+".json";if(!occupied.has(name))return name}
 throw Error("COLLISION_LIMIT");
}
const api={candidate,compare,packageSelected,verifyExport,uniqueName,MAX,MAX_BATCH};g.SRL10Rescue=api;if(typeof module==="object")module.exports=api;
})(globalThis);
