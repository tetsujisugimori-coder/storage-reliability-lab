from datetime import datetime
from hashlib import sha256
from pathlib import Path
import json
import runpy
import subprocess
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parent
REPO = ROOT / 'KC-remote'
DELIVERY = ROOT.parent / 'stage30-delivery'
WORK = ROOT / 'KC-remote-replay'
HEAD = '5513b353092789d9f9da37831ece1624175d45d0'
TREE = '4b3ebb4b94acb2dd33d2511b176d76c980048cb8'
PARENT = '971bdad05c9d2ab99dc0bb64c21c44959b438b61'
ZIP_SHA = '43298dcb2997ee6a919ab1d587b8f30b40bc68c66457671e9d5592a8e0b71a94'
REF = 'refs/heads/independent-kc'
PREFIX = 'research/stage30-jo-kb/'


def sha(data):
    return sha256(data).hexdigest()


def git_memo_refs():
    repository = ROOT / 'KI-memo-remote'
    git = ['git', '-c', f'safe.directory={repository.as_posix()}', '-C', str(repository)]
    expected = {
        '491': ('bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67', '231f24456cdfcb8d87c6e0f456ec94dcaa196666',
                '80ac372cbdf94614fe192b6c5eccfa8fb8520e23'),
        '493': ('238edf8fbab0ea3d59dc89ed38eb3f72cce11115', 'd9cdbf4285697f4083b69ba73b9d346089a3b4ad',
                'bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67'),
        '494': ('89bfd039701fe80eb6af1f3f2b5e80aa01fef66e', 'b1730e7b44726f1b12444ddb217519f35fbf573b',
                'bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67'),
    }
    for number, row in expected.items():
        actual = subprocess.check_output(git + ['show', '-s', '--format=%H%n%T%n%P', f'independent-{number}'])
        assert tuple(actual.decode().splitlines()) == row
    return {number: dict(zip(('head', 'tree', 'parent'), row, strict=True))
            for number, row in expected.items()}


def replay_migration(files):
    WORK.mkdir()
    for name in ['migration-check.cjs', 'migration-controls.cjs',
                 *(name for name in files if name.startswith('migration-fixtures/'))]:
        target = WORK / name
        target.parent.mkdir(exist_ok=True)
        target.write_bytes(files[name][1])
    product = ROOT.parent / 'stage24-product/owner-restart-assets'
    raw = subprocess.run(['node', 'migration-controls.cjs', str(product), 'migration-fixtures',
                          'migration-fixtures/transfer.mnbackup'], cwd=WORK, check=True, capture_output=True).stdout
    result = json.loads(raw)
    assert result['passed'] == len(result['cases']) == 9
    assert all(row['outcome'] == 'PASS' for row in result['cases'])
    (WORK / 'KC-migration-remote-rerun.json').write_bytes(raw)
    return {'count': '9/9', 'rawSha256': sha(raw), 'latest': 'UNKNOWN', 'restore': 'NOT_TESTED'}


def main():
    started = datetime.now().astimezone().isoformat()
    helper = runpy.run_path(str(ROOT.parent / 'stage30-review/verify-jo.py'))
    helper['blobs'].__globals__.update(REPO=REPO, REF=REF, PREFIX=PREFIX)
    assert helper['git']('show', '-s', '--format=%H%n%T%n%P', REF).decode().splitlines() == [HEAD, TREE, PARENT]
    files = helper['blobs']()
    external = helper['sums']((DELIVERY / 'SHA256SUMS.txt').read_bytes())
    assert len(external) == 13
    for name, digest in external.items():
        data = (DELIVERY / name).read_bytes()
        assert sha(data) == digest, name
        if name in files:
            assert data == files[name][1], name
    kit = DELIVERY / 'SRL30-Windows-Check.zip'
    assert kit.stat().st_size == 116925 and external[kit.name] == ZIP_SHA
    with ZipFile(kit) as archive:
        paths = archive.namelist()
        assert len(paths) == len(set(paths)) == 60 and archive.testzip() is None
        names = helper['sums'](archive.read('KIT-SHA256SUMS.txt'))
        index = json.loads(archive.read('KIT-GIT-OBJECTS.json'))
        assert (index['head'], index['tree']) == (HEAD, TREE)
        assert len(names) == 59 and set(names) == set(paths) - {'KIT-SHA256SUMS.txt'}
        assert len(files) == 58 and set(files) == set(index['contents']) == set(names) - {'KIT-GIT-OBJECTS.json'}
        for name, signature in names.items():
            assert sha(archive.read(name)) == signature, name
        for name, (oid, data) in files.items():
            assert index['contents'][name] == {'blob': oid, 'sha256': sha(data)}, name
            assert archive.read(name) == data, name
    release = json.loads((DELIVERY / 'SRL30-Submission-Receipt.json').read_bytes())
    pr = release['researchDraft']
    assert (pr['head'], pr['tree'], pr['parent'], pr['number']) == (HEAD, TREE, PARENT, 43)
    assert external[release['independentFinal']['name']] == release['independentFinal']['sha256']
    result = {
        'schema': 'SRL31-KC-INDEPENDENT/1', 'result': 'PASS', 'reviewer': '/root/review26',
        'environment': 'Galleria / Windows Codex Local; same-host separate repository and reviewer',
        'startedJST': started, 'finishedJST': datetime.now().astimezone().isoformat(),
        'fixedDraft': {'head': HEAD, 'tree': TREE, 'parent': PARENT, 'draft': True, 'status': 'OPEN',
                       'url': 'https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/43'},
        'windowsKit': {'sha256': ZIP_SHA, 'bytes': 116925, 'crc': '60/60', 'rawGitBlobs': '58/58',
                       'internalSha256': '59/59', 'externalSha256': '13/13'},
        'migrationRemoteReplay': replay_migration(files), 'memoFixedRefs': git_memo_refs(),
        'approval': {'id': 7787658442, 'publishedItems': 13, 'liveExecutionRequiresSeparateApproval': True,
                     'source': 'https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/43#issuecomment-7787658442'},
        'ownerOnly0656': {'source': 'public owner approval reports prior private local review',
                          'initialLocalExport': 'REPORTED_LIMITED_PASS', 'independentRawAcquisition': 'NOT_TESTED',
                          'productionCurrentness': 'UNKNOWN', 'independentCustody': 'HOLD',
                          'fullIsolatedRestore': 'HOLD', 'cutover': 'HOLD'},
    }
    with (ROOT / 'KC-Independent-Receipt.json').open('x', encoding='utf-8', newline='\n') as output:
        json.dump(result, output, ensure_ascii=False, indent=2)
        output.write('\n')
    print('KC CRC60/60, Git raw58/58, inner SHA59/59, outer SHA13/13; remote synthetic migration9/9')


if __name__ == '__main__':
    main()
