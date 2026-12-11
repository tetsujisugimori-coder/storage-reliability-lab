#!/usr/bin/env python3
"""Synthetic SQLite recovery probe. Creates and deletes only its own temp directory."""
import json, os, platform, sqlite3, subprocess, sys, tempfile, time

def main():
    out={'timestamp_utc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'platform':platform.platform(),'python':sys.version,'sqlite':sqlite3.sqlite_version,'filesystem':'UNKNOWN: record manually','medium':'UNKNOWN: record manually','cache':'UNKNOWN','tests':[]}
    with tempfile.TemporaryDirectory(prefix='storage-lab-synthetic-') as d:
        path=os.path.join(d,'probe.db')
        for mode in ('DELETE','WAL'):
            c=sqlite3.connect(path,timeout=0.1)
            actual=c.execute('pragma journal_mode='+mode).fetchone()[0]
            c.execute('pragma synchronous=FULL')
            sync=c.execute('pragma synchronous').fetchone()[0]
            c.execute('create table if not exists items (value text)')
            c.execute('delete from items'); c.execute("insert into items values ('committed')"); c.commit()
            # Kill child after SQL write but before COMMIT; this is process termination, not power failure.
            code="import sqlite3,sys,time; c=sqlite3.connect(sys.argv[1]); c.execute('begin immediate'); c.execute(\"update items set value='uncommitted'\"); print('READY',flush=True); time.sleep(60)"
            p=subprocess.Popen([sys.executable,'-c',code,path],stdout=subprocess.PIPE,text=True)
            ready=p.stdout.readline().strip()
            try:
                try:
                    c.execute('begin immediate'); locked=False; c.rollback()
                except sqlite3.OperationalError as e:
                    locked='locked' in str(e).lower()
            finally:
                p.kill(); p.wait(); p.stdout.close()
            value=c.execute('select value from items').fetchone()[0]
            integrity=c.execute('pragma integrity_check').fetchone()[0]
            out['tests'].append({'mode_requested':mode,'mode_actual':actual,'synchronous':sync,'child_ready':ready=='READY','concurrent_writer_locked':locked,'after_kill_value':value,'integrity_check':integrity,'pass':ready=='READY' and locked and value=='committed' and integrity=='ok'})
            c.close()
    print(json.dumps(out,ensure_ascii=False,indent=2))
    return 0 if all(t['pass'] for t in out['tests']) else 1
if __name__=='__main__': sys.exit(main())
