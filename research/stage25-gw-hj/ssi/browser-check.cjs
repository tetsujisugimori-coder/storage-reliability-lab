const {chromium}=require("playwright");
const {pathToFileURL}=require("node:url");
const {join}=require("node:path");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||"/usr/bin/chromium",args:["--no-sandbox"]});
 try {
  for(const width of [390,1200]){
   const page=await browser.newPage({viewport:{width,height:820}});
   const errors=[];page.on("pageerror",e=>errors.push(e.message));
   await page.goto(pathToFileURL(join(__dirname,"Storage-Lab-25.html")).href);
   await page.waitForFunction(()=>document.querySelectorAll("#media article").length===4);
   const click=async name=>{await page.getByRole("button",{name,exact:true}).click();await page.waitForFunction(()=>![...document.querySelectorAll("button")].some(b=>b.disabled));};
   const text=async (id,expected)=>{await page.waitForFunction(([id,e])=>document.getElementById(id).textContent.includes(e),[id,expected]);};
   await click("保存を開始");await click("次の合成編集");await click("古い処理を完了");
   await text("dbGen","G0");await text("editorGen","G1");
   const first=page.locator("#states > div").first();assert.match(await first.textContent(),/G1/);
   assert.equal(await first.locator(".pill.yes").filter({hasText:"DB保存済み"}).count(),0);
   await click("保存を開始");await click("新しい処理を完了");await click("DB独立読戻し相当");await click("ミラー書込みと照合");
   await text("mirrorGen","G1");
   const ssd=page.locator("#media article").filter({has:page.getByRole("heading",{name:"外付けSSD（合成）",exact:true})});
   await ssd.getByRole("button",{name:"保全",exact:true}).click();await page.waitForFunction(()=>document.querySelector("#result").textContent==="VERIFIED_SIMULATED");
   await click("現在の媒体の旧世代コピーを記憶");
   await click("次の合成編集");await click("保存を開始");await click("新しい処理を完了");await click("DB独立読戻し相当");await click("ミラー書込みと照合");
   await ssd.getByRole("button",{name:"保全",exact:true}).click();await page.waitForFunction(()=>document.querySelector("#result").textContent==="VERIFIED_SIMULATED");
   await click("媒体と局所下限を旧世代へ戻す");
   await page.waitForFunction(()=>[...document.querySelectorAll("#media article")].some(x=>x.textContent.includes("巻き戻り検出")));
   assert.match(await ssd.textContent(),/巻き戻り検出/);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
   assert.deepEqual(errors,[]);
   console.log("PASS Chromium "+width+"px: file://, edit/save, DB/mirror readback, backup & rollback, no horizontal overflow, no page errors");
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
