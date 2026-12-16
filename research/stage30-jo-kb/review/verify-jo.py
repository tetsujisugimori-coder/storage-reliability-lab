from datetime import datetime
from hashlib import sha256
from pathlib import Path
import json
import subprocess
import sys
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parent
REPO = ROOT / 'JO-remote'
DELIVERY = ROOT.parent / 'stage29-delivery'
REPLAY = ROOT / 'JO-replay'
HEAD = '971bdad05c9d2ab99dc0bb64c21c44959b438b61'
TREE = 'c8612754434f3f0dd52a8f969851c3f7dc72f14a'
PARENT = '223e4aaf823e3e7f9e5dffef9faf28707f7bae11'
KIT_SHA = 'd0cb48b26a211ae6fa7e8dd70c93ec88fd851e22dbd0bd22c0f06772cf8455bc'
PATCH_SHA = '823ee856b091b434b80d7067c738dd2c9be29c80a38b3af9f817ef95ab7597ff'
PREFIX = 'research/stage29-ja-jn/'
REF = 'refs/heads/independent-jo'


def digest(data):
    return sha256(data).hexdigest()


def git(*args, stdin=None):
    return subprocess.run(
        ['git', '-c', f'safe.directory={REPO.as_posix()}', '-C', str(REPO), *args],
        input=stdin, capture_output=True, check=True,
    ).stdout


def sums(text):
    rows = [line.split('  ', 1) for line in text.decode('utf-8').splitlines()]
    result = {name: fingerprint for fingerprint, name in rows}
    assert len(result) == len(rows)
    return result


def blobs():
    files = {}
    for row in git('ls-tree', '-r', '-z', REF, PREFIX).decode().split('\0'):
        if not row:
            continue
        fields, name = row.split('\t')
        mode, kind, object_id = fields.split()
        assert kind == 'blob' and mode in {'100644', '100755'}
        assert name.startswith(PREFIX)
        name = name.removeprefix(PREFIX)
        if name != '.gitattributes':
            files[name] = object_id
    data = git('cat-file', '--batch', stdin=('\n'.join(files.values()) + '\n').encode())
    contents = {}
    cursor = 0
    for name, oid in files.items():
        start = data.index(b'\n', cursor) + 1
        read_oid, kind, size = data[cursor:start].decode().split()
        assert (read_oid, kind) == (oid, 'blob')
        cursor = start + int(size) + 1
        assert data[cursor - 1:cursor] == b'\n'
        contents[name] = (oid, data[start:cursor - 1])
    assert cursor == len(data)
    return contents


def verify_kit(files):
    delivery_sums = sums((DELIVERY / 'SHA256SUMS.txt').read_bytes())
    assert len(delivery_sums) == 13
    for name, value in delivery_sums.items():
        assert digest((DELIVERY / name).read_bytes()) == value, name
        if name in files:
            assert (DELIVERY / name).read_bytes() == files[name][1], name
    kit_name = 'SRL29-Windows-Check.zip'
    archive = DELIVERY / kit_name
    assert archive.stat().st_size == 170034 and delivery_sums[kit_name] == KIT_SHA
    with ZipFile(archive) as kit:
        paths = kit.namelist()
        assert len(paths) == len(set(paths)) == 71 and kit.testzip() is None
        sha_list = sums(kit.read('KIT-SHA256SUMS.txt'))
        assert len(sha_list) == 70 and set(sha_list) == set(paths) - {'KIT-SHA256SUMS.txt'}
        assert all(digest(kit.read(name)) == fingerprint for name, fingerprint in sha_list.items())
        manifest = json.loads(kit.read('KIT-GIT-OBJECTS.json'))
        assert (manifest['head'], manifest['tree']) == (HEAD, TREE)
        assert len(files) == 69 and set(files) == set(sha_list) - {'KIT-GIT-OBJECTS.json'}
        assert set(files) == set(manifest['contents'])
        for name, (oid, payload) in files.items():
            assert manifest['contents'][name] == {'blob': oid, 'sha256': digest(payload)}
            assert payload == kit.read(name), name
    return delivery_sums


def verify_prior(files, delivery_sums):
    receipt = json.loads((DELIVERY / 'SRL29-Submission-Receipt.json').read_bytes())
    draft = receipt['researchDraft']
    assert (draft['head'], draft['tree'], draft['parent']) == (HEAD, TREE, PARENT)
    assert (draft['number'], draft['draft'], draft['state']) == (42, True, 'open')
    for field in ['independentRescueReceipt', 'independentFinal']:
        linked = receipt[field]
        assert delivery_sums[linked['name']] == linked['sha256']
    assert digest(files['product/portable-rescue-fix.patch'][1]) == PATCH_SHA
    results = {}
    for supplier, folder, filename_start in [('implementation', 'product', 'JI-'),
                                              ('independent', 'review', 'JI-independent-')]:
        for mode in ['fixed', 'candidate']:
            name = f'{folder}/{filename_start}{mode}-final.json'
            raw = json.loads(files[name][1])
            cases = raw['checks']
            assert len(cases) == 8 and all(row['status'] == 'PASS' for row in cases)
            assert cases[1]['evidence']['saveStoresUnchanged']
            assert cases[5]['evidence']['noNormalRestoreWrites']
            rescue = cases[6]['evidence']
            if mode == 'fixed':
                assert rescue['recoveryOutcome'] == 'FAIL_FIXED_PRODUCT'
                assert rescue['checkpointDisabled'] and rescue['confirmationDisabled']
            else:
                assert rescue['rescueId'] != rescue['sourceId'] and rescue['bodyAndReferenceMatched']
            results[f'{supplier}:{mode}'] = {'harness': '8/8', 'receiptSha256': digest(files[name][1]),
                                             'selectedRescue': 'FAIL' if mode == 'fixed' else 'LIMITED_PASS'}
    return results


def audit_from_remote(files):
    REPLAY.mkdir()
    paths = ['audit_zip.py', 'audit-synthetic-inputs/before.zip', 'audit-synthetic-inputs/after.zip',
             'product/portable-rescue-fix.patch', 'product/portable-rescue-overlay.js',
             'product/portable-check.cjs']
    for name in paths:
        target = REPLAY / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(files[name][1])
    raw = subprocess.run([sys.executable, '-B', paths[0], paths[2], '--previous', paths[1]],
                         cwd=REPLAY, capture_output=True, check=True).stdout
    audit = json.loads(raw)
    assert (audit['integrity'], audit['crcChecked'], audit['inventoryVerified']) == ('PASS', 9, 8)
    assert audit['latest'] == 'UNKNOWN' and audit['recoverable'] == 'NOT_TESTED'
    assert audit['comparison']['notes']['changed'] == 1 and audit['comparison']['attachments']['unchanged'] == 1
    (REPLAY / 'JO-audit-remote-rerun.json').write_bytes(raw)
    return audit


def main():
    started = datetime.now().astimezone().isoformat()
    assert git('show', '-s', '--format=%H%n%T%n%P', REF).decode().splitlines() == [HEAD, TREE, PARENT]
    files = blobs()
    delivery_sums = verify_kit(files)
    prior = verify_prior(files, delivery_sums)
    audit = audit_from_remote(files)
    receipt = {
        'schema': 'SRL30-JO-INDEPENDENT/1', 'result': 'PASS', 'reviewer': '/root/review26',
        'environment': 'Galleria / Windows Codex Local; new acquisition on the same host',
        'startedJST': started, 'finishedJST': datetime.now().astimezone().isoformat(),
        'head': HEAD, 'tree': TREE, 'parent': PARENT,
        'source': 'https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/42',
        'ownerApproval': 'https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/42#issuecomment-7767357204',
        'package': {'bytes': 170034, 'sha256': KIT_SHA, 'crc': '71/71', 'gitRawBlobs': '69/69',
                    'internalManifest': '70/70', 'externalManifest': '13/13'},
        'priorEvidenceReadback': prior, 'portableRescuePatchSha256': PATCH_SHA,
        'auditRerunFromRemoteGitBlobs': audit,
    }
    with (ROOT / 'JO-Independent-Receipt.json').open('x', encoding='utf-8', newline='\n') as output:
        json.dump(receipt, output, ensure_ascii=False, indent=2)
        output.write('\n')
    print('JO PASS: ZIP CRC 71/71, raw Git 69/69, internal SHA 70/70, external SHA 13/13; remote audit PASS')


if __name__ == '__main__':
    main()
