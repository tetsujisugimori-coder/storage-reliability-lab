"""SRL25 GY: observed synthetic product in a fresh isolated profile.
Requires the fixed #491 protected bundle, Python >=3.11, Playwright and Edge.
Never point this tool at a current tab or profile. Sampling is read-only,
may delay concurrent writes; event/DB sampling is not an atomic trace.
"""
import argparse, datetime, hashlib, json, pathlib, subprocess, sys, time, zipfile, urllib.request
from playwright.sync_api import sync_playwright, Error
HEAD = 'bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67'
TREE = '231f24456cdfcb8d87c6e0f456ec94dcaa196666'
URL = 'http://127.0.0.1:48735/__memo_daily_trial__/'
INIT = """
(() => {
 if(location.origin !== 'http://127.0.0.1:48735') return;
 window.__srl25Trace = [];
 let composing = false;
 for (const type of ['compositionstart','compositionupdate','compositionend','beforeinput','input','keydown','paste']) {
  document.addEventListener(type, e => {
   if(!['editor','titleInput'].includes(e.target.id)) return;
   if(type==='compositionstart') composing=true;
   if(type==='compositionend') composing=false;
   if(type==='keydown' && !['Escape','Enter','Backspace','Delete'].includes(e.key)) return;
   window.__srl25Trace.push({ts:Date.now(),type,field:e.target.id,key:e.key??null,
    isTrusted:e.isTrusted,isComposing:e.isComposing??null,composing,data:e.data??null,value:e.target.value});
  }, true);
 }
})();
"""
READ = """
async () => {
 if(location.href !== 'http://127.0.0.1:48735/__memo_daily_trial__/') throw Error('wrong scope');
 const name='memo-nexus-daily-trial-initial';
 const listed=(await indexedDB.databases()).filter(x=>x.name===name);
 if(listed.length!==1 || listed[0].version!==8) return {ready:false,listed};
 const opened=await new Promise((resolve,reject)=>{
  const q=indexedDB.open(name,8);
  q.onupgradeneeded=()=>{q.transaction.abort();reject(Error('unexpected upgrade'));};
  q.onblocked=()=>reject(Error('unexpected blocked open'));
  q.onerror=()=>reject(q.error);q.onsuccess=()=>resolve(q.result);
 });
 try {
  const mirrorKey='memo-nexus-current-draft:'+name;
  const start=Date.now(), mirrorBefore=localStorage.getItem(mirrorKey);
  const notes=await new Promise((resolve,reject)=>{
   const tx=opened.transaction(['notes'],'readonly');
   const q=tx.objectStore('notes').getAll(); let value;
   q.onsuccess=()=>{value=q.result.map(n=>({id:n.id,title:n.title,body:n.body,revision:n.revision,updatedAt:n.updatedAt}));};
   tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
  });
  const mirrorAfter=localStorage.getItem(mirrorKey);
  return {ready:true,start,end:Date.now(),db:name,version:opened.version,notes,
   mirrorBefore,mirrorAfter,mirrorStable:mirrorBefore===mirrorAfter,
   view:{title:document.querySelector('#titleInput')?.value,body:document.querySelector('#editor')?.value,
    status:document.querySelector('#browserSaveStatusBtn')?.dataset.state},
   events:window.__srl25Trace?.splice(0)??[]};
 } finally {opened.close();}
}
"""
def stamp(): return datetime.datetime.now(datetime.timezone.utc).isoformat()
def main():
    p=argparse.ArgumentParser()
    p.add_argument('bundle',type=pathlib.Path,help='Verified fixed product ZIP (not a live profile)')
    p.add_argument('--sha256',required=True,help='Independent expected SHA-256 of product ZIP')
    p.add_argument('--seconds',type=int,default=150)
    p.add_argument('--auto',action='store_true',help='Synthetic events, not physical IME; headless Chromium')
    args=p.parse_args()
    if args.seconds<10 or args.seconds>600: p.error('seconds must be 10..600')
    raw=args.bundle.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=args.sha256.lower(): p.error('Bundle digest mismatch')
    run=pathlib.Path.cwd()/('SRL25-GY-'+datetime.datetime.now().strftime('%Y%m%d-%H%M%S-%f'))
    run.mkdir(); bundle=run/'product'; bundle.mkdir()
    with zipfile.ZipFile(args.bundle) as z:
        if z.testzip(): raise ValueError('ZIP integrity failed')
        for f in z.infolist():
            dest=(bundle/f.filename).resolve()
            if not dest.is_relative_to(bundle.resolve()) or f.is_dir(): raise ValueError('unexpected ZIP entry')
        z.extractall(bundle)
    sys.path.insert(0,str(bundle.resolve()))
    from protected_bundle import load_release
    release,identity=load_release(bundle.resolve())
    if (release['commit'],release['tree'])!=(HEAD,TREE): raise ValueError('Wrong fixed version')
    profile=run/'new-isolated-profile'
    assert not profile.exists()
    receipt={'run':run.name,'fixedHead':HEAD,'fixedTree':TREE,'bundleSha256':args.sha256,'releaseReceipt':identity,
             'start':stamp(),'mode':'synthetic' if args.auto else 'physical-owner', 'status':'HOLD','scope':'synthetic data only'}
    server=subprocess.Popen([sys.executable,str(bundle/'launch-trial.py'),'--protected-origin','--serve-only'],
                            stdout=(run/'server.log').open('w'),stderr=subprocess.STDOUT)
    def save_receipt(): (run/'receipt.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2),encoding='utf8')
    def step(page, label, fp):
        data=page.evaluate(READ); data.update(label=label,utc=stamp())
        fp.write(json.dumps(data,ensure_ascii=False)+'\n');fp.flush()
        return data
    try:
        time.sleep(1.5)
        if server.poll() is not None: raise RuntimeError('Server did not start; check port collision')
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(URL+'__memo_verified_release__',timeout=3) as response:
            served=json.load(response)
        if (served.get('commit'),served.get('tree'),served.get('receiptSha256'))!=(HEAD,TREE,identity):
            raise RuntimeError('Served release did not match verified bundle')
        receipt['serverReleaseVerified']=True
        with sync_playwright() as pw:
            def launch():
                c=pw.chromium.launch_persistent_context(str(profile),channel=None if args.auto else 'msedge',
                    headless=args.auto, args=['--no-first-run','--disable-sync','--disable-background-networking',
                    '--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency',
                    '--disable-background-mode','--proxy-server=http://127.0.0.1:48735','--proxy-bypass-list=<-loopback>'],
                    service_workers='block')
                c.route('**/*',lambda route: route.continue_() if route.request.url.startswith(URL) else route.abort())
                c.add_init_script(INIT); page=c.pages[0] if c.pages else c.new_page()
                page.goto(URL,wait_until='domcontentloaded');page.locator('#editor').wait_for(timeout=30000)
                return c,page
            with (run/'trace.jsonl').open('x',encoding='utf8') as fp:
                c,page=launch()
                receipt['browserVersion']=page.evaluate('navigator.userAgent')
                page.locator('#newBtn').click(timeout=30000)
                page.locator('#titleInput').fill('SRL25-GY synthetic')
                page.locator('#editor').fill('開始基準')
                page.wait_for_timeout(1200)
                baseline=step(page,'baseline',fp)
                matches=[n for n in baseline.get('notes',[]) if n['title']=='SRL25-GY synthetic' and n['body']=='開始基準']
                if not baseline.get('ready') or len(matches)!=1:
                    raise RuntimeError('Exactly one baseline not confirmed; stop')
                receipt['baselineSyntheticId']=matches[0]['id'];receipt['baselineRevision']=matches[0]['revision']
                if args.auto:
                    page.locator('#editor').evaluate("""e=>{e.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));e.value='開始基準未確定';e.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));}""")
                    page.wait_for_timeout(900);step(page,'synthetic-compose',fp)
                    page.locator('#editor').evaluate("""e=>{e.value='開始基準';e.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));e.dispatchEvent(new InputEvent('input',{bubbles:true}));}""")
                    page.wait_for_timeout(900);step(page,'synthetic-cancel',fp)
                    page.locator('#editor').fill('開始基準保存確定');page.wait_for_timeout(1200)
                    step(page,'synthetic-commit',fp)
                else:
                    print('合成専用窓で「開始基準」末尾にIME変換を開始、3秒保持、Esc取消、再変換Enter確定、編集削除・合成文字貼付け。')
                    print('試験中は現用窓や個人データに触れないでください。試験終了後、専用窓だけを所有者が閉じてください。')
                    end=time.monotonic()+args.seconds
                    while time.monotonic()<end and not page.is_closed():
                        try: step(page,'observe',fp);page.wait_for_timeout(250)
                        except Error:
                            if not page.is_closed(): raise
                    receipt['ownerWindowClosed']=page.is_closed()
                    if not page.is_closed(): print('時間切れ。自動通常終了に切替。所有者終了とは記録しません。')
                if not page.is_closed(): step(page,'before-close',fp)
                c.close()
                c,page=launch();page.wait_for_timeout(1500);step(page,'after-restart',fp);c.close()
                receipt['status']='OBSERVED_NOT_JUDGED'
                receipt['limitations']=['Read samples are separate DB and mirror snapshots; not atomic.', 'Service worker blocked for observation; offline startup not tested.', 'Automatic events are not physical IME.', 'Notes and mirror only; attachment and saved queue not independently read.', 'Sampling may miss changes between samples; observer opens a separate readonly transaction.', 'Independent reviewer must inspect trace; do not infer PASS.']
    except Exception as e:
        receipt['error']=type(e).__name__+': '+str(e)
        raise
    finally:
        server.terminate()
        try: server.wait(timeout=5)
        except subprocess.TimeoutExpired: server.kill();server.wait()
        receipt['end']=stamp();save_receipt()
        print('Receipt:',run/'receipt.json')
if __name__=='__main__':main()
