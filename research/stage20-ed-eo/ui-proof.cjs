const {chromium}=require('playwright'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url'),{resolve}=require('node:path');
(async()=>{const b=await chromium.launch({executablePath:process.env.CSR_CHROMIUM||undefined});const output=[];
try{
for(const width of [390,1280]){
const p=await b.newPage({viewport:{width,height:850}}),errors=[],network=[];
p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
await p.goto(pathToFileURL(resolve('Storage-Lab-20.html')).href);
for(let i=0;i<10;i++){
if(width<700) await p.locator('#show').selectOption(String(i));else await p.locator('#nav [data-exhibit="'+i+'"]').click();
assert.match(await p.locator('#title').textContent(),new RegExp('^'+String(i+1).padStart(2,'0')));
for(const mode of ['normal','fault']){
 await p.locator('#'+mode).click();
 for(let j=1;j<=3;j++){
  assert.match(await p.locator('#counter').textContent(),new RegExp(' '+j+' / 3$'));
  assert(await p.locator('#action').textContent());
  assert.equal(await p.locator('#diagram .card').count(),3);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  output.push([width,i+1,mode,j]);
  if(j<3)await p.locator('#next').click()
 }
 await p.locator('#prev').click();assert.match(await p.locator('#counter').textContent(),/2 \/ 3$/);
 await p.locator('#reset').click();assert.match(await p.locator('#counter').textContent(),/1 \/ 3$/);
}
}
assert.equal(errors.length,0);assert.equal(network.length,0);await p.close();
}
console.log(JSON.stringify({browser:b.version(),checked:output.length,mechanics:output,automaticExternalHTTP:0},null,2));
}finally{await b.close()}
})().catch(x=>{console.error(x);process.exitCode=1});
