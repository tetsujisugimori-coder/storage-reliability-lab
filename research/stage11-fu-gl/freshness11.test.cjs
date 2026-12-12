"use strict";
const {decide}=require('./freshness11.cjs');
const assert=require('node:assert/strict');
const old={stream:'fixture',generation:1,hash:'a'.repeat(64),parent:'c'.repeat(64),committed:true};
const now={...old,generation:2,hash:'b'.repeat(64),parent:old.hash};
const obs=(source,record)=>({source,state:'OBSERVED',record});
const A=obs('a',now),B=obs('b',now);const locals={body:now,ledger:now,anchors:[A,B],domainRegistry:{a:'d1',b:'d2',c:'d1'}};
const cases=[
 ['observed agree',{},'MATCHED_OBSERVED_RECORDS'],
 ['only body rollback',{body:old},'HOLD'],
 ['only ledger rollback',{ledger:old},'HOLD'],
 ['body and ledger rollback',{body:old,ledger:old},'HOLD'],
 ['only comparison rollback',{anchors:[obs('a',old),B]},'HOLD'],
 ['all domains rollback',{body:old,ledger:old,anchors:[obs('a',old),obs('b',old)]},'MATCHED_OBSERVED_RECORDS'],
 ['lost anchors',{anchors:[]},'UNKNOWN'],
 ['unavailable anchor',{anchors:[A,{source:'b',state:'UNAVAILABLE'}]},'UNKNOWN'],
 ['anchors mismatch',{anchors:[A,obs('b',{...now,hash:'d'.repeat(64)})]},'HOLD'],
 ['same generation different local hash',{body:{...now,hash:'d'.repeat(64)}},'HOLD'],
 ['legitimate old hash replay',{body:old,ledger:old},'HOLD'],
 ['clock backwards',{body:{...now,timestamp:-1},ledger:{...now,timestamp:1}},'MATCHED_OBSERVED_RECORDS'],
 ['sync fork',{body:{...now,parent:'f'.repeat(64)}},'HOLD'],
 ['two sources in same domain',{anchors:[A,obs('c',now)]},'UNKNOWN'],
 ['duplicate source',{anchors:[A,A,B]},'UNKNOWN'],
 ['foreign stream',{anchors:[A,obs('b',{...now,stream:'other'})]},'UNKNOWN'],
 ['uncommitted',{ledger:{...now,committed:false}},'HOLD']
];
for(const [name,change,want] of cases){
 const got=decide({...locals,...change});
 assert.equal(got.status,want,name);assert.equal(got.mayWrite,false,name);console.log('PASS',name,got.status);
}
assert.equal(decide(null).status,'UNKNOWN');console.log('PASS null request UNKNOWN');
console.log((cases.length+1)+'/'+(cases.length+1));
