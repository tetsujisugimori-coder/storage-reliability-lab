import assert from 'node:assert/strict';
import { RescueVerification } from './async.mjs';
const row=(id='a',text='合成本文',generation=1,name='shared.txt')=>({id,text,generation,name});
const defer=()=>{let resolve,reject;const promise=new Promise((y,n)=>{resolve=y;reject=n});return {promise,resolve,reject}};
let passed=0;
async function check(title, run) {await run(new RescueVerification()); console.log('PASS '+title); passed++}
await check('A pending then select B',async q=>{
 const a=defer(),b=defer(),p=q.select('a',()=>a.promise),r=q.select('b',()=>b.promise);
 assert.equal(q.display.id,'b');assert.equal(q.display.state,'checking');
 a.resolve(row('a'));assert.equal((await p).status,'stale'); assert.equal(q.display.state,'checking');
 b.resolve(row('b'));assert.equal((await r).display.id,'b');
});
await check('reverse completion B, A',async q=>{
 const a=defer(),p=q.select('a',()=>a.promise);
 await q.select('b',()=>row('b'));const display=q.display;
 a.resolve(row());assert.equal((await p).status,'stale');assert.deepEqual(q.display,display);
});
await check('rapid repeated selection same object',async q=>{
 const all=Array.from({length:12},()=>defer()), p=all.map(d=>q.select('a',()=>d.promise));
 all[11].resolve(row('a','latest'));assert.equal((await p[11]).status,'verified');const d=q.display;
 all.slice(0,11).forEach((v,i)=>v.resolve(row('a','earlier'+i)));
 assert((await Promise.all(p.slice(0,11))).every(k=>k.status==='stale'));assert.deepEqual(q.display,d);
});
await check('cancel while reading',async q=>{
 const a=defer(),p=q.select('a',()=>a.promise);q.cancel();a.resolve(row());
 assert.equal((await p).status,'stale');assert.equal(q.display.state,'cancelled');
 assert.equal((await q.commit(q.display)).status,'not-eligible');
});
await check('content changes after verification: preserve both',async q=>{
 const box=row();await q.select('a',()=>box);const d=q.display;box.text='changed';
 assert.equal((await q.commit(d)).status,'changed');assert.equal(q.display.state,'changed');
 assert.deepEqual(q.rescueCandidates.map(x=>[x.verified.text,x.observed.text]),[['合成本文','changed']]);
 assert.equal(q.commitments.length,0);
});
await check('new selection during final reread, same bytes',async q=>{
 const a=defer();let calls=0;await q.select('a',()=>++calls===1?row():a.promise);const p=q.commit(q.display);
 await q.select('b',()=>row('b'));a.resolve(row());
 assert.equal((await p).status,'stale');assert.equal(q.display.id,'b');assert.equal(q.commitments.length,0);
});
await check('late failure cannot clear newer verified state',async q=>{
 const a=defer(),p=q.select('a',()=>a.promise);await q.select('b',()=>row('b'));
 a.reject(new Error('synthetic IO'));assert.equal((await p).status,'stale');assert.equal(q.display.state,'verified');
});
await check('verification failure, retry with a fresh request',async q=>{
 assert.equal((await q.select('a',()=>Promise.reject(new Error('synthetic IO')))).status,'failed');
 const failed=q.display;assert.equal((await q.select('a',()=>row())).status,'verified');
 assert.notEqual(q.display.request,failed.request);assert.equal((await q.commit(failed)).status,'not-eligible');
});
await check('same file name, distinct contents and objects',async q=>{
 await q.select('a',()=>row());const a=q.display;
 await q.select('b',()=>row('b','別本文'));const b=q.display;
 assert.equal(a.name,b.name);assert.notEqual(a.sha256,b.sha256);
 assert.equal((await q.commit(a)).status,'not-eligible');assert.equal((await q.commit(b)).status,'committed');
 assert.equal(q.commitments[0].text,'別本文');assert.equal(q.commitments[0].id,'b');
});
await check('display identity inconsistent with internal state',async q=>{
 await q.select('a',()=>row());const d=q.display;
 for(const patch of [{id:'b'},{generation:2},{sha256:'0'.repeat(64)},{request:'stale'},{name:'wrong.txt'},{state:'checking'}])
  assert.equal((await q.commit({...d,...patch})).status,'not-eligible');
 assert.equal(q.commitments.length,0);assert.equal((await q.commit(d)).status,'committed');
});
await check('new selection during changed reread: rescue but no overwrite',async q=>{
 const a=defer();let calls=0;await q.select('a',()=>++calls===1?row():a.promise);
 const p=q.commit(q.display);await q.select('b',()=>row('b'));
 a.resolve(row('a','late changed',2));assert.equal((await p).status,'changed');assert.equal(q.display.id,'b');
 assert.equal(q.rescueCandidates[0].observed.text,'late changed');assert.equal(q.commitments.length,0);
});
await check('duplicate confirm while awaiting reread',async q=>{
 const a=defer();let n=0;await q.select('a',()=>++n>1?a.promise:row());
 const d=q.display,p=q.commit(d);assert.equal((await q.commit(d)).status,'not-eligible');
 a.resolve(row());assert.equal((await p).status,'committed');assert.equal(q.commitments.length,1);
});
await check('final read unavailable: no silent apply',async q=>{
 let n=0;await q.select('a',()=>++n===1?row():Promise.reject(new Error('synthetic IO')));
 assert.equal((await q.commit(q.display)).status,'recheck-failed');assert.equal(q.commitments.length,0);
});
console.log(passed+'/13 PASS');
