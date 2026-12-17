/* Synthetic editor transfer on the fixed implementation, through the guarded UI. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');

const [sourceFolder, resultFolder] = process.argv.slice(2).map(item => path.resolve(item));
const { chromium } = require(path.join(sourceFolder, 'node_modules', 'playwright'));
const { createServer } = require(path.join(sourceFolder, 'note-conflict-test-support.cjs'));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const uuid = /^[0-9a-f-]{36}$/;
const stamp = '2026-01-01T00:00:00.000Z';
const noteId = 'synthetic-srl32-note';
const removedId = 'synthetic-srl32-removed';
const assetId = 'synthetic-srl32-attachment';
const synthetic = Buffer.from([12, 32, 45, 0, 9, 23]);
const initialBody = 'SRL32 synthetic body\n[attachment](attachment://' + assetId + ')';
const fixed = { head:'171fbe519be533191ecf9d2f2416add7f499e0fb', tree:'352d4a24213083357798cb7b8fb9549f58e4d9f0' };
const report = { specification:'SRL32-KU-KV-KW-PROTECTED/1', trial:randomUUID(), started:new Date().toISOString(),
  environment:'Galleria, Windows Codex Local', operator:'/root/product26', node:process.version,
  playwright:require(path.join(sourceFolder, 'node_modules', 'playwright', 'package.json')).version, fixed, checks:[] };
const browsers = [];
const servers = [];

async function check(name, action) {
  const result = { name, started:new Date().toISOString() };
  report.checks.push(result);
  try {
    result.evidence = await action();
    result.status = 'PASS';
  } catch (error) {
    result.status = 'FAIL';
    result.failure = /port|EADDRINUSE/.test(error.message) ? 'loopback endpoint unavailable' :
      error.message.split('\n')[0].replace(/[A-Za-z]:[\\/][^ ]*/g, '[local path]');
    throw error;
  } finally { result.finished = new Date().toISOString(); }
}

async function server(port, dailyTrial = false) {
  const service = createServer(sourceFolder, { dailyTrial });
  await new Promise((ok, fail) => service.once('error', fail).listen(port, '127.0.0.1', ok));
  servers.push(service);
  return 'http://127.0.0.1:' + service.address().port;
}

async function launch(label, origin, address) {
  const context = await chromium.launchPersistentContext(path.join(resultFolder, 'profiles', label), {
    channel:'msedge', chromiumSandbox:true, headless:true, acceptDownloads:true,
    args:['--disable-sync','--disable-background-networking','--disable-quic',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  browsers.push(context);
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = context.pages()[0];
  await page.goto(address, { waitUntil:'domcontentloaded' });
  return { context, page };
}

async function waitText(page, selector, phrase) {
  await page.waitForFunction(({selector,phrase}) => document.querySelector(selector)?.textContent.includes(phrase),
    {selector,phrase}, {timeout:14000});
}

async function download(page, button) {
  const pending = page.waitForEvent('download', {timeout:16000});
  await page.locator(button).click();
  const item = await pending;
  return fs.readFile(await item.path());
}

async function requestTicket(page) {
  await page.locator('#start-transfer').click();
  await waitText(page, '#status', 'この番号を移行元');
  const value = await page.locator('#target-request').innerText();
  assert.match(value, uuid);
  return value;
}

async function capture(page, ticket, name) {
  await page.locator('#source-request').fill(ticket);
  const bytes = await download(page, '#issue-transfer');
  await waitText(page, '#status', '移行ファイルを取得しました');
  const digest = await page.locator('#source-digest').innerText();
  assert.equal(digest, sha(bytes));
  await fs.writeFile(path.join(resultFolder, name), bytes, {flag:'wx'});
  return {bytes,digest};
}

async function preview(page, file, digest = file.digest) {
  await page.locator('#transfer-file').setInputFiles({name:'synthetic.mnbackup',mimeType:'application/octet-stream',buffer:file.bytes});
  await page.locator('#transfer-digest').fill(digest);
  await page.locator('#preview-transfer').click();
}

async function view(page) {
  return page.evaluate(async () => {
    const { openWorkspace, currentWorkspace } = await import('./storage.js');
    const { sha } = await import('./archive.js');
    const reference = await MemoNexusDailyTrial.requireReference();
    const db = await openWorkspace();
    try {
      const current = await currentWorkspace(db);
      const state = current.state;
      return { activeId:current.id, protectedOrigin:MemoNexusDailyTrial.protectedOrigin, pointer:reference.pointer,
        phase:reference.transfer?.phase ?? null, transfer:reference.transfer,
        notes:state.notes.map(({id, body, revision}) => ({id,body,revision})),
        tombstones:state['note-tombstones'].map(({noteId}) => noteId),
        drafts:state.drafts.map(({id,body}) => ({id,body})), theme:state.theme,
        assets:await Promise.all(state.attachments.map(async row => ({id:row.id, parent:row.memoId, mime:row.mimeType,
          blobMime:row.blob.type, bytes:row.blob.size, digest:await sha(row.blob)}))) };
    } finally {db.close();}
  });
}

async function run() {
  await fs.mkdir(resultFolder);
  const sourceOrigin = await server(0);
  const targetOrigin = await server(48735, true);
  const sourceWorkspace = sourceOrigin + '/backup-workspace/index.html';
  const targetWorkspace = targetOrigin + '/__memo_daily_trial__/backup-workspace/index.html';
  let source, target, other, ticket, otherTicket, original, proof;
  for (const asset of ['attachment-utils.js','backup-bundle-utils.js','note-conflict-store.js']) {
    require(path.join(sourceFolder,asset));
  }
  const { decode } = await import(pathToFileURL(path.join(sourceFolder, 'backup-workspace', 'archive.js')));
  await check('protected receipt is destination-bound and survives process restart', async () => {
    target = await launch('recipient', targetOrigin, targetWorkspace);
    other = await launch('different-recipient', targetOrigin, targetWorkspace);
    report.edge = (await (await target.context.newCDPSession(target.page)).send('Browser.getVersion')).product;
    [ticket, otherTicket] = [await requestTicket(target.page), await requestTicket(other.page)];
    assert.notEqual(ticket, otherTicket);
    assert.equal((await view(target.page)).protectedOrigin, true);
    await target.context.close();
    target = await launch('recipient', targetOrigin, targetWorkspace);
    assert.equal(await requestTicket(target.page), ticket);
    return {differentProfileDifferentTicket:true, sameProfileSameTicket:true, phase:(await view(target.page)).phase};
  });

  await check('normal source plus deletion witness produces complete archive with distinct draft', async () => {
    source = await launch('source', sourceOrigin, sourceOrigin + '/');
    const page = source.page;
    await page.locator('#appStartupGuard').waitFor({state:'hidden',timeout:16000});
    await page.evaluate(async ({stamp,noteId,removedId,assetId,initialBody,asset}) => {
      await createNote('SRL32 saved', initialBody, {id:noteId});
      await createNote('SRL32 deleted', 'obsolete synthetic text', {id:removedId});
      const tx=db.transaction(['notes','attachments'],'readwrite');
      const row=tx.objectStore('notes').get(noteId);
      row.onsuccess=()=>tx.objectStore('notes').put({...row.result,revision:7});
      tx.objectStore('attachments').add({id:assetId,memoId:noteId,fileName:'srl32.bin',kind:'file',
        mimeType:'application/octet-stream',blob:new Blob([Uint8Array.from(asset)],{type:'application/octet-stream'}),size:asset.length});
      await new Promise((ok,fail)=>{tx.oncomplete=ok;tx.onabort=()=>fail(tx.error);});
    },{stamp,noteId,removedId,assetId,initialBody,asset:Array.from(synthetic)});
    const backup = page.waitForEvent('download', {timeout:16000});
    await page.locator('#settingsBackupBtn').evaluate(button => button.click());
    const zipped = await backup;
    await zipped.delete();
    page.on('dialog', dialog => dialog.accept());
    await page.evaluate(async id => { await moveMemosToTrash([id]); await permanentlyDeleteMemos([id]); }, removedId);
    await page.goto(sourceWorkspace);
    await page.evaluate(({noteId}) => {
      localStorage.setItem('memo-nexus-current-draft',JSON.stringify({id:noteId,title:'SRL32 draft',body:'SRL32 pending draft only'}));
      localStorage.setItem('memo-nexus-theme','dark');
    },{noteId});
    await page.locator('#transfer-freeze').check();
    await page.locator('#source-request').fill(ticket);
    await page.locator('#issue-transfer').click();
    await waitText(page,'#status','完全バックアップが必要');
    await page.locator('#quiet').check();
    original = await capture(page,ticket,'first-transfer.mnbackup');
    const closure = await decode(new Blob([original.bytes]));
    assert.equal(closure.kind,'complete');
    assert.match(closure.manifest.generation,new RegExp('/'+ticket+'/'));
    assert.equal(closure.state.notes.find(row=>row.id===noteId).body,initialBody);
    assert.equal(closure.state.notes.find(row=>row.id===noteId).revision,7);
    assert.equal(closure.state.drafts.find(row=>row.id===noteId).body,'SRL32 pending draft only');
    assert.equal(closure.state.theme,'dark');
    assert.equal(closure.state.notes.some(row=>row.id===removedId),false);
    assert.ok(closure.state['note-tombstones'].some(row=>row.noteId===removedId));
    return {sourceSha256:original.digest,counts:closure.manifest.counts,unconfirmedBodyKeptSeparately:true};
  });

  await check('wrong destination and wrong SHA stop before checkpoint', async () => {
    await preview(other.page,original);
    await waitText(other.page,'#status','受付番号');
    assert.equal(await other.page.locator('#checkpoint').isDisabled(),true);
    assert.equal((await view(other.page)).activeId,null);
    await preview(target.page,original,'0'.repeat(64));
    await waitText(target.page,'#status','照合できません');
    assert.equal(await target.page.locator('#checkpoint').isDisabled(),true);
    assert.equal((await view(target.page)).activeId,null);
    return {wrongDestinationBlocked:true,wrongShaBlocked:true};
  });

  await check('checkpoint interruption leaves no active principal, retry reads staged generation', async () => {
    await preview(target.page,original);
    await target.page.waitForFunction(()=>!document.querySelector('#checkpoint').disabled);
    assert.equal(await target.page.locator('#confirm').isDisabled(),true);
    await download(target.page,'#checkpoint');
    await target.context.close();
    target = await launch('recipient',targetOrigin,targetWorkspace);
    assert.equal((await view(target.page)).activeId,null);
    assert.equal((await view(target.page)).phase,'requested');
    assert.equal(await requestTicket(target.page),ticket);
    await preview(target.page,original);
    await target.page.waitForFunction(()=>!document.querySelector('#checkpoint').disabled);
    const checkpoint=await download(target.page,'#checkpoint');
    await target.page.locator('#confirm').click();
    await waitText(target.page,'#status','復元完了・読戻し一致');
    const after=await view(target.page);
    assert.equal(after.phase,'isolated');
    assert.equal(after.activeId,after.transfer.isolationGeneration);
    assert.equal(after.transfer.archiveSha256,original.digest);
    assert.equal(after.notes.find(row=>row.id===noteId).revision,7);
    assert.equal(after.drafts.find(row=>row.id===noteId).body,'SRL32 pending draft only');
    assert.ok(after.tombstones.includes(removedId));
    assert.deepEqual(after.assets.find(row=>row.id===assetId),{id:assetId,parent:noteId,mime:'application/octet-stream',
      blobMime:'application/octet-stream',bytes:synthetic.length,digest:sha(synthetic)});
    assert.equal(after.pointer.pendingTransfer,true);
    await target.page.locator('#start-transfer').click();
    await waitText(target.page,'#status','既に使用');
    return {logicalShutdownBeforeApproval:true,checkpointSha256:sha(checkpoint),sameBodyRevisionMimeBytesDraftAndTombstone:true,
      duplicateRejected:true};
  });

  await check('protected bank preparation survives restart and retains activation hold', async () => {
    const trials = targetWorkspace.replace('index.html','trial.html');
    await target.page.goto(trials);
    await target.page.locator('#transfer-prepare').click();
    await waitText(target.page,'#state','通常編集候補の全件を読み戻しました');
    proof=(await view(target.page)).transfer;
    assert.equal(proof.phase,'prepared');
    assert.match(proof.recheckTicket,uuid);
    assert.notEqual(proof.recheckTicket,ticket);
    assert.match(proof.bankDigest,/^[0-9a-f]{64}$/);
    await target.context.close();
    target = await launch('recipient',targetOrigin,trials);
    const after=await view(target.page);
    assert.deepEqual(after.transfer,proof);
    assert.equal(after.pointer.pendingTransfer,true);
    assert.equal(await target.page.locator('#open-app').isHidden(),true);
    const editor=await target.context.newPage();
    await editor.goto(targetOrigin+'/__memo_daily_trial__/');
    await waitText(editor,'#appStartupGuard','移行中');
    await editor.close();
    return {preparedBankRechecked:true, preparedDigest:proof.bankDigest, editorBlocked:true, activated:false};
  });

  await check('source recheck distinguishes wrong ticket, wrong digest, and later edit', async () => {
    const onTime=await capture(source.page,proof.recheckTicket,'recheck-matched.mnbackup');
    await source.page.evaluate(async noteId => {
      const opened=indexedDB.open('memo-nexus',8);
      const db=await new Promise((ok,fail)=>{opened.onsuccess=()=>ok(opened.result);opened.onerror=()=>fail(opened.error);});
      try {
        const tx=db.transaction('notes','readwrite');
        const notes=tx.objectStore('notes');
        const row=notes.get(noteId);
        row.onsuccess=()=>notes.put({...row.result,body:row.result.body+'\nSRL32 later synthetic update',revision:8});
        await new Promise((ok,fail)=>{tx.oncomplete=ok;tx.onabort=()=>fail(tx.error);});
      } finally {db.close();}
    },noteId);
    const changed=await capture(source.page,proof.recheckTicket,'recheck-with-later-edit.mnbackup');
    const checkResult=await target.page.evaluate(async ({prior,onTime,changed,proof}) => {
      const {verifyEditorTransferSource}=await import('./storage.js');
      const {decode}=await import('./archive.js');
      const asFile=value=>new Blob([Uint8Array.from(value)]);
      const original=await decode(asFile(prior.contents));
      const outcome=async (file,digest)=>{
        try {
          const value=await verifyEditorTransferSource(original,asFile(file.contents),digest,file.proof || proof);
          return {matched:true, sha256:value.sourceCheckSha256};
        } catch (error) {return {matched:false, reason:error.code??error.message};}
      };
      return {same:await outcome(onTime,onTime.digest),wrongTicket:await outcome(prior,prior.digest),
        wrongDigest:await outcome(onTime,'0'.repeat(64)),later:await outcome(changed,changed.digest)};
    },{prior:{contents:Array.from(original.bytes),digest:original.digest},
      onTime:{contents:Array.from(onTime.bytes),digest:onTime.digest},
      changed:{contents:Array.from(changed.bytes),digest:changed.digest},proof});
    assert.deepEqual(checkResult.same,{matched:true,sha256:onTime.digest});
    assert.match(checkResult.wrongTicket.reason,/受付番号/);
    assert.match(checkResult.wrongDigest.reason,/SHA-256/);
    assert.equal(checkResult.later.reason,'source-changed');
    assert.equal((await view(target.page)).pointer.pendingTransfer,true);
    return {sameSourceMatched:true,wrongTicketRejected:true,wrongShaRejected:true,
      laterChangeRejected:true,laterArchiveSha256:changed.digest,activated:false};
  });
}

run().catch(error => {
  report.failure=error.message.split('\n')[0].replace(/[A-Za-z]:[\\/][^ ]*/g,'[local path]');
  process.exitCode=1;
}).finally(async () => {
  await Promise.allSettled(browsers.map(browser=>browser.close()));
  await Promise.allSettled(servers.map(server=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);})));
  report.finished=new Date().toISOString();
  report.status=report.failure?'FAIL':'PASS';
  await fs.writeFile(path.join(resultFolder,'receipt.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log(report.status,report.checks.filter(item=>item.status==='PASS').length,'/',report.checks.length);
});
