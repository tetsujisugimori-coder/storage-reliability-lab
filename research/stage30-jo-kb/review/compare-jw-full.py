from collections import Counter
from datetime import datetime
from hashlib import sha256
from pathlib import Path
import json
import re


ROOT = Path(__file__).resolve().parent
PATTERN = re.compile(r'^ *(ok|not ok) [0-9]+ - (.+)$', re.M)
LOCK = 'eab9ef2f7a5400e3e91e1016a86faa9484eca4c7b060b7bb938e7812f110e06d'


def verify(mode):
    stage = ROOT / f'JW-independent-full-{mode}'
    receipt = json.loads((stage / 'receipt.json').read_bytes())
    install, run = receipt['checks']
    assert receipt['lockSha256'] == LOCK and install['exit'] == 0
    assert receipt['status'] == 'PARTIAL' and run['exit'] == 1
    raw = (stage / 'regression.tap').read_bytes()
    assert sha256(raw).hexdigest() == run['sha256']
    labels = Counter(PATTERN.findall(raw.decode('utf-8')))
    assert len(run['failureLabels']) == 2 and run['counts']['fail'] == 2
    assert sum(labels.values()) == run['counts']['tests']
    assert sum(count for (status, _), count in labels.items() if status == 'ok') == run['counts']['pass']
    assert all(run['counts'][key] == 0 for key in ['cancelled', 'skipped', 'todo'])
    return receipt, run, labels


def main():
    base, baseline_check, base_labels = verify('stock')
    patch, candidate_check, patch_labels = verify('candidate')
    assert base['dependencies'] == patch['dependencies']
    assert baseline_check['failureLabels'] == candidate_check['failureLabels']
    assert not (base_labels - patch_labels)
    added = list((patch_labels - base_labels).elements())
    assert added == [('ok', 'ZIPから読み取る原稿は省略された任意メタデータを持たない')]
    assert [baseline_check['counts']['pass'], candidate_check['counts']['pass']] == [2113, 2114]
    assert [baseline_check['counts']['tests'], candidate_check['counts']['tests']] == [2115, 2116]
    summary = {
        'schema': 'SRL30-JW-FULL-INDEPENDENT/1', 'reviewer': '/root/review26', 'status': 'PARTIAL',
        'host': 'Galleria / Windows Codex Local; separate source, npm cache and test runs on the same host',
        'recordedJST': datetime.now().astimezone().isoformat(), 'lockSha256': LOCK,
        'node': base['node'], 'npm': base['npm'], 'dependencies': base['dependencies'],
        'base': {'fixedHead': base['commit'], 'tree': base['tree'], 'result': baseline_check},
        'candidate': {'fixedHead': patch['commit'], 'tree': patch['tree'], 'result': candidate_check},
        'outcomeLabelsRemoved': 0, 'outcomeLabelsAdded': [{'status': 'PASS', 'name': added[0][1]}],
        'runnerLabel': 'The frozen harness embeds its author label. The actual separate runner is stated here.',
    }
    with (ROOT / 'JW-Full-Independent-Receipt.json').open('x', encoding='utf-8', newline='\n') as output:
        json.dump(summary, output, ensure_ascii=False, indent=2)
        output.write('\n')
    print('Independent full comparison: stock 2113/2115, candidate 2114/2116, same 2 failures and 1 added passing test')


if __name__ == '__main__':
    main()
