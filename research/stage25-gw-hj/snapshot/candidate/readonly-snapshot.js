/* SRL25 isolated Memo-Nexus read-only acquisition candidate. No storage-open/write API. */
(function(root){
  'use strict';
  const FORMAT='memo-nexus-srl-readonly-snapshot-v1';
  const keys=Object.freeze({notes:'id',collections:'id',tags:'id',attachments:'id','note-tombstones':'noteId','note-conflicts':'id'});
  const stores=Object.freeze(Object.keys(keys));
  const te=new TextEncoder();
  const ensure=(yes,code)=>{if(!yes)throw Object.assign(new Error(code),{code});};
  const abortIf=(signal)=>ensure(!signal?.aborted,'ACQUISITION_INTERRUPTED');
  const digest=async(bytes)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  // Numeric arrays avoid dependence on browser btoa argument length limits. Strict byte budget below.
  const maxBinary=64*1024*1024;
  function b64(bytes){let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(s);}
  async function encode(value, state={bytes:0,ancestors:new Set()}){
    const t=typeof value;
    if(value===null)return ['null'];
    if(t==='string'||t==='boolean')return [t,value];
    if(t==='undefined')return ['undefined'];
    if(t==='number'){ensure(Number.isFinite(value),'UNSUPPORTED_NUMBER');return ['number',Object.is(value,-0)?'-0':String(value)];}
    ensure(t==='object'&&!state.ancestors.has(value),'UNSUPPORTED_OR_CYCLIC_VALUE');
    state.ancestors.add(value);
    try{
      if(value instanceof Date){ensure(Number.isFinite(value.getTime()),'INVALID_DATE');return ['date',value.toISOString()];}
      if(value instanceof Blob || value instanceof ArrayBuffer){
        const bytes=value instanceof Blob?new Uint8Array(await value.arrayBuffer()):new Uint8Array(value);state.bytes+=bytes.length;
        ensure(state.bytes<=maxBinary,'BINARY_LIMIT');
        const sha=await digest(bytes), body=b64(bytes);
        if(typeof File!=='undefined'&&value instanceof File)return ['file',value.type,value.name,value.lastModified,bytes.length,sha,body];
        return value instanceof Blob?['blob',value.type,bytes.length,sha,body]:['arraybuffer',bytes.length,sha,body];
      }
      if(Array.isArray(value)){
        const out=[];for(let i=0;i<value.length;i++){ensure(Object.hasOwn(value,i),'SPARSE_ARRAY');out.push(await encode(value[i],state));}
        ensure(Object.keys(value).length===value.length,'ARRAY_EXTRA_FIELDS');return ['array',out];
      }
      ensure(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null,'UNSUPPORTED_OBJECT');
      const own=Reflect.ownKeys(value);ensure(own.every(k=>typeof k==='string'&&Object.getOwnPropertyDescriptor(value,k)?.enumerable&&Object.hasOwn(Object.getOwnPropertyDescriptor(value,k),'value')),'UNSUPPORTED_PROPERTY');
      const entries=[];for(const k of own.sort())entries.push([k,await encode(value[k],state)]);return ['object',entries];
    }finally{state.ancestors.delete(value);}
  }
  async function sealed(value){const encoded=await encode(value);return {sha256:await digest(te.encode(JSON.stringify(encoded))),encoded};}
  async function readDatabase(db,signal){
    abortIf(signal);ensure(db&&db.objectStoreNames,'OPEN_DB_REQUIRED');
    ensure(stores.every(n=>Array.from(db.objectStoreNames).includes(n)),'STORE_MISSING');
    return new Promise((resolve,reject)=>{
      let tx,settled=false,listen;
      const finish=(fn,v)=>{if(settled)return;settled=true;signal?.removeEventListener('abort',listen);fn(v);};
      try{
        tx=db.transaction(stores,'readonly');
        ensure(tx.mode==='readonly','READ_ONLY_REQUIRED');
        const out=Object.create(null);
        listen=()=>{try{tx.abort();}catch{}finish(reject,Object.assign(new Error('ACQUISITION_INTERRUPTED'),{code:'ACQUISITION_INTERRUPTED'}));};
        tx.onabort=()=>finish(reject,tx.error||new Error('TX_ABORT'));
        tx.onerror=()=>finish(reject,tx.error||new Error('TX_ERROR'));
        tx.oncomplete=()=>{try{abortIf(signal);ensure(stores.every(n=>Array.isArray(out[n])),'INCOMPLETE_READ');finish(resolve,out);}catch(e){finish(reject,e);}};
        signal?.addEventListener('abort',listen,{once:true});abortIf(signal);
        for(const n of stores){const req=tx.objectStore(n).getAll();req.onsuccess=()=>{out[n]=req.result;};req.onerror=()=>finish(reject,req.error||new Error('REQUEST_ERROR'));}
      }catch(e){try{tx?.abort();}catch{}finish(reject,e);}
    });
  }
  // Validation is deliberately distinct from byte retention. A bad historical record can still be rescued.
  function checkContent(state,attachmentReferences){
    const issues=[],by={};
    for(const n of stores){const unique=new Map();for(const row of state[n]||[]){const id=row?.[keys[n]];if(typeof id!=='string'||!id||unique.has(id))issues.push(n+':ID_INVALID_OR_DUPLICATE');else unique.set(id,row);}by[n]=unique;}
    for(const [id,n] of by.notes){
      if(typeof n.body!=='string'||typeof n.title!=='string')issues.push('NOTE_CONTENT_INVALID');
      if(!Object.hasOwn(n,'revision'))issues.push('NOTE_REVISION_LEGACY_UNDECLARED');
      else if(!Number.isSafeInteger(n.revision)||n.revision<0)issues.push('NOTE_REVISION_INVALID');
      if(by['note-tombstones'].has(id))issues.push('TOMBSTONE_COLLISION');
      if(n.collectionId!=null&&!by.collections.has(n.collectionId))issues.push('COLLECTION_MISSING');
      if(!Array.isArray(n.tags)||n.tags.some(tag=>typeof tag!=='string'||!tag))issues.push('TAG_LIST_INVALID_OR_UNDECLARED');
      else if(n.tags.some(tag=>!by.tags.has(tag)))issues.push('TAG_MISSING');
      if(typeof attachmentReferences!=='function')issues.push('ATTACHMENT_REFERENCE_VALIDATOR_MISSING');
      else for(const aid of attachmentReferences(n.body))if(by.attachments.get(aid)?.memoId!==id)issues.push('ATTACHMENT_REFERENCE_MISSING');
    }
    for(const a of by.attachments.values()){
      if(!by.notes.has(a.memoId))issues.push('ATTACHMENT_OWNER_MISSING');
      const standard=a.blob instanceof Blob&&!Object.hasOwn(a,'buffer')&&!Object.hasOwn(a,'storageFormat');
      const preview=a.storageFormat==='arraybuffer-v1'&&a.buffer instanceof ArrayBuffer&&!Object.hasOwn(a,'blob');
      const size=standard?a.blob.size:preview?a.buffer.byteLength:null;
      if(size==null||(a.size!=null&&a.size!==size)||(preview&&a.size!==size))issues.push('ATTACHMENT_BYTES_INVALID');
    }
    // No globally monotone generation is available for the fixed app schema. Do not pretend content checks establish one.
    return [...new Set(issues)].sort();
  }
  async function makeObservation(observer){
    const o=observer();ensure(o&&typeof o==='object'&&o.coverage==='local-tab-and-mirror','OBSERVATION_REQUIRED');
    const fields=['mirror','editor','liveDrafts','pendingSave','pendingAttachments','saveState'];
    ensure(fields.every(k=>Object.hasOwn(o,k))&&(o.mirror===null||typeof o.mirror==='string')&&Array.isArray(o.liveDrafts)&&Array.isArray(o.pendingSave)&&Array.isArray(o.pendingAttachments)&&typeof o.saveState==='string'&&o.saveState.length>0,'OBSERVATION_INCOMPLETE');
    const ed=o.editor;ensure(ed===null||ed&&typeof ed.id==='string'&&typeof ed.body==='string'&&typeof ed.title==='string'&&typeof ed.composing==='boolean'&&(ed.revision===null||Number.isSafeInteger(ed.revision)&&ed.revision>=0),'EDITOR_OBSERVATION_INCOMPLETE');
    // Synchronously copy values before asynchronous encoding; no provider functions are invoked after copying.
    return sealed(structuredClone(o));
  }
  async function acquire({db,observe,attachmentReferences,signal}){
    ensure(typeof observe==='function','OBSERVATION_REQUIRED');
    abortIf(signal);const start=new Date().toISOString();
    const volatileBefore=await makeObservation(observe);
    const first=await readDatabase(db,signal);
    const firstReadAt=new Date().toISOString();
    const a=await sealed(first);
    const volatileMiddle=await makeObservation(observe);
    const second=await readDatabase(db,signal);
    const secondReadAt=new Date().toISOString();
    const b=await sealed(second);
    const volatileAfter=await makeObservation(observe);
    abortIf(signal);
    const races=a.sha256!==b.sha256||volatileBefore.sha256!==volatileMiddle.sha256||volatileMiddle.sha256!==volatileAfter.sha256;
    const problems=[...new Set([...checkContent(first,attachmentReferences),...checkContent(second,attachmentReferences)])].sort();
    const kind=races?'HOLD_CHANGED':problems.length?'HOLD_INVALID':'STABLE_SAMPLES_ONLY';
    const artifact={format:FORMAT,capturedAt:start,finishedAt:new Date().toISOString(),kind,
      scope:{stores:[...stores],omits:['local-config (device/settings/restore witnesses)','other tabs uncommitted editors','in-flight attachments not accessible to local observer'],transaction:'each persisted sample is one readonly transaction',atomicTogether:false,latest:false,migrationReady:false},
      issues:problems,persistedObservations:[{readCompletedAt:firstReadAt,sha256:a.sha256},{readCompletedAt:secondReadAt,sha256:b.sha256}],observations:{before:volatileBefore,middle:volatileMiddle,after:volatileAfter},
      committedSamples:[a,...(a.sha256!==b.sha256?[b]:[])]};
    const bytes=te.encode(JSON.stringify(artifact));
    ensure(bytes.length<=256*1024*1024,'ARTIFACT_LIMIT');
    return {artifact,bytes,receipt:{format:FORMAT,sha256:await digest(bytes),size:bytes.length,status:kind,latest:false,migrationReady:false}};
  }
  async function verify(bytes,receipt){
    ensure(bytes instanceof Uint8Array&&receipt?.format===FORMAT&&typeof receipt.sha256==='string'&&Number.isSafeInteger(receipt.size),'RECEIPT_REQUIRED');
    ensure(bytes.length===receipt.size&&await digest(bytes)===receipt.sha256,'ARTIFACT_MISMATCH');
    const a=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    ensure(a.format===FORMAT&&a.scope?.latest===false&&a.scope?.migrationReady===false&&a.kind===receipt.status,'FORMAT_MISMATCH');
    ensure(Array.isArray(a.committedSamples)&&a.committedSamples.length>=1&&a.committedSamples.length<=2,'SAMPLE_COUNT');
    ensure(Array.isArray(a.persistedObservations)&&a.persistedObservations.length===2&&a.persistedObservations[0]?.sha256===a.committedSamples[0]?.sha256&&a.persistedObservations[1]?.sha256===a.committedSamples.at(-1)?.sha256,'SAMPLE_OBSERVATION_MISMATCH');
    for(const item of [...a.committedSamples,a.observations?.before,a.observations?.middle,a.observations?.after]){
      ensure(item&&item.sha256===await digest(te.encode(JSON.stringify(item.encoded))),'SAMPLE_MISMATCH');
    }
    return {matchesReceipt:true,kind:a.kind,latest:false,migrationReady:false,restoreVerified:false};
  }
  const api=Object.freeze({FORMAT,stores,readDatabase,acquire,verify,checkContent,encode});
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.MemoNexusSrlReadonlySnapshot=api;
})(globalThis);
