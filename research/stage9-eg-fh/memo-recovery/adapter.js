(function(g) {
"use strict";
const GUID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const dec = new TextDecoder("utf-8", {fatal:true,ignoreBOM:true});
const enc=new TextEncoder(), MAX=1048576;
const ok=(x,msg)=>{if(!x)throw Error(msg)};
const safe=(v)=>typeof v==="string" && GUID.test(v);
function parse(bytes) {
  ok(bytes instanceof Uint8Array && bytes.length>0 && bytes.length<=MAX,"SIZE");
  const raw=dec.decode(bytes);
  const m=/^---(\r\n|\n)([\s\S]*?)\r?\n---\r?\n\r?\n/.exec(raw);
  ok(m,"FRONT_MATTER");
  const h=Object.create(null);
  for(const line of m[2].split(/\r?\n/)){
    const p=/^([A-Za-z][A-Za-z0-9]*):[ \t]*(.+)$/.exec(line);
    ok(p&&!Object.hasOwn(h,p[1]),"META_FIELD");
    try{h[p[1]]=JSON.parse(p[2])}catch{throw Error("META_VALUE")}
  }
  ok(h.formatVersion===1 && safe(h.memoNexusId) && typeof h.title==="string" && h.title.length<=512,"MEMO_SCHEMA");
  for(const k of ["attachments"]){ok(Array.isArray(h[k]),"ATTACHMENT_METADATA")}
  const body=raw.slice(m[0].length);
  return Object.freeze({memoId:h.memoNexusId,title:h.title,updatedAt:typeof h.updatedAt==="string"?h.updatedAt:null,body,
    portableTextOnly:!h.attachments.length&&!/(?:attachment:\/\/|\.\.\/assets\/)/.test(body)});
}
async function digest(bytes){return Array.from(new Uint8Array(await g.crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("")}
async function candidate(bytes){const parsed=parse(bytes);return Object.freeze({...parsed,rawDigest:await digest(bytes),bodyDigest:await digest(enc.encode(parsed.body)),latest:"UNKNOWN"})}
async function compare(left,right){ok(left.memoId===right.memoId,"DIFFERENT_MEMOS");let a=left.body.split("\n"),b=right.body.split("\n"),first=0;while(first<Math.min(a.length,b.length)&&a[first]===b[first])first++;
return {unchanged:left.bodyDigest===right.bodyDigest,firstLine:first+1,before:a[first]??null,after:b[first]??null,latest:"UNKNOWN"}}
async function prepare(bytes,expected) {
   const c=await candidate(bytes);ok(c.rawDigest===expected,"DIGEST_CONFLICT");ok(c.portableTextOnly,"ASSETS_REQUIRE_FULL_RESTORE");
   return Object.freeze({type:"memo-nexus-quarantine-preview-v1",sourceArtifactSha256:c.rawDigest,bodySha256:c.bodyDigest,latest:"UNKNOWN",
   decision:"EXPLICIT_CANDIDATE_SELECTED_NOT_PRODUCT_COMMIT",memoId:c.memoId,title:c.title,body:c.body});
}
const api={parse,candidate,compare,prepare,digest};g.MemoSrl9=api;if(typeof module==="object")module.exports=api;
})(globalThis);
