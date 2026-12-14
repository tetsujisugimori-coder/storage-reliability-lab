const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');const {spawnSync}=require('node:child_process');
const {acquire,verify,stores}=require('./readonly-snapshot.js');
const {extractAttachmentReferenceIds}=require('./reference/attachment-utils.js');
test('actual synthetic capture bytes through Python ZIP packaging and independent ZIP readback, then JS receipt verification',async()=>{
 const state={notes:[{id:'n',title:'合成',body:'![合成](attachment://a)',revision:3,tags:[]}],collections:[],tags:[],attachments:[{id:'a',memoId:'n',blob:new Blob(['AB']),size:2}], 'note-tombstones':[], 'note-conflicts':[]};
 const db={objectStoreNames:stores,transaction(names,mode){assert.equal(mode,'readonly');const requests=[];let tx={mode,objectStore(n){return {getAll(){const r={result:structuredClone(state[n])};requests.push(r);return r;}}}};queueMicrotask(()=>{for(const r of requests)r.onsuccess();tx.oncomplete();});return tx;}};
 const out=await acquire({db,attachmentReferences:extractAttachmentReferenceIds,observe:()=>({coverage:'local-tab-and-mirror',mirror:null,editor:null,liveDrafts:[],pendingSave:[],pendingAttachments:[],saveState:'idle'})});
 assert.equal(out.artifact.kind,'STABLE_SAMPLES_ONLY');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'srl25-snapshot-'));const f=n=>path.join(dir,n);
 const python=process.env.PYTHON||'python';
 function exec(args){const v=spawnSync(python,args,{encoding:null,maxBuffer:10*1024*1024});assert.equal(v.status,0,v.stderr?.toString());return v.stdout;}
 try{
  fs.writeFileSync(f('snapshot.json'),out.bytes,{flag:'wx'});fs.writeFileSync(f('receipt.json'),JSON.stringify(out.receipt),{flag:'wx'});
  exec(['snapshot_zip.py','pack',f('snapshot.json'),f('receipt.json'),f('result.zip'),f('outer.json')]);
  const result=JSON.parse(exec(['snapshot_zip.py','verify',f('result.zip'),f('outer.json')]).toString());assert.equal(result.verified,true);assert.equal(result.latest,false);
  const bytes=exec(['-c','import sys,zipfile; sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read("snapshot.json"))',f('result.zip')]);
  assert.equal((await verify(new Uint8Array(bytes),out.receipt)).matchesReceipt,true);assert.deepEqual(new Uint8Array(bytes),out.bytes);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
