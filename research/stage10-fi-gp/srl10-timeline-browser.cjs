const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const pw=require(process.env.PW||'playwright-core');
(async()=>{
const pageUrl=pathToFileURL(path.resolve(process.argv[2]||'Storage-Lab-10.html')).href;
for(const [kind,key] of [['chromium','CHROMIUM'],['webkit','WPE']]){
 if(!process.env[key]){console.log(kind,'NOT_TESTED (executable not specified)');continue;}
 const browser=await pw[kind].launch({headless:true,executablePath:process.env[key],...(kind==='chromium'?{args:['--no-sandbox']}:{})});
 try{
 for(const width of [375,390,1280]){
  const p=await browser.newPage({viewport:{width,height:850},hasTouch:width<500}),errs=[];
  p.on('pageerror',e=>errs.push(e.message));
  await p.goto(pageUrl);
  let count=0;
  const ck=(x,k)=>{assert.ok(x,k);count++};
  ck(await p.locator('header').innerText().then(x=>x.includes('合成モデル')),'provenance');
  ck(await p.locator('#now').innerText().then(x=>x.includes('0 / 6')),'initial');
  ck(await p.locator('#actual div').count()===6,'six');
  await p.locator('#route').selectOption('sql');
  ck(await p.locator('#diagram').innerText().then(x=>x.includes('SQLite / WAL')),'route');
  await p.locator('#fault').selectOption('witness');
  for(let i=0;i<6;i++) await p.locator('#step').click();
  ck(await p.locator('#timeline article[data-state=FAULT]').count()===1,'fault');
  ck(await p.locator('#log').innerText().then(x=>x.includes('t4  媒体確認')&&x.includes('t4  独立台帳')),'parallel');
  ck(await p.locator('#actual').innerText().then(x=>x.includes('モデル内障害')),'fault reflected');
  ck(!(await p.locator('#control').innerText()).includes('モデル内障害'),'baseline unaffected');
  await p.locator('#recover').click();
  ck(await p.locator('#log').innerText().then(x=>x.includes('初回のイベント')&&x.includes('モデル内障害')&&x.includes('再照合')),'evidence retained');
  ck(await p.locator('#timeline article[data-state=FAULT]').count()===0,'recovery');
  if(width<500)await p.locator('#reset').tap();else await p.locator('#reset').click();
  ck(await p.locator('#now').innerText().then(x=>x.includes('0 / 6')),'tap reset');
  await p.locator('#play').click();
  ck(await p.locator('#play').getAttribute('aria-pressed')==='true','play active');
  await p.locator('#play').click();
  ck(await p.locator('#play').getAttribute('aria-pressed')==='false','pause');
  ck(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'aligned width');
  await p.evaluate(()=>document.documentElement.style.fontSize='125%');
  ck(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'enlarged width');
  ck(!errs.length,'page errors');console.log(kind,browser.version(),width,count+'/'+count);
  await p.close();
 }
 }finally{await browser.close()}
}
})().catch(e=>{console.error(e);process.exitCode=1});
