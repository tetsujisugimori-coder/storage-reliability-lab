"""New synthetic fault contrast; no product profiles, originals, or network."""
import base64
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

FIXED = Path(__file__).resolve().parent.parent / 'stage34-staged-rescue'
sys.path.insert(0, str(FIXED))
from fixtures import create_workspace
from rescue import Workshop


class RescueInterruptTest(unittest.TestCase):
    def test_interrupted_second_candidate_preserves_first_and_canonical(self):
        with tempfile.TemporaryDirectory(prefix='srl38-interrupted-') as temp:
            root = Path(temp) / 'workspace'
            create_workspace(root)
            before = Workshop(root).check_canonical()
            candidates = Workshop(root).inspect('conflict')['candidates']
            self.assertEqual(len(candidates), 2)
            first = Workshop(root).rescue('conflict', candidates[0]['key'])
            original_output = Workshop(root).outputs()
            code = ('import sys; sys.path.insert(0,sys.argv[1]); from rescue import Workshop; '
                    'Workshop(sys.argv[2]).rescue("conflict",sys.argv[3],interrupt=True)')
            child = subprocess.run([sys.executable, '-B', '-c', code, str(FIXED), str(root), candidates[1]['key']],
                                   capture_output=True, timeout=30, check=False)
            self.assertEqual(child.returncode, 74)
            self.assertEqual(Workshop(root).outputs(), original_output)
            self.assertEqual(Workshop(root).check_canonical(), before)
            second = Workshop(root).rescue('conflict', candidates[1]['key'])
            self.assertNotEqual(first['id'], second['id'])
            self.assertEqual(Workshop(root).rescue('conflict', candidates[1]['key']), {'id': second['id'], 'new': False})
            rows = {row['origin']['sha256']: row for row in Workshop(root).outputs()}
            self.assertEqual(len(rows), 2)
            for candidate in candidates:
                row = rows[candidate['origin']['sha256']]
                asset, = row['attachments']
                source, = candidate['attachments']
                self.assertEqual(base64.b64decode(asset['base64']), source['data'])
                self.assertEqual(row['body'].replace(asset['id'], source['id']), candidate['body'])
            self.assertEqual(Workshop(root).check_canonical(), before)
            deleted = next(c for c in Workshop(root).inspect('standard-zip')['candidates']
                           if c['origin']['id'] == 'bb-deleted')
            with self.assertRaises(ValueError):
                Workshop(root).rescue('standard-zip', deleted['key'])
            self.assertEqual(Workshop(root).check_canonical(), before)


if __name__ == '__main__':
    unittest.main(verbosity=2)
