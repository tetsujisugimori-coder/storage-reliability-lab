from datetime import datetime
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile
import io
import json
import runpy
import subprocess


HERE = Path(__file__).resolve().parent
REPO = HERE / 'KQ-srl-remote'
DELIVERY = HERE.parent / 'stage31-delivery'
PREFIX = 'research/stage31-kc-kp/'
PARENT = '5513b353092789d9f9da37831ece1624175d45d0'
MAIN = ('4237b93735acb62e7e95934348119612c5188bce', 'c37ae017751e7d4300063402a91a7b3b37c30784')
ORIGINAL = ('94ab0af224c4b30af97d7527f29ef90740eba54c', '9eeb14c6f310ffaeeb7922b7ce0e0d27690aef17')
SUPPLEMENT = ('a39b9a01075f5f6a9e5f9679978cfa6684400cfb', 'd436ec6acb16ec899d0cdb997805211c38eed6da')
ORIGINAL_INTEGRATION = '3d60f73926b0d6302dc05f534e08f1f750671666'
SUPPLEMENT_INTEGRATION = '171fbe519be533191ecf9d2f2416add7f499e0fb'
PRODUCT_TREE = '352d4a24213083357798cb7b8fb9549f58e4d9f0'
PRODUCT_PARENTS = ['238edf8fbab0ea3d59dc89ed38eb3f72cce11115', '89bfd039701fe80eb6af1f3f2b5e80aa01fef66e']
ZIP = 'SRL31-Windows-Check.zip'


def digest(data):
    return sha256(data).hexdigest()


def verify_numbered_archive(files, sums):
    data = files[ZIP][1]
    assert len(files) == 20 and len(data) == 12307
    expected = '710bd7a3a85ba421581b497a43cddb748588635b0ca9118d4166ec6a07381725'
    assert digest(data) == expected
    sums_outer = sums(files['SHA256SUMS.txt'][1])
    assert len(sums_outer) == 19 and set(sums_outer) == files.keys() - {'SHA256SUMS.txt'}
    assert all(digest(files[name][1]) == signature for name, signature in sums_outer.items())
    with ZipFile(io.BytesIO(data)) as archive:
        names = archive.namelist()
        assert len(names) == len(set(names)) == 9 and archive.testzip() is None
        inside = sums(archive.read('KIT-SHA256SUMS.txt'))
        assert len(inside) == 8 and set(inside) == set(names) - {'KIT-SHA256SUMS.txt'}
        assert all(digest(archive.read(name)) == signature for name, signature in inside.items())
        assert all(archive.read(name) == files[name][1] for name in inside)
    return {'bytes': len(data), 'sha256': expected, 'crc': '9/9', 'archiveFilesMatchingPublicGit': '8/8',
            'internalSha256': '8/8', 'externalSha256': '19/19', 'artifactLocation': 'ZIP raw blob in Draft #44'}


def verify_supplement_archive(files, sums):
    data = (DELIVERY / ZIP).read_bytes()
    expected = 'f197f074d3902022356d3a2607a7bf17e2cd1710548512ed2fc0918254dded5f'
    assert len(data) == 84048 and digest(data) == expected
    outer = sums((DELIVERY / 'SHA256SUMS.txt').read_bytes())
    assert len(outer) == 12 and outer[ZIP] == expected
    for name, signature in outer.items():
        item = (DELIVERY / name).read_bytes()
        assert digest(item) == signature
        if name in files:
            assert item == files[name][1]
    with ZipFile(io.BytesIO(data)) as archive:
        paths = archive.namelist()
        assert len(paths) == len(set(paths)) == 49 and archive.testzip() is None
        names = sums(archive.read('KIT-SHA256SUMS.txt'))
        index = json.loads(archive.read('KIT-GIT-OBJECTS.json'))
        assert (index['head'], index['tree']) == SUPPLEMENT
        assert len(names) == 48 and set(names) == set(paths) - {'KIT-SHA256SUMS.txt'}
        assert len(files) == 47 and set(files) == set(index['contents']) == set(names) - {'KIT-GIT-OBJECTS.json'}
        for name, signature in names.items():
            assert digest(archive.read(name)) == signature
        for name, (oid, raw) in files.items():
            assert index['contents'][name] == {'blob': oid, 'sha256': digest(raw)}
            assert archive.read(name) == raw
    release = json.loads((DELIVERY / 'SRL31-Submission-Receipt.json').read_bytes())
    independent = release['independentFinal']
    assert outer[independent['name']] == independent['sha256']
    return {'bytes': len(data), 'sha256': expected, 'crc': '49/49', 'archiveFilesMatchingPublicGit': '47/47',
            'internalSha256': '48/48', 'externalSha256': '12/12',
            'artifactLocation': 'local Windows package; exact public Git sources and artifact SHA in GitHub supplement'}


def verify_integration(first, supplement):
    record = json.loads(first['SRL31-KI-Independent.json'][1].decode('utf-8-sig'))
    separate = json.loads(supplement['review/KI-Independent-Receipt.json'][1])
    implementer = json.loads(supplement['product/KI-Full-Regression.json'][1])
    assert record['commit'] == ORIGINAL_INTEGRATION and record['tree'] == PRODUCT_TREE
    integration = separate['integration']
    assert integration['head'] == SUPPLEMENT_INTEGRATION and integration['tree'] == PRODUCT_TREE
    assert (implementer['commit'], implementer['tree']) == (SUPPLEMENT_INTEGRATION, PRODUCT_TREE)
    assert record['lockFileSha256'] == integration['lockSha256'] == implementer['lockSha256']
    assert record['dependencies'] == integration['lockDependencies'] == implementer['dependencies']
    normal = separate['nodeRuns']
    assert (record['firstTest']['pass'], record['firstTest']['fail']) == (2100, 16)
    assert (normal['first']['counts']['pass'], normal['first']['counts']['fail']) == (2115, 1)
    assert record['rerun']['pass'] == normal['fullRepeat']['counts']['pass'] == 2116
    assert implementer['checks'][-1]['counts']['pass'] == 2116
    assert len({record['firstTest']['sha256'], record['rerun']['sha256'], normal['first']['sha256'],
                normal['fullRepeat']['sha256'], implementer['checks'][-1]['sha256']}) == 5
    return {'tree': PRODUCT_TREE, 'distinctReportedHeads': [ORIGINAL_INTEGRATION, SUPPLEMENT_INTEGRATION],
            'suiteCardinality': 2116, 'distinctSourceTrees': 1,
            'draft44Evidence': {'first': record['firstTest'], 'rerun': record['rerun']},
            'supplementEvidence': {'first': normal['first'], 'rerun': normal['fullRepeat'],
                                   'implementation': implementer['checks'][-1]},
            'testCountsAreNotSummed': True, 'lockSha256': record['lockFileSha256'],
            'rawLogLocations': 'Published summaries and fingerprints; no raw TAP, log, JSONL, or bundle tracked in either stage subtree',
            'originalCommitObject': 'GitHub git commit API returned HTTP 404; comparison uses fixed public receipt',
            'supplementCommitObject': 'GitHub git commit API returned HTTP 404; exact object verified from local synthetic increment bundle'}


def verify_memo():
    repo = HERE / 'KQ-memo-remote'
    cmd = ['git', '-c', f'safe.directory={repo.as_posix()}', '-C', str(repo)]

    def call(*args):
        return subprocess.check_output(cmd + list(args)).decode().splitlines()

    assert call('show', '-s', '--format=%H%n%T', 'independent-main') == list(MAIN)
    assert call('show', '-s', '--format=%H%n%T%n%P', 'independent-ki') == [
        SUPPLEMENT_INTEGRATION, PRODUCT_TREE, ' '.join(PRODUCT_PARENTS),
    ]
    assert call('merge-tree', '--write-tree', 'independent-493', 'independent-494') == [PRODUCT_TREE]
    refs = {}
    for label, ahead in [('491', 69), ('493', 70), ('494', 70)]:
        head, tree, parent = call('show', '-s', '--format=%H%n%T%n%P', 'independent-' + label)
        refs[label] = {'head': head, 'tree': tree, 'parent': parent, 'aheadOfFixedMain': ahead,
                       'behindFixedMain': 0, 'comparisonSource': 'GitHub compare API'}
    assert refs['493']['parent'] == refs['494']['parent'] == refs['491']['head']
    return {'main': {'head': MAIN[0], 'tree': MAIN[1]}, 'drafts': refs,
            'localSupplementRebuiltCleanTree': PRODUCT_TREE}


def main():
    started = datetime.now().astimezone().isoformat()
    helper = runpy.run_path(str(HERE.parent / 'stage30-review/verify-jo.py'))
    helper['blobs'].__globals__.update(REPO=REPO, PREFIX=PREFIX)
    files = {}
    for label, branch, identity in [('original', 'independent-44', ORIGINAL),
                                    ('supplement', 'independent-supplement', SUPPLEMENT)]:
        ref = 'refs/heads/' + branch
        assert helper['git']('show', '-s', '--format=%H%n%T%n%P', ref).decode().splitlines() == [*identity, PARENT]
        helper['blobs'].__globals__.update(REF=ref)
        files[label] = helper['blobs']()
        assert not any(name.endswith(('.tap', '.log', '.jsonl', '.mp4', '.bundle', '.tar')) for name in files[label])
    review = {'schema': 'SRL32-KQ-INDEPENDENT/1', 'reviewer': '/root/review26',
              'environment': 'Galleria / Windows Codex Local; separate fresh GitHub acquisition on the same host',
              'result': 'PASS_PUBLIC_PAIRED_READBACK', 'startedJST': started,
              'originalDraft': {'head': ORIGINAL[0], 'tree': ORIGINAL[1], 'parent': PARENT, 'number': 44},
              'supplement': {'head': SUPPLEMENT[0], 'tree': SUPPLEMENT[1], 'parent': PARENT},
              'originalArchive': verify_numbered_archive(files['original'], helper['sums']),
              'supplementArchive': verify_supplement_archive(files['supplement'], helper['sums']),
              'integrationEvidence': verify_integration(files['original'], files['supplement']),
              'memoDependencies': verify_memo(),
              'approval': {'reviewId': 6381933770, 'researchApprovalItems': '14/14', 'reviewState': 'COMMENTED',
                           'supplementCommentId': 7788408676, 'formalAdoption': 'HOLD'},
              'readOnlyScope': {'stage31PublicFiles': 'verified', 'ownerOnlyRawArtifacts': 'no direct access',
                                'privateAggregateClaims': 'reported and acknowledged; no duplicate counting',
                                'windowsAcceptanceA': 'HOLD', 'currentCutover': 'HOLD', 'dailyUse': 'HOLD',
                                'actionsObservedOnOriginalAndSupplement': [0, 0], 'checkRunsObserved': [0, 0]}}
    review['finishedJST'] = datetime.now().astimezone().isoformat()
    with (HERE / 'KQ-Independent-Receipt.json').open('x', encoding='utf-8', newline='\n') as output:
        json.dump(review, output, ensure_ascii=False, indent=2)
        output.write('\n')
    print('KQ public paired archives PASS: original CRC9/9 Git8/8 and supplement CRC49/49 Git47/47')


if __name__ == '__main__':
    main()
