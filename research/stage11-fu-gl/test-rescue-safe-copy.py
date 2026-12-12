"""Synthetic tests. Creates only a new temporary directory, never uses the user's files."""
import json, os, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
from importlib.machinery import SourceFileLoader
from importlib.util import spec_from_loader,module_from_spec
loader=SourceFileLoader('rescue11',str(Path(__file__).with_name('rescue-safe-copy.py')))
spec=spec_from_loader(loader.name,loader);m=module_from_spec(spec);loader.exec_module(m)
def packet(b=b'fixture'):
    return json.dumps({'type':'SRL11-RECOVERY-NOT-COMMIT','latestness':'UNKNOWN','entries':[{'metadata':{'bytes':len(b),'rawSha256':m.sha(b),'latestness':'UNKNOWN'},'rawHex':b.hex()}]}).encode()
class Safety(unittest.TestCase):
    def test_valid_empty(self):self.assertEqual(m.verify(packet(b'')),1)
    def test_valid_regular(self):self.assertEqual(m.verify(packet()),1)
    def test_truncation(self):
        with self.assertRaises(ValueError):m.verify(packet()[:-1])
    def test_duplicate(self):
        with self.assertRaises(ValueError):m.verify(packet().replace(b'"entries":',b'"entries": [], "entries":'))
    def test_modified(self):
        with self.assertRaises(ValueError):m.verify(packet().replace(b'66697874757265',b'00697874757265'))
    def test_atomic_new_file_and_no_replace(self):
        with tempfile.TemporaryDirectory() as base:
            p=Path(base)/'out.json';m.copy_exclusive(packet(),p);self.assertEqual(p.read_bytes(),packet())
            with self.assertRaises(FileExistsError):m.copy_exclusive(packet(b'collision'),p)
            self.assertEqual(p.read_bytes(),packet());self.assertEqual(len(list(Path(base).iterdir())),1)
    def test_no_hard_link_support(self):
        with tempfile.TemporaryDirectory() as base:
            p=Path(base)/'out.json'
            with patch.object(m.os,'link',side_effect=OSError('not supported')),self.assertRaises(OSError):m.copy_exclusive(packet(),p)
            self.assertFalse(p.exists())
    def test_prior_to_publication_failure(self):
        with tempfile.TemporaryDirectory() as base:
            p=Path(base)/'out.json'
            with patch.object(m.os,'fsync',side_effect=OSError('interrupted')),self.assertRaises(OSError):m.copy_exclusive(packet(),p)
            self.assertFalse(p.exists());self.assertEqual(len(list(Path(base).glob('*.partial'))),1)
    def test_nonregular(self):
        with tempfile.TemporaryDirectory() as base:
            with self.assertRaises((ValueError,OSError)):m.read(Path(base))
    def test_fifo(self):
        if not hasattr(os,'mkfifo'):self.skipTest('FIFO not available')
        with tempfile.TemporaryDirectory() as base:
            p=Path(base)/'f';os.mkfifo(p)
            with self.assertRaisesRegex(ValueError,'regular file'):m.read(p)
if __name__=='__main__':unittest.main(verbosity=2)
