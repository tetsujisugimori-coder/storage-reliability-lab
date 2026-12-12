"use strict";
const fs=require("node:fs"), http=require("node:http"), assert=require("node:assert/strict");
const pw=require(process.env.PW||"playwright-core");
(async()=>{const page=fs.readFileSync(process.argv[2]||"Memo-Recovery-11.html");
  const server=http.createServer((req,res)=>{if(req.url!=="/"){res.writeHead(404).end();return}res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"}).end(page)});
  await new Promise((ok,no)=>server.once("error",no).listen(0,"127.0.0.1",ok));
  const origin="http://127.0.0.1:"+server.address().port;
  try{for(const [name,engine,binary] of [["Chromium",pw.chromium,process.env.CHROMIUM],["WPE",pw.webkit,process.env.WPE]]){
    let browser=await engine.launch({executablePath:binary,headless:true,...(name==="Chromium"?{args:["--no-sandbox"]}:{})});
    try{for(let width of [375,390,1280]){
      const p=await browser.newPage({viewport:{width,height:820},acceptDownloads:true});
      const exceptions=[],external=[];p.on("pageerror",e=>exceptions.push(e.message));p.on("request",r=>{if(!r.url().startsWith(origin+"/"))external.push(r.url())});
      await p.goto(origin);
      let checks=0;const check=(ok,name)=>{assert.ok(ok,name);checks++};
      check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"fit");
      await p.locator("#save").click();await p.getByText("出力停止: SELECTION").waitFor();check(true,"requires selection");
      await p.locator("#sample").click();await p.getByText("読取 3 件／停止 0 件", {exact:false}).waitFor();check(true,"synthetic listing");
      check(await p.locator("#rows article").count()===3,"three cards");
      await p.locator('#rows input').nth(0).check();await p.locator('#rows input').nth(1).check();await p.locator("#diff").click();
      check((await p.locator("#difference").textContent()).includes("差分の最初の行 2"),"first diff");
      const dp=p.waitForEvent("download");await p.locator("#save").click();const d=await dp;
      const path=await d.path();const bytes=fs.readFileSync(path);
      check(JSON.parse(bytes).entries.length===2,"batch");
      await p.locator("#reopen").setInputFiles({name:d.suggestedFilename(),mimeType:"application/json",buffer:bytes});
      await p.getByText("PASS: 全候補", {exact:false}).waitFor();check(true,"batch reread");
      const altered=JSON.parse(bytes);altered.entries[0].rawHex="00";
      await p.locator("#reopen").setInputFiles({name:"altered.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(altered))});await p.getByText("照合停止: 未照合：", {exact:false}).waitFor();check(true,"mismatch");
      await p.locator("#sample").click();await p.getByText("読取 3 件／停止 0 件",{exact:false}).waitFor();
      await p.locator("#reopen").setInputFiles({name:"again.json",mimeType:"application/json",buffer:bytes});await p.getByText("PASS: 全候補",{exact:false}).waitFor();check(true,"reread survives candidate change");
      const savedLog=p.waitForEvent("download");await p.locator("#save-log").click();const log=JSON.parse(fs.readFileSync(await (await savedLog).path())); 
      check(log.events.some(x=>x.action==="再読取一致")&&log.events.every(x=>!Object.hasOwn(x,"name")&&!Object.hasOwn(x,"body")),"journal download");
      check(!JSON.stringify(log).includes("朝の記録")&&!JSON.stringify(log).includes("合成A"),"journal omits content/path");
      check(external.length===0,"no external");check(exceptions.length===0,"no page errors");console.log(name,browser.version(),width,checks+"/"+checks);
      await p.close();
    }}finally{await browser.close()}
  }}finally{await new Promise(ok=>server.close(ok))}
})().catch(e=>{console.error(e);process.exitCode=1});
