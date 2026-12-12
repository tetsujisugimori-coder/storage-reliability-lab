import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createContext, runInContext} from 'node:vm';

class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.dataset = {};
    this.textContent = '';
    this.value = '';
  }
  append(node) { this.children.push(node); }
  prepend(node) { this.children.unshift(node); }
  replaceChildren() { this.children = []; }
  setAttribute(key,value) { this.attributes[key] = value; }
  addEventListener(key,fn) { this.listeners[key] = fn; }
  emit(key) { this.listeners[key](); }
}
const html = readFileSync(process.argv[2], 'utf8');
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match=>match[1]);
assert.equal(new Set(ids).size,ids.length,'unique IDs');
const elements = new Map(ids.map(id=>[id,new Element(id)]));
const byId = id => elements.get(id);
const document = { getElementById: byId, createElement: name=>new Element(name) };
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
assert.doesNotMatch(script,/\b(fetch|XMLHttpRequest|indexedDB|localStorage|sessionStorage|caches)\b/,'no browser storage/network APIs');
assert.match(html,/default-src 'none'/);
runInContext(script, createContext({document}));
assert.equal(byId('scenes').children.length,6);
assert.equal(byId('routes').children.length,7);
const results = [];
const cases = {};
for(const {children:[radio]} of byId('scenes').children) {
  radio.emit('change');
  cases[radio.value] = {};
  for(const {value} of byId('option').children) {
    byId('option').value = value;
    byId('option').emit('change');
    const initial = byId('state').textContent;
    assert.ok(initial);
    assert.equal(byId('timeline').children.length,1);
    const observations = [];
    for(let i=0;i<8;i++) {
      assert.equal(byId('layers').children.length,6);
      assert.equal(byId('timeline').children.filter(e=>e.attributes['aria-current']==='step').length,1);
      assert.ok(byId('routes').children.some(e=>e.dataset.active==='true'));
      observations.push({
        state:byId('state').textContent,
        detail:byId('result').textContent,
        layers:Object.fromEntries(byId('layers').children.map(({children:[layer,reason]})=>[layer.textContent,[layer.children[0].textContent,reason.textContent]]))
      });
      if(byId('next').attributes['aria-disabled']==='true') break;
      byId('next').emit('click');
    }
    assert.equal(byId('next').attributes['aria-disabled'],'true');
    assert.ok(observations.length>=2);
    const last = byId('state').textContent;
    byId('next').emit('click');
    assert.equal(byId('state').textContent,last,'last-step click preserves the result');
    byId('reset').emit('click');
    assert.equal(byId('state').textContent,initial,'reset returns to start');
    assert.equal(byId('timeline').children.length,1);
    results.push({scenario:radio.value,condition:value,states:observations.map(entry=>entry.state)});
    cases[radio.value][value] = observations;
  }
}
assert.equal(results.length,27);
assert.equal(cases.isolation.a.at(-1).layers['最新性'][0],'成立せず');
assert.equal(cases.isolation.shared.at(-1).layers['最新性'][0],'成立せず');
assert.match(cases.isolation.b.at(-1).state,/世代12/);
assert.match(cases.late.retry.at(-1).detail,/救済件数は1件/);
assert.match(cases.late.missing.at(-1).state,/UNKNOWN/);
assert.equal(cases.quota.closed.at(-1).layers['復旧可能性'][0],'成立せず');
assert.equal(cases.quota.open.at(-1).layers['原子性'][0],'教材内で確認');
assert.equal(cases.quota.open.at(-1).layers['復旧可能性'][0],'条件待ち');
assert.match(cases.acl.inherit.at(-1).detail,/実行主体は読取り/);
assert.match(cases.acl.owner.at(-1).detail,/実行主体と照合担当は権限なし/);
assert.match(cases.transfer.whole[1].detail,/送信呼出し 1 回/);
assert.match(cases.transfer['4'][1].detail,/送信呼出し 44 回/);
assert.match(cases.transfer['32'][1].detail,/送信呼出し 6 回/);
assert.match(cases.transfer.short[1].detail,/64 KiB受信/);
assert.equal(cases.transfer.short.at(-1).layers['完全性'][0],'成立せず');
assert.equal(cases.ui.unknown.at(-1).layers['最新性'][0],'条件待ち');
assert.equal(cases.ui.unknown.at(-1).layers['復旧可能性'][0],'教材内で確認');
assert.match(cases.ui.reply[2].state,/応答喪失/);
console.log(JSON.stringify({
  tested_at:new Date().toISOString(), node:process.version, executor:'Work Cloud Linux',
  method:'Node VM with DOM test doubles; no browser layout, keyboard or assistive-technology execution',
  tested_file:'Storage-Lab-19.html', sha256:createHash('sha256').update(html).digest('hex'),
  verdict:'PASS', combinations:results.length, state_checks:results.reduce((n,r)=>n+r.states.length,0), results
},null,2));
