const {chromium}=require('playwright'),http=require('node:http'),assert=require('node:assert/strict');
const markup='<!doctype html><meta charset=utf-8><title>Synthetic storage origin</title><main>合成保存領域</main>';
async function server(){let s=http.createServer((_,r)=>{r.setHeader('Content-Type','text/html;charset=utf-8');r.end(markup)});
await new Promise(r=>s.listen(0,'127.0.0.1',r));return [s,'http://127.0.0.1:'+s.address().port]}
async function op(p,k,v){return p.evaluate(async ({k,v})=>{
 const db=await new Promise((r,j)=>{const c=indexedDB.open('synthetic-only',1);c.onupgradeneeded=()=>c.result.createObjectStore('d');c.onsuccess=()=>r(c.result);c.onerror=()=>j(c.error)});
 try {
   if(v!==undefined){localStorage.setItem('synthetic-only',v.body);await new Promise((r,j)=>{const t=db.transaction('d','readwrite');t.objectStore('d').put(v,k);t.oncomplete=r;t.onerror=()=>j(t.error)})}
   const row=await new Promise((r,j)=>{const t=db.transaction('d');const q=t.objectStore('d').get(k);q.onsuccess=()=>r(q.result??null);q.onerror=()=>j(q.error)})
   return [localStorage.getItem('synthetic-only'),row];
 } finally {db.close()}
},{k,v})}
const s=t=>({body:t,attachment:'fixture-'+t,tombstones:['obsolete']});
(async()=>{const [one,a]=await server(),[two,b]=await server();let browser;const checks=[];
const eq=(name,got,want)=>{assert.deepEqual(got,want);checks.push(name)};
try{browser=await chromium.launch({executablePath:process.env.CSR_CHROMIUM||undefined,headless:true});
const c=await browser.newContext(),old=await c.newPage(),fresh=await c.newPage(),old2=await c.newPage();
await old.goto(a);await fresh.goto(b);await old2.goto(a);
eq('new initial empty',await op(fresh,'same'),[null,null]);
eq('old seed',await op(old,'same',s('old')),['old',s('old')]);eq('same-origin control observes old',await op(old2,'same'),['old',s('old')]);
eq('new seed',await op(fresh,'same',s('new')),['new',s('new')]);eq('old cannot see new in old origin',await op(old,'same'),['old',s('old')]);
await c.setOffline(true);eq('old offline save actually persisted',await op(old,'same',s('offline-old')),['offline-old',s('offline-old')]);eq('new is unchanged while offline',await op(fresh,'same'),['new',s('new')]);
await c.setOffline(false);eq('late write only in old origin',await op(old,'same',s('late-old')),['late-old',s('late-old')]);await fresh.reload();eq('new readback after reload',await op(fresh,'same'),['new',s('new')]);eq('same-origin late control sees new old bytes',await op(old2,'same'),['late-old',s('late-old')]);
console.log(JSON.stringify({browser:browser.version(),checks,scope:'actual storage, synthetic origins, no application or physical device'},null,2));
} finally{if(browser)await browser.close();one.close();two.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
