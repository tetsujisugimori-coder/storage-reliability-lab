/* Stage 29 synthetic fixed-product ZIP controls. Requires the #491 protected distribution. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const [root, playwrightPath, output, overlayPath] = process.argv.slice(2);
const { chromium } = require(playwrightPath);
const sha = data => createHash('sha256').update(data).digest('hex');
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const title = 'SRL29 合成専用 ZIP復元';
const label = 'バックアップZIPを書き出す';
const suffix = '\n設定の標準ZIPで確定する合成追記';
const late = '\n旧ZIP取得後の合成追記';
const appended = '\n設定だけ復元した後の合成追記と再起動';

function pdfBytes() {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] >>'];
  let text = '%PDF-1.4\n';
  const offsets = [];
  for (const body of objects) {
    offsets.push(text.length);
    text += `${offsets.length} 0 obj\n${body}\nendobj\n`;
  }
  const xref = text.length;
  text += 'xref\n0 4\n0000000000 65535 f \n' + offsets.map(offset => String(offset).padStart(10,'0')+' 00000 n \n').join('');
  return Buffer.from(text + `trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
}

async function observer(identity) {
  const opened = await new Promise((resolve, reject) => {
    const request = indexedDB.open(identity.name, identity.version);
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    const rows = await new Promise((resolve, reject) => {
      const tx = opened.transaction(['notes','attachments','note-tombstones','note-conflicts','local-config'],'readonly');
      const requests = { note:tx.objectStore('notes').get(identity.id), notes:tx.objectStore('notes').getAllKeys(),
        files:tx.objectStore('attachments').index('memoId').getAll(identity.id), configs:tx.objectStore('local-config').getAllKeys(),
        tombstones:tx.objectStore('note-tombstones').getAllKeys(), conflicts:tx.objectStore('note-conflicts').getAllKeys() };
      tx.oncomplete = () => resolve(Object.fromEntries(Object.entries(requests).map(([key, request]) => [key, request.result])));
      tx.onabort = () => reject(tx.error);
    });
    const digest = async blob => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),
      byte => byte.toString(16).padStart(2,'0')).join('');
    return {...rows, files:await Promise.all(rows.files.map(async file => ({id:file.id,parent:file.memoId,bytes:file.blob.size,sha256:await digest(file.blob)})))};
  } finally {opened.close();}
}

async function coverageSeeds({ id }) {
  const now = new Date().toISOString();
  const tx = db.transaction(['notes','tags','collections','note-tombstones','note-conflicts','local-config'],'readwrite');
  const note = {id:'srl29-synthetic-paper-trash', title:'SRL29 合成のごみ箱原稿',body:'Synthetic trash to test inclusion',
    collectionId:'srl29-synthetic-collection',tags:['srl29-synthetic-tag'],createdAt:now,updatedAt:now,deletedAt:now,revision:5};
  tx.objectStore('collections').add({id:note.collectionId,name:'SRL29 合成階層',parentId:null});
  tx.objectStore('tags').add({id:note.tags[0],name:'srl29-synthetic-tag',color:'#123456'});
  tx.objectStore('notes').add(note);
  tx.objectStore('note-tombstones').add({noteId:'srl29-deleted-notebook',deletionId:'srl29-deletion',deletedAt:now,schemaVersion:1});
  const conflict = MemoNexusNoteConflictStore.conflictRecords({...note,id,body:'srl29-omitted-conflict-candidate'}, null, null,
    'srl29-synthetic-rejection','fixture');
  tx.objectStore('note-conflicts').add(conflict.draft);
  tx.objectStore('note-conflicts').add(conflict.receipt);
  tx.objectStore('local-config').put({key:'srl29-omitted-device-setting',value:'purely synthetic setting'});
  await new Promise((resolve,reject) => {tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
  localStorage.setItem('srl29-omitted-global-setting','purely synthetic browser setting');
}

async function zipCoverage({bytes,id}) {
  const binary = Uint8Array.from(bytes);
  const entries = parseStoredZipEntries(binary);
  const api = MemoNexusBackupBundleUtils;
  await api.verifyPortableFiles(entries);
  const parsed = api.parsePortableBackup(entries,{parseNote:parseLocalNote,normalizeTagDefinitions,verifyInventory:true,idFactory:()=>crypto.randomUUID()});
  const entry = parsed.notes.find(row => row.note.id === id);
  const digest = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',value)), byte => byte.toString(16).padStart(2,'0')).join('');
  return { manifest:parsed.manifest, settings:parsed.settings, note:entry.note,
    noteMarkdownRevision:entries.filter(row => row.name.startsWith('notes/')).map(row => parseLocalNote(new TextDecoder().decode(row.data)).metadata)
      .find(row => row.memoNexusId === id)?.revision ?? null,
    files:await Promise.all(entry.attachments.map(async asset => ({id:asset.id,bytes:asset.data.byteLength,sha256:await digest(asset.data)}))),
    trash:parsed.notes.some(row => row.note.id==='srl29-synthetic-paper-trash' && Boolean(row.note.deletedAt)),
    tag:parsed.tags.some(tag => tag.id==='srl29-synthetic-tag'),
    collection:parsed.collections.some(row => row.id==='srl29-synthetic-collection'),
    omitted:Array.from(['srl29-omitted-device-setting','srl29-omitted-global-setting','srl29-omitted-conflict-candidate','srl29-deleted-notebook','srl29-omitted-unconfirmed-draft'],
      value => !new TextDecoder().decode(binary).includes(value)), names:entries.map(row => row.name).sort() };
}

async function until(read) {
  const limit=Date.now()+10000;
  while (Date.now()<limit) {
    const value=await read();
    if (value) return value;
    await new Promise(resolve=>setTimeout(resolve,35));
  }
  throw new Error('Synthetic durable state did not reach the expected value');
}

async function run() {
  const report={ specification:'SRL29-STANDARD-ZIP/1',trial:randomUUID(),started:new Date().toISOString(),
    environment:'Galleria Windows Codex Local /root/product26',node:process.version,
    playwright:require(path.join(playwrightPath,'package.json')).version,checks:[] };
  const contexts=[];
  let server;
  async function check(name, body) {
    const row={ name,started:new Date().toISOString(),status:'FAIL' };
    report.checks.push(row);
    try {row.evidence=await body();row.status='PASS';}
    catch (error) {row.error=error.message.split('\n')[0];}
    row.finished=new Date().toISOString();
    console.log(`${row.status} ${name}${row.error?' '+row.error:''}`);
    if (row.status!=='PASS') throw new Error('Dependent checks stopped after '+name);
  }
  try {
    const raw=await fs.readFile(path.join(root,'memo-protected-release.json'));
    const manifest=JSON.parse(raw);
    assert.equal(manifest.commit,'bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67');
    assert.equal(manifest.tree,'231f24456cdfcb8d87c6e0f456ec94dcaa196666');
    assert.equal(manifest.scope,'/__memo_daily_trial__/');
    const assets=new Map();
    for (const [name,digest] of Object.entries(manifest.files)) {
      const bytes=await fs.readFile(path.join(root,'app',name));
      assert.equal(sha(bytes),digest,name);
      assets.set(name,bytes);
    }
    assert.equal(assets.size,152);
    Object.assign(report,{head:manifest.commit,tree:manifest.tree,manifestSha256:sha(raw),fixedAssets:assets.size,
      runnerSha256:sha(await fs.readFile(__filename))});
    if (overlayPath) {
      const overlay=await fs.readFile(overlayPath);
      assert.equal(sha(overlay),'defd17ecaf516e262d7492844f1d8430f4ac5f9d5afcaff936d6ac6cab368122');
      assets.set('backup-bundle-utils.js',overlay);
      report.candidate={head:'89bfd039701fe80eb6af1f3f2b5e80aa01fef66e',tree:'b1730e7b44726f1b12444ddb217519f35fbf573b',
        file:'backup-bundle-utils.js',overlaySha256:sha(overlay),scope:'one local browser asset over the verified fixed distribution'};
    }
    server=http.createServer((request,response) => {
      const origin=`http://127.0.0.1:${server.address().port}`;
      const url=new URL(request.url,origin);
      if (request.method!=='GET' || request.headers.host!==origin.slice(7) || !url.pathname.startsWith(manifest.scope)) {
        response.writeHead(404).end();return;
      }
      const name=url.pathname.slice(manifest.scope.length)||'index.html';
      if (name==='srl29-observer.html') response.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><title>SRL29 synthetic independent connection</title>');
      else if (assets.has(name)) response.writeHead(200,{'Content-Type':mime[path.extname(name)]||'application/octet-stream'}).end(assets.get(name));
      else response.writeHead(404).end();
    });
    await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
    const origin=`http://127.0.0.1:${server.address().port}`;
    const home=origin+manifest.scope;
    const temp=await fs.mkdtemp(path.join(os.tmpdir(),'srl29-test-only-'));
    async function launch(role) {
      const context=await chromium.launchPersistentContext(path.join(temp,role),{channel:'msedge',headless:true,
        chromiumSandbox:true,viewport:{width:1380,height:830},acceptDownloads:true,
        args:['--disable-background-networking','--disable-sync','--disable-gpu','--disable-software-rasterizer']});
      contexts.push(context);
      await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      return {context,page:context.pages()[0]};
    }
    async function editPage(page) {
      await page.goto(home,{waitUntil:'domcontentloaded'});
      await page.locator('#appStartupGuard').waitFor({state:'hidden',timeout:18000});
      if (await page.locator('#editor').evaluate(node=>Boolean(node.closest('[inert]')))) await page.keyboard.press('Escape');
    }
    async function settings(page) {
      if (!await page.locator('#settingsDialog').isVisible()) await page.locator('#settingsBtn').click();
      assert.equal(await page.locator('#settingsBackupBtn').innerText(),label);
    }
    async function selectZip(page,buffer) {
      await settings(page);
      const pending=page.waitForEvent('filechooser',{timeout:10000});
      await page.locator('#settingsImportMarkdownZipBtn').click();
      await (await pending).setFiles({name:'srl29-synthetic-standard.zip',mimeType:'application/zip',buffer});
      await page.locator('#backupPreviewDialog').waitFor({state:'visible'});
      return page.evaluate(()=>({status:activeBackupPreview.plan.historyStatus,
        decisions:activeBackupPreview.plan.noteDecisions.map(row=>({id:row.id,kind:row.kind}))}));
    }
    async function saveDownload(page,action) {
      const pending=page.waitForEvent('download',{timeout:14000});
      const [download,proof]=await Promise.all([pending,action()]);
      const bytes=await fs.readFile(await download.path());
      const filename=download.suggestedFilename();
      await download.delete();
      return {bytes,filename,proof};
    }
    let app=await launch('source-standard-profile'),identity,first,second,firstCoverage,firstBody,complete;
    report.browser=(await (await app.context.newCDPSession(app.page)).send('Browser.getVersion')).product;
    const pdf=pdfBytes();
    await check('standard-settings-ZIP-coverage-and-side-effects',async()=>{
      const page=app.page;
      await editPage(page);
      const previous=await page.evaluate(()=>currentId);
      await page.locator('#newBtn').click();
      await page.waitForFunction(id=>currentId && currentId!==id,previous);
      identity=await page.evaluate(()=>({name:db.name,version:db.version,id:currentId}));
      await page.locator('#titleInput').fill(title);
      await page.locator('#editor').fill('SRL29 ordinary synthetic content');
      const file=page.waitForEvent('filechooser');
      await page.locator('#addAttachmentBtn').click();
      await (await file).setFiles({name:'srl29-synthetic-reference.pdf',mimeType:'application/pdf',buffer:pdf});
      const initial=await until(async()=>{
        const saved=await page.evaluate(observer,identity);
        return saved.note?.title===title&&saved.files.length===1?saved:null;
      });
      assert.equal(initial.files[0].sha256,sha(pdf));
      const reference=`SRL29 ordinary synthetic content\n![test](attachment://${initial.files[0].id})`;
      await page.locator('#editor').fill(reference);
      await until(async()=>(await page.evaluate(observer,identity)).note?.body===reference);
      await page.evaluate(coverageSeeds,identity);
      await settings(page);
      await page.locator('#themeSelect').selectOption('dark');
      const before=await page.evaluate(observer,identity);
      first=await saveDownload(page,()=>page.evaluate(text=>{
        const serviceRegister=ServiceWorkerContainer.prototype.register;
        const trace={swRegistrations:0};
        ServiceWorkerContainer.prototype.register=function(...args){trace.swRegistrations++;return serviceRegister.apply(this,args);};
        globalThis.srl29ZipTrace=trace;
        globalThis.srl29UndoTrace=()=>{ServiceWorkerContainer.prototype.register=serviceRegister;};
        localStorage.setItem(DRAFT_STORAGE_KEY,JSON.stringify({id:'synthetic-different-draft',title:'omitted',body:'srl29-omitted-unconfirmed-draft'}));
        editor.value+=text;
        editor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:text}));
        trace.scheduledAtClick=Boolean(saveTimer && scheduledSaveNoteId===currentId);
        document.getElementById('settingsBackupBtn').click();
        return trace.scheduledAtClick;
      },suffix));
      const trace=await page.evaluate(()=>{
        const result={...srl29ZipTrace};
        srl29UndoTrace();
        return result;
      });
      assert.equal(first.proof,true);
      assert.equal(trace.swRegistrations,0);
      assert.match(first.filename,/^memo-nexus-backup-.*\.zip$/);
      const after=await page.evaluate(observer,identity);
      firstBody=reference+suffix;
      assert.equal(after.note.body,firstBody);
      assert.ok(after.note.revision>before.note.revision);
      assert.deepEqual(after.files,before.files);
      const receiptKeys=after.configs.filter(key=>!before.configs.includes(key));
      assert.ok(receiptKeys.some(key=>key.endsWith(sha(first.bytes))));
      assert.ok(receiptKeys.includes('portableRestoreHistoryV1'));
      firstCoverage=await page.evaluate(zipCoverage,{bytes:Array.from(first.bytes),id:identity.id});
      assert.equal(firstCoverage.note.body,firstBody);
      assert.equal(firstCoverage.noteMarkdownRevision,after.note.revision);
      assert.equal(firstCoverage.files[0].sha256,sha(pdf));
      assert.ok(firstCoverage.trash && firstCoverage.tag && firstCoverage.collection && firstCoverage.omitted.every(Boolean));
      assert.equal(firstCoverage.settings.theme,'dark');
      assert.equal(firstCoverage.manifest.coverage.deletions,'omitted');
      return { fixedButton:label, beforeRevision:before.note.revision, exportedRevision:after.note.revision,
        trace, receiptKeysCreated:receiptKeys.length, archiveSha256:sha(first.bytes), files:firstCoverage.files,
        manifest:firstCoverage.manifest, entryNames:firstCoverage.names, membershipFixtures:true, omittedFixtures:5 };
    });
    await check('standard-ZIP-refuses-unbound-fresh-profile',async()=>{
      const fresh=await launch('foreign-fresh-standard-profile');
      await editPage(fresh.page);
      const target=await fresh.page.evaluate(()=>({name:db.name,version:db.version,id:currentId}));
      const before=await fresh.page.evaluate(observer,target);
      const decision=await selectZip(fresh.page,first.bytes);
      assert.equal(decision.status,'unknown');
      assert.equal(await fresh.page.locator('#confirmBackupPreviewBtn').isDisabled(),true);
      assert.deepEqual(await fresh.page.evaluate(observer,target),before);
      await fresh.page.locator('#cancelBackupPreviewBtn').click();
      await fresh.context.close();
      return { status:'unknown',saveStoresUnchanged:true };
    });
    await check('standard-UI-restores-theme-and-keeps-later-same-id-content',async()=>{
      const page=app.page;
      await page.locator('#closeSettingsBtn').click();
      await page.locator('#editor').fill(firstBody+late);
      const before=await until(async()=>{
        const saved=await page.evaluate(observer,identity);
        return saved.note?.body===firstBody+late?saved:null;
      });
      await settings(page);
      await page.locator('#themeSelect').selectOption('light');
      const decision=await selectZip(page,first.bytes);
      assert.equal(decision.status,'verified');
      assert.ok(decision.decisions.some(item=>item.id===identity.id&&item.kind==='keep'));
      assert.equal(await page.locator('#confirmBackupPreviewBtn').isDisabled(),true);
      await page.locator('#backupPreviewContent input[type=checkbox]').check();
      await page.locator('#confirmBackupPreviewBtn').click();
      await page.waitForFunction(()=>backupPreviewStatus.textContent.includes('テーマを復元しました'));
      assert.equal(await page.evaluate(()=>currentTheme()),'dark');
      assert.deepEqual(await page.evaluate(observer,identity),before);
      await page.locator('#cancelBackupPreviewBtn').click();
      if (await page.locator('#settingsDialog').isVisible()) await page.locator('#closeSettingsBtn').click();
      return {themeRestored:true,laterSameIdKept:true,revision:before.note.revision};
    });
    await check('append-restart-and-regenerate-standard-ZIP',async()=>{
      await app.page.locator('#editor').fill(firstBody+late+appended);
      const before=await until(async()=>{
        const saved=await app.page.evaluate(observer,identity);
        return saved.note?.body===firstBody+late+appended?saved:null;
      });
      await app.context.close();
      app=await launch('source-standard-profile');
      await editPage(app.page);
      assert.equal(await app.page.evaluate(()=>currentId),identity.id);
      assert.deepEqual(await app.page.evaluate(observer,identity),before);
      await settings(app.page);
      second=await saveDownload(app.page,()=>app.page.locator('#settingsBackupBtn').click());
      const outputData=await app.page.evaluate(zipCoverage,{bytes:Array.from(second.bytes),id:identity.id});
      assert.equal(outputData.note.body,firstBody+late+appended);
      assert.equal(outputData.noteMarkdownRevision,before.note.revision);
      assert.deepEqual(outputData.files,firstCoverage.files);
      assert.notEqual(sha(second.bytes),sha(first.bytes));
      const storage=path.resolve(path.dirname(output),path.parse(output).name+'-synthetic-inputs');
      await fs.mkdir(storage);
      await fs.writeFile(path.join(storage,'before.zip'),first.bytes,{flag:'wx'});
      await fs.writeFile(path.join(storage,'after.zip'),second.bytes,{flag:'wx'});
      return { beforeZipSha256:sha(first.bytes),afterZipSha256:sha(second.bytes),revision:before.note.revision,
        files:outputData.files,restartedSameProfile:true };
    });
    await check('separate-complete-MNBACKUP-captures-the-same-synthetic-state',async()=>{
      await app.page.goto(home+'backup-workspace/index.html');
      await app.page.locator('#quiet').check();
      complete=await saveDownload(app.page,()=>app.page.locator('#capture').click());
      assert.match(complete.filename,/^memo-complete.*\.mnbackup$/);
      const confirmed=await app.page.evaluate(async ({bytes,id})=>{
        const api=await import('./archive.js');
        const result=await api.decode(new Blob([Uint8Array.from(bytes)]));
        return {kind:result.kind,note:result.state.notes.find(row=>row.id===id),manifest:result.manifest};
      },{bytes:Array.from(complete.bytes),id:identity.id});
      assert.equal(confirmed.kind,'complete');
      assert.equal(confirmed.note.body,firstBody+late+appended);
      await fs.writeFile(path.join(path.resolve(path.dirname(output),path.parse(output).name+'-synthetic-inputs'),'state-complete.mnbackup'),
        complete.bytes,{flag:'wx'});
      return {kind:'complete',archiveSha256:sha(complete.bytes),manifest:confirmed.manifest};
    });
    await check('standard-ZIP-rejects-damaged-same-profile-even-with-original-restore-receipt',async()=>{
      await app.context.close();
      app=await launch('source-standard-profile');
      await app.page.goto(home+'srl29-observer.html');
      await app.page.evaluate(async ({identity,title})=>{
        const connection=await new Promise((resolve,reject)=>{
          const req=indexedDB.open(identity.name,identity.version);
          req.onupgradeneeded=()=>req.transaction.abort();
          req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
        });
        try {
          const tx=connection.transaction(['notes','attachments'],'readwrite');
          const note=tx.objectStore('notes').get(identity.id);
          note.onsuccess=()=>{
            if (note.result?.title!==title) {tx.abort();return;}
            tx.objectStore('notes').delete(identity.id);
            const cursor=tx.objectStore('attachments').index('memoId').openCursor(identity.id);
            cursor.onsuccess=()=>{if(cursor.result){cursor.result.delete();cursor.result.continue();}};
          };
          await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
        } finally {connection.close();}
      },{identity,title});
      await editPage(app.page);
      const before=await app.page.evaluate(observer,identity);
      assert.equal(before.note,undefined);
      assert.ok(before.configs.some(key=>key.endsWith(sha(second.bytes))));
      const decision=await selectZip(app.page,second.bytes);
      assert.equal(decision.status,'unknown');
      assert.equal(await app.page.locator('#confirmBackupPreviewBtn').isDisabled(),true);
      assert.deepEqual(await app.page.evaluate(observer,identity),before);
      return {originalZipReceiptPresent:true,unaccountedIdRejected:true,noNormalRestoreWrites:true};
    });
    async function prepareRescue(page,name,buffer) {
      await page.goto(home+'backup-workspace/index.html');
      await page.locator('#rescue-file').setInputFiles({name,mimeType:'application/octet-stream',buffer});
      await page.locator('#rescue-source option').filter({hasText:new RegExp(`^${title}$`)}).waitFor({state:'attached'});
      await page.locator('#rescue-source').selectOption({label:title});
      await page.locator('#prepare-rescue').click();
      const result=await page.waitForFunction(()=>{
        const status=document.querySelector('#status').textContent;
        return status.startsWith('停止しました。')?status:!document.querySelector('#checkpoint').disabled?'READY':false;
      });
      return result.jsonValue();
    }

    const rescueCheck=overlayPath?'candidate-standard-ZIP-isolated-rescue-recovers-with-fresh-ids':'fixed-product-standard-ZIP-isolated-rescue-stops-on-undefined-optional-metadata';
    await check(rescueCheck,async()=>{
      const rescue=await launch('isolated-rescue-profile');
      const page=rescue.page;
      const message=await prepareRescue(page,'srl29-synthetic-standard.zip',second.bytes);
      if (overlayPath) {
        assert.equal(message,'READY');
        const result=await confirmRescue(page,'isolated-portable-ZIP-rescue.mnbackup');
        assert.equal(result.rescueOrigin,'portable-zip');
        assert.equal(result.sourceArchiveSha256,sha(second.bytes));
        return result;
      }
      assert.match(message,/未定義のメタデータを収録できません/);
      assert.equal(await page.locator('#checkpoint').isDisabled(),true);
      assert.equal(await page.locator('#confirm').isDisabled(),true);
      const diagnosis=await page.evaluate(({bytes,id})=>{
        const zip=MemoNexusMarkdownBundleUtils.parseStoredZipEntries(Uint8Array.from(bytes));
        const {notes}=MemoNexusBackupBundleUtils.parsePortableBackup(zip,{parseNote:MemoNexusLocalMarkdown.parseLocalNote,
          normalizeTagDefinitions:MemoNexusTags.normalizeTagDefinitions,verifyInventory:true,idFactory:()=>crypto.randomUUID()});
        return Object.keys(notes.find(row=>row.note.id===id).note).filter(key=>notes.find(row=>row.note.id===id).note[key]===undefined);
      },{bytes:Array.from(second.bytes),id:identity.id});
      assert.deepEqual(diagnosis.sort(),['fontSettings','source']);
      return {productStatus:message,optionalUndefinedKeys:diagnosis,checkpointDisabled:true,confirmationDisabled:true,
        recoveryOutcome:'FAIL_FIXED_PRODUCT'};
    });
    async function confirmRescue(page,filename) {
      await saveDownload(page,()=>page.locator('#checkpoint').click());
      await page.locator('#confirm').click();
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('復元完了'));
      const out=await saveDownload(page,()=>page.locator('#export-rescue').click());
      const observed=await page.evaluate(async ({bytes,title})=>{
        const api=await import('./archive.js');
        const result=await api.decode(new Blob([Uint8Array.from(bytes)]));
        const note=result.state.notes.find(row=>row.title===title);
        const files=await Promise.all(result.state.attachments.map(async row=>({id:row.id,parent:row.memoId,
          bytes:row.blob.size,sha256:await api.sha(row.blob)})));
        return {note,files,kind:result.kind,notes:result.state.notes.length};
      },{bytes:Array.from(out.bytes),title});
      assert.equal(observed.kind,'partial');
      assert.equal(observed.notes,1);
      assert.notEqual(observed.note.id,identity.id);
      assert.equal(observed.files.length,1);
      assert.notEqual(observed.files[0].id,firstCoverage.files[0].id);
      assert.equal(observed.files[0].parent,observed.note.id);
      assert.equal(observed.files[0].sha256,sha(pdf));
      assert.equal(observed.note.body,firstBody.replace(firstCoverage.files[0].id,observed.files[0].id)+late+appended);
      const exportDir=path.resolve(path.dirname(output),path.parse(output).name+'-synthetic-inputs');
      await fs.writeFile(path.join(exportDir,filename),out.bytes,{flag:'wx'});
      return {sourceId:identity.id,rescueId:observed.note.id,files:observed.files,
        bodyAndReferenceMatched:true,archiveSha256:sha(out.bytes),kind:observed.kind,
        rescueOrigin:observed.note.rescueOrigin.format,sourceArchiveSha256:observed.note.rescueOrigin.sha256};
    }
    await check('separate-MNBACKUP-product-isolated-rescue-retains-body-and-attachment-with-fresh-ids',async()=>{
      const rescue=await launch('isolated-mnbackup-rescue-profile');
      assert.equal(await prepareRescue(rescue.page,'srl29-synthetic-complete.mnbackup',complete.bytes),'READY');
      const result=await confirmRescue(rescue.page,'isolated-complete-rescue.mnbackup');
      assert.equal(result.rescueOrigin,'mnbackup-v1');
      assert.equal(result.sourceArchiveSha256,sha(complete.bytes));
      return result;
    });
  } catch (error) {report.error=error.message.split('\n')[0];}
  finally {
    await Promise.allSettled(contexts.map(context=>context.close()));
    if (server?.listening) await new Promise(resolve=>server.close(resolve));
    report.finished=new Date().toISOString();
    report.status=report.error||report.checks.some(row=>row.status!=='PASS')?'FAIL':'PASS';
    await fs.writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
    console.log(`${report.status} ${report.checks.filter(row=>row.status==='PASS').length}/${report.checks.length}`);
    if (report.status!=='PASS') process.exitCode=1;
  }
}

run().catch(error=>{console.error(error.message);process.exitCode=1;});
