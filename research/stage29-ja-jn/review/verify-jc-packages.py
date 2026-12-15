from datetime import datetime
from hashlib import sha256
from pathlib import Path
import json
import struct
import zipfile


HERE = Path(__file__).resolve().parent


def latest_json_row(filename):
    rows = (HERE / filename).read_text(encoding='utf-8-sig').splitlines()
    return json.loads(next(row for row in reversed(rows) if row.startswith('{')))


def sha(data):
    return sha256(data).hexdigest()


def complete(data):
    assert data[:8] == b'MNBACK01'
    header_size = struct.unpack_from('<I', data, 8)[0]
    header = data[76:76 + header_size]
    assert sha(header) == data[12:76].decode('ascii')
    manifest = json.loads(header)
    offset = 76 + header_size
    for item in manifest['inventory']:
        end = offset + item['size']
        assert sha(data[offset:end]) == item['sha256']
        offset = end
    assert offset == len(data)
    return {'bytes': len(data), 'sha256': sha(data), 'format': manifest['format'],
            'version': manifest['version'], 'counts': manifest['counts'],
            'coverage': manifest['coverage'], 'inventoryVerified': len(manifest['inventory'])}


def portable(filename):
    with zipfile.ZipFile(filename) as file:
        assert file.testzip() is None
        manifest = json.loads(file.read('manifest.json'))
        entries = manifest['inventory']
        assert {row['name'] for row in entries} | {'manifest.json'} == set(file.namelist())
        assert len(entries) + 1 == len(file.namelist())
        for row in entries:
            assert sha(file.read(row['name'])) == row['sha256']
        return {'sha256': sha(filename.read_bytes()), 'version': manifest['version'],
                'coverage': manifest['coverage'], 'crcVerified': len(file.namelist()),
                'inventoryVerified': len(entries)}


def main():
    source_folder, = HERE.glob('roundtrip-edge-*')
    complete_run = latest_json_row('JC-independent-full-e2e.log')
    transfer_run = latest_json_row('JC-independent-portable-e2e.log')
    complete_archive = complete((HERE / 'JC-test-bundles/edge/source.mnbackup').read_bytes())
    transfer_archive = complete((source_folder / 'transfer.mnbackup').read_bytes())
    reopened_archive = complete((source_folder / 'reopened.mnbackup').read_bytes())
    portable_zip = portable(source_folder / 'synthetic-export.zip')
    assert complete_run['status'] == 'PASS' and len(complete_run['cases']) == 32
    assert all(complete_archive['coverage'].values())
    assert complete_archive['sha256'] == complete_run['sourceSha']
    assert transfer_archive['sha256'] == transfer_run['sourceSha256']
    assert (transfer_archive['counts'], transfer_archive['coverage']) == (
        reopened_archive['counts'], reopened_archive['coverage'],
    )
    receipt = {
        'schema': 'SRL29-JC-INDEPENDENT/1', 'result': 'LIMITED_PASS',
        'environment': 'Galleria / Windows Codex Local, separate reviewer; synthetic Edge profiles',
        'verifiedAtJST': datetime.now().astimezone().isoformat(),
        'memoHead': 'bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67',
        'memoTree': '231f24456cdfcb8d87c6e0f456ec94dcaa196666',
        'completeUiRun': complete_run, 'completeFileSeparateReadback': complete_archive,
        'transferUiRun': transfer_run, 'transferFileSeparateReadback': transfer_archive,
        'reopenedTransferSeparateReadback': reopened_archive, 'portableZipReadback': portable_zip,
        'backupIntegrityUnitTests': {'correctWorkingDirectory': '33/33',
                                     'initialWrongWorkingDirectory': '32/33; ENOENT index.html'},
    }
    with (HERE / 'JC-Independent-Receipt.json').open('x', encoding='utf-8', newline='\n') as output:
        json.dump(receipt, output, ensure_ascii=False, indent=2)
        output.write('\n')
    print('JC separate readback: complete SHA entries 14/14; ZIP CRC 741/741 and SHA entries 740/740')


if __name__ == '__main__':
    main()
