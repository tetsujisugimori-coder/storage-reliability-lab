'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const {pathToFileURL}=require('node:url');
const {chromium,webkit}=require(process.env.PW||'playwright-core');
const src=process.argv[2];
const source=fs.readFileSync(src);
const server=http.createServer((req,res)=>{if(req.url!='/'){res.writeHead(404);return res.end()}res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(source)});
async function main(){
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});
 const url='http://127.0.0.1:'+server.address().port;
 try{
 for(const [name,btype,env] of [['chromium',chromium,'CHROMIUM'],['wpe',webkit,'WPE']]){
 const b=await btype.launch({headless:true,executablePath:process.env[env],...(name==='chromium'?{args:['--no-sandbox']}:{})});
 try{for(const width of [390,1280]){
 const page=await b.newPage({viewport:{width,height:900}});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 let n=0, ck=(val,label)=>{assert.ok(val,label);n++};
 await page.goto(pathToFileURL(src).href);ck(await page.locator('#commit').isDisabled(),'standalone actual API blocked');
 await page.goto(url);ck(!(await page.locator('#commit').isDisabled()),'loopback actual API enabled');
 ck(await page.locator('#case option').count()===11,'case stock');
 ck(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no page overflow');
 for(const k of await page.locator('#case option').evaluateAll(el=>el.map(e=>e.value))){await page.locator('#case').selectOption(k);await page.locator('#run').click();ck(await page.locator('#monitor li').count()===6,'six assurance rows');ck(await page.locator('.route .active').count()===1,'one modeled focus');}
 await page.locator('#b').click();ck(await page.locator('#monitor').getAttribute('data-view')==='B','mode B');
 await page.locator('#a').click();ck(await page.locator('#monitor').getAttribute('data-view')==='A','mode A');
 await page.locator('#commit').click();await page.getByText('確定・DB再オープン：PASS',{exact:false}).waitFor();ck((await page.locator('#api').innerText()).includes('中止・直前値維持：NOT_TESTED'),'commit/reopen');
 await page.locator('#abort').click();await page.getByText('中止・直前値維持：PASS',{exact:false}).waitFor();ck((await page.locator('#api').innerText()).includes('プロセス終了・物理永続性・最新性：NOT_TESTED'),'abort after actual write request');
 ck(errors.length===0,'no page errors');
 console.log(name,b.version(),width,n+'/'+n);await page.close();
 }}finally{await b.close()}
 }
 }finally{server.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1});
