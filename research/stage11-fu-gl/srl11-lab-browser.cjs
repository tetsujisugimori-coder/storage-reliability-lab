const pw=require(process.env.PW||'playwright-core');
const {chromium,webkit}=pw,assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {pathToFileURL}=require('node:url'),http=require('node:http');
const file=path.resolve(process.argv[2]||'Storage-Lab-11.html');
(async()=>{
const source=fs.readFileSync(file);
const srv=http.createServer((req,res)=>{if(req.url!=='/'){res.writeHead(404);return res.end();}res.setHeader('Content-Type','text/html; charset=UTF-8');res.end(source);});
await new Promise((resolve,reject)=>{srv.on('error',reject);srv.listen(0,'127.0.0.1',resolve);});
try{for(const [engine,k] of [[chromium,'CHROMIUM'],[webkit,'WPE']]){
const browser=await engine.launch({headless:true,executablePath:process.env[k],...(k==='CHROMIUM'?{args:['--no-sandbox']}:{})});
try{for(const width of [375,390,1280]){
const page=await browser.newPage({viewport:{width,height:860}});const errors=[];page.on('pageerror',e=>errors.push(String(e)));let n=0;
const ck=(label,value)=>{assert.ok(value,label);n++;};
const text=id=>page.locator('#'+id).textContent();
const wait=async(id,substr)=>page.waitForFunction(([i,s])=>document.getElementById(i).textContent.includes(s),[id,substr]);
await page.goto(pathToFileURL(file).href);
ck('file disables real writes',await page.locator('#make').isDisabled());
ck('file museum labels',/模型のみ/.test(await text('scope')));
await page.selectOption('#reader','old');await page.click('#write');await page.click('#wc');
ck('old reader remains old',(await text('wal')).includes('読取り側が見るページ: P0'));
ck('WAL holds committed page',(await text('wal')).includes('WAL確定フレーム: P1'));
await page.click('#ckpt');ck('old reader checkpoint hold',(await text('wal')).includes('完全反映は保留'));
await page.selectOption('#reader','fresh');await page.click('#ckpt');ck('model checkpoint',(await text('wal')).includes('DB本体のページ: P1'));
await page.click('#write');await page.click('#crash');ck('uncommitted value discarded',(await text('wal')).includes('未確定ページ: なし'));
await page.selectOption('#scenario','lost');for(let j=0;j<4;j++)await page.click('#step');
ck('lost witness explicitly holds',(await text('status')).includes('UNKNOWN'));
ck('physical not asserted',(await text('layers')).includes('物理未計測'));
await page.selectOption('#scenario','early');for(let j=0;j<3;j++)await page.click('#step');
ck('early not an assertion of commit',(await text('events')).includes('確定前に停止'));
await page.goto('http://127.0.0.1:'+srv.address().port+'/');
await page.click('#make');await wait('idbResult','版1を作成');
ck('IDB dedicated version1',(await text('dbName')).includes('srl11-synthetic-'));
await page.click('#commit');await wait('idbResult','確定イベント');ck('real commit',/合成内容 1/.test(await text('idbResult')));
await page.click('#read');await wait('idbResult','（1件）');ck('real read both',/主キー：合成内容 1 ／ 索引：合成内容 1/.test(await text('idbResult')));
await page.click('#abort');await wait('idbResult','意図的なabort');ck('real intentional abort',/put成功後/.test(await text('idbResult')));
await page.click('#read');await wait('idbResult','（1件）');ck('aborted record unchanged',!/合成内容 2/.test(await text('idbResult')));
await page.click('#upgrade');await wait('idbResult','版2。');ck('version changed',(await text('dbName')).includes('版2'));
await page.click('#read');await wait('idbResult','（1件）');ck('version keeps data',/合成内容 1/.test(await text('idbResult')));
ck('no overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
ck('no page error',errors.length===0);
console.log(k,browser.version(),width,n+'/'+n);
await page.close();
}}finally{await browser.close();}
}}finally{await new Promise(r=>srv.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
