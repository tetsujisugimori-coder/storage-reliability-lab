from datetime import datetime
from hashlib import sha256
from pathlib import Path
import json
import subprocess
import zipfile


HERE = Path(__file__).resolve().parent
DELIVERY = HERE.parent / 'stage28-delivery'
REPO = HERE / 'JA-fresh'
REF = 'refs/heads/independent-ja'
PREFIX = 'research/stage28-im-iz/'
HEAD = '223e4aaf823e3e7f9e5dffef9faf28707f7bae11'
TREE = '1abdc49a1193b68dc1f3799a78b8952d29f6d42e'
PARENT = '796e73346af9f37821eec52811cff46924d151de'
ZIP_SHA = '3438dd2be0fa908141c70d2c587410c42602fde96e7da807caa8496091221c97'


def git(*args, stdin=None):
    return subprocess.run(
        ['git', '-c', f'safe.directory={REPO.as_posix()}', '-C', str(REPO), *args],
        input=stdin, capture_output=True, check=True,
    ).stdout


def digest(data):
    return sha256(data).hexdigest()


def parse_manifest(data):
    rows = [line.split('  ', 1) for line in data.decode('utf-8').splitlines()]
    manifest = {name: signature for signature, name in rows}
    assert len(manifest) == len(rows), 'duplicate manifest names'
    return manifest


def read_raw_objects(names):
    addresses = [f'{REF}:{PREFIX}{name}' for name in names]
    ids = git('rev-parse', *addresses).decode('ascii').splitlines()
    assert len(ids) == len(names)
    raw = git('cat-file', '--batch', stdin=('\n'.join(ids) + '\n').encode('ascii'))
    offset = 0
    result = {}
    for name, expected in zip(names, ids, strict=True):
        end = raw.index(b'\n', offset)
        object_id, kind, byte_count = raw[offset:end].decode('ascii').split()
        assert (object_id, kind) == (expected, 'blob'), name
        offset = end + 1 + int(byte_count)
        assert raw[offset:offset + 1] == b'\n', name
        result[name] = (object_id, raw[end + 1:offset])
        offset += 1
    assert offset == len(raw)
    return result


def main():
    started = datetime.now().astimezone().isoformat()
    head, tree, parent = git('show', '-s', '--format=%H%n%T%n%P', REF).decode().splitlines()
    assert (head, tree, parent) == (HEAD, TREE, PARENT)
    kit = DELIVERY / 'SRL28-Windows-Check.zip'
    assert digest(kit.read_bytes()) == ZIP_SHA
    external = parse_manifest((DELIVERY / 'SHA256SUMS.txt').read_bytes())
    assert len(external) == 11
    for name, signature in external.items():
        assert digest((DELIVERY / name).read_bytes()) == signature, name
    with zipfile.ZipFile(kit) as archive:
        names = archive.namelist()
        assert len(names) == len(set(names)) == 52 and archive.testzip() is None
        manifest = parse_manifest(archive.read('KIT-SHA256SUMS.txt'))
        assert len(manifest) == 51 and set(manifest) == set(names) - {'KIT-SHA256SUMS.txt'}
        for name, signature in manifest.items():
            assert digest(archive.read(name)) == signature, name
        mapping = json.loads(archive.read('KIT-GIT-OBJECTS.json'))
        assert (mapping['head'], mapping['tree']) == (head, tree)
        assert len(mapping['contents']) == 50
        assert set(mapping['contents']) == set(manifest) - {'KIT-GIT-OBJECTS.json'}
        objects = read_raw_objects(list(mapping['contents']))
        for name, (object_id, data) in objects.items():
            expected = mapping['contents'][name]
            assert (object_id, digest(data)) == (expected['blob'], expected['sha256']), name
            assert data == archive.read(name), name
        delivered_git_files = set(external) & objects.keys()
        for name in delivered_git_files:
            assert (DELIVERY / name).read_bytes() == objects[name][1], name
        review_names = {'SRL28-Independent-Review.md', 'SRL28-Restoration-Gate.md'}
        assert review_names <= delivered_git_files
    submission = json.loads((DELIVERY / 'SRL28-Submission-Receipt.json').read_bytes())
    official = submission['researchDraft']
    assert (official['number'], official['draft'], official['state']) == (41, True, 'open')
    assert (official['head'], official['tree'], official['parent'], official['base']) == (head, tree, parent, parent)
    recorded_kit = submission['windowsKit']
    assert (recorded_kit['sha256'], recorded_kit['bytes'], recorded_kit['crcCount'],
            recorded_kit['manifestCount'], recorded_kit['gitBlobByteMatches']) == (
        ZIP_SHA, kit.stat().st_size, len(names), len(manifest), len(objects)
    )
    prior = submission['independentRemoteVerification']
    assert external[prior['name']] == prior['sha256']
    assert submission['priorPhysicalImeAddendum']['id'] == 7748560672
    assert submission['gates'] == {
        'release': 'PARTIAL', 'windowsAcceptanceA': 'HOLD', 'liveSwitch': 'HOLD',
        'dailyUse': 'HOLD', 'formalCI': 'HOLD',
    }
    receipt = {
        'schema': 'SRL29-JA-INDEPENDENT/1', 'result': 'PASS', 'reviewer': '/root/review26',
        'environment': 'Galleria / Windows Codex Local; separate reviewer and fresh local Git repository',
        'startedJST': started, 'finishedJST': datetime.now().astimezone().isoformat(),
        'acquisition': 'Fresh GitHub fetch on the same host; no reused local Git objects',
        'source': official['url'], 'branch': official['branch'],
        'head': head, 'tree': tree, 'parent': parent,
        'zip': {'bytes': kit.stat().st_size, 'sha256': ZIP_SHA, 'crc': '52/52',
                'internalManifest': '51/51', 'rawGitBlobs': '50/50'},
        'externalManifest': {'matched': '11/11', 'entries': external},
        'deliveredByteForByteAgainstGit': sorted(delivered_git_files),
        'submissionReceipt': {'metadata': 'PASS', 'priorIndependentReceiptHash': 'PASS'},
        'githubCommentsRead': {'stage29Priority': 7750607936, 'stage28Approval': 7750671357,
                               'priorImeAddendum': 7748560672},
        'priorGates': submission['gates'],
    }
    with (HERE / 'JA-Independent-Receipt.json').open('x', encoding='utf-8', newline='\n') as output:
        json.dump(receipt, output, ensure_ascii=False, indent=2)
        output.write('\n')
    print('JA PASS; ZIP 52/52 CRC, manifest 51/51, raw Git bytes 50/50; external hashes 11/11')


if __name__ == '__main__':
    main()
