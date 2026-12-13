"""Format versions (#50): the registry, the validator and the stored documents agree.

- validate_pack.py's PACK_FORMAT equals the 'pack/manifest' version in lib/formats.js (the one registry of document kinds).
- validate_pack.py refuses a pack whose formatVersion is newer than it reads, and names it; a pack without one is format 1.
- Every committed fixture (tests/fixtures/formats/store) is a known kind, and every kind has a fixture.
- The example report's store (packs/artex/example/store) carries the current version on every document.
The page's side (load, migrate, save, newer documents read-only) is tests/formats.js, run by tests/run_runtime.py.
Run: python -I tests/test_formats.py (check_all.py runs it too). Needs Node.js for the registry.
"""
import importlib.util
import json
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FX = ROOT / "tests" / "fixtures" / "formats" / "store"
EXAMPLE = ROOT / "packs" / "artex" / "example" / "store"


def load(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def store_docs(folder):
    return {f.relative_to(folder).with_suffix("").as_posix(): json.loads(f.read_text(encoding="utf-8")) for f in sorted(folder.rglob("*.json"))}


def registry(paths):
    """{kinds: {kind: [current, field]}, kindOf: {path: kind}} from lib/formats.js, through Node."""
    js = ("const F = require(process.argv[1]); const paths = JSON.parse(process.argv[2]);"
          "console.log(JSON.stringify({kinds: Object.fromEntries(F.kinds.map(k => [k, [F.current(k), F.field(k)]])), kindOf: Object.fromEntries(paths.map(p => [p, F.kindOf(p)]))}));")
    r = subprocess.run(["node", "-e", js, str(ROOT / "lib" / "formats.js"), json.dumps(paths)], capture_output=True, text=True, check=True)
    return json.loads(r.stdout)


@unittest.skipUnless(shutil.which("node"), "Node.js is needed to read lib/formats.js")
class Formats(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.vp = load(ROOT / "validate_pack.py", "validate_pack")
        cls.fixtures = store_docs(FX)
        cls.example = store_docs(EXAMPLE)
        cls.reg = registry(sorted(set(cls.fixtures) | set(cls.example)))

    def test_pack_format_matches_the_registry(self):
        self.assertEqual(self.vp.PACK_FORMAT, self.reg["kinds"]["pack/manifest"][0], "validate_pack.py PACK_FORMAT differs from 'pack/manifest' in lib/formats.js")
        self.assertEqual(self.reg["kinds"]["pack/manifest"][1], "formatVersion")

    def test_validator_reads_format_versions(self):
        m = json.loads((ROOT / "packs" / "base" / "pack.json").read_text(encoding="utf-8"))
        data = {"cards": []}
        self.assertEqual(self.vp.validate(m, data)[0], [], "the base pack validates")
        self.assertEqual(m.get("formatVersion"), self.vp.PACK_FORMAT, "packs/base/pack.json carries the current formatVersion")
        old = {k: v for k, v in m.items() if k != "formatVersion"}
        self.assertEqual(self.vp.validate(old, data)[0], [], "a pack.json without formatVersion is format 1")
        newer = self.vp.validate({**m, "formatVersion": self.vp.PACK_FORMAT + 1}, data)[0]
        self.assertTrue(any(f"formatVersion {self.vp.PACK_FORMAT + 1} is newer" in x for x in newer), newer)
        self.assertTrue(self.vp.validate({**m, "formatVersion": "2"}, data)[0], "a formatVersion that is not a whole number is an error")

    def test_every_fixture_is_a_kind_and_every_kind_has_one(self):
        kind_of = self.reg["kindOf"]
        self.assertEqual([p for p in self.fixtures if not kind_of[p]], [], "fixtures that no kind claims")
        covered = {kind_of[p] for p in self.fixtures}
        self.assertEqual(sorted(set(self.reg["kinds"]) - covered), [], "kinds with no fixture in tests/fixtures/formats/store")

    def test_example_store_is_versioned(self):
        self.assertTrue(self.example, "packs/artex/example/store is empty")
        for p, doc in self.example.items():
            kind = self.reg["kindOf"][p]
            self.assertTrue(kind, f"{p}: not a known document kind")
            current, field = self.reg["kinds"][kind]
            self.assertEqual(doc.get(field), current, f"{p}: {field} should be {current}")


if __name__ == "__main__":
    sys.exit(0 if unittest.main(exit=False, verbosity=1).result.wasSuccessful() else 1)
