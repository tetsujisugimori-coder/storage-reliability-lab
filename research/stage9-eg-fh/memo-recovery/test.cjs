
const vm=require("node:vm"), {webcrypto}=require("node:crypto"), a=require("node:assert/strict");const files=process.argv.slice(2);if(files.length!==4)throw Error("Usage: node test.cjs pinned-status-time-utils.js pinned-local-save-state.js pinned-local-markdown.js adapter.js");const [u,d,o,n]=files.map(p=>require("node:fs").readFileSync(p,"utf8"));const ctx=vm.createContext({TextDecoder,TextEncoder,Uint8Array,crypto:webcrypto});
for(const s of [u,d,o,n])vm.runInContext(s,ctx);const src=ctx.MemoNexusLocalMarkdown,c=ctx.MemoSrl9, enc=new TextEncoder;
(async()=>{let count=0;const eq=(x,y)=>{a.equal(x,y);count++}, rej=async(p,r)=>{await a.rejects(p,r);count++},throws=(f,r)=>{a.throws(f,r);count++};const m=(id,b,as=[])=>enc.encode(src.serializeLocalNote({id,title:"テスト",body:b},b,as));const v=m("synthetic-4","再現\r\n末尾\n");const x=await c.candidate(v);eq(x.body,"再現\r\n末尾\n");eq(x.latest,"UNKNOWN");
const out=await c.prepare(v,x.rawDigest);eq(out.body,x.body);eq(out.sourceArtifactSha256,x.rawDigest);eq(out.decision,"EXPLICIT_CANDIDATE_SELECTED_NOT_PRODUCT_COMMIT");
const y=await c.candidate(m(x.memoId,"変更\n"));eq((await c.compare(x,y)).firstLine,1);
await rej(()=>c.prepare(v,"0".repeat(64)),/DIGEST_CONFLICT/);
const f=m(x.memoId,"添付 (attachment://asset-1)",[{id:"asset-1",fileName:"a.png"}]);const a1=await c.candidate(f);await rej(()=>c.prepare(f,a1.rawDigest),/ASSETS_REQUIRE_FULL_RESTORE/);
await rej(async()=>c.compare(x,await c.candidate(m("other","a"))),/DIFFERENT_MEMOS/);
throws(()=>c.parse(enc.encode("bad")),/FRONT_MATTER/);throws(()=>c.parse(new Uint8Array([255])),/encoding utf-8/i);
throws(()=>c.parse(enc.encode("---\nmemoNexusId: \"a\"\nmemoNexusId: \"b\"\n---\n\nx")),/META_FIELD/);
console.log("PASS",count,process.version,process.platform)})().catch(e=>{console.error(e);process.exitCode=1});
