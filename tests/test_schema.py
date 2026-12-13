"""The published contract (#51): the JSON Schema files, validate_pack.py and the page give the same answers.

- Every case in tests/fixtures/schema/ (cards, tables, manifests, drafts) gets the reason codes it expects from validate_pack.py's
  check_card / check_table / check_manifest / check_draft, and the schema accepts it exactly when it expects none (a case marked
  schemaBlind breaks a rule JSON Schema can't state, so the schema must accept it, and the case says why).
  The page's side (rtCard, rtTable, rtManifest, sanitize on the same cases) is tests/schema.js, run by tests/run_runtime.py.
- Every reason code in schema/reasons.json is used by a case, and every case uses only known codes.
- The schema's format versions match lib/formats.js, and validate_pack.py's.
- The shipped packs (pack.json), the example's evidence (pack-data.json) and the example's drafts match the schema.
Run: python -I tests/test_schema.py (check_all.py runs it too). Needs jsonschema (requirements-dev.txt), and Node.js for the format check.
"""
import copy
import importlib.util
import json
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCHEMA = ROOT / "schema"
FX = ROOT / "tests" / "fixtures" / "schema"
KINDS = {"cards": "card", "tables": "table", "manifests": "manifest", "drafts": "draft"}  # fixture file -> schema file


def expand(v):
    """The fixtures' macros: {"$repeat": [s, n]}, {"$list": [x, n]}, {"$keys": [x, n]} (see the $comment in each fixture file)."""
    if isinstance(v, dict):
        if set(v) == {"$repeat"}:
            s, n = v["$repeat"]; return s * n
        if set(v) == {"$list"}:
            x, n = v["$list"]; return [expand(copy.deepcopy(x)) for _ in range(n)]
        if set(v) == {"$keys"}:
            x, n = v["$keys"]; return {f"k{i}": expand(copy.deepcopy(x)) for i in range(n)}
        return {k: expand(x) for k, x in v.items()}
    if isinstance(v, list):
        return [expand(x) for x in v]
    return v


def load_fixtures():
    """{file stem: {"types": [...]?, "cases": [{name, doc, codes, schemaBlind?}]}} with the macros expanded (also used by run_runtime.py)."""
    return {f.stem: expand(json.loads(f.read_text(encoding="utf-8"))) for f in sorted(FX.glob("*.json"))}


def load(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


try:
    import jsonschema
    from referencing import Registry, Resource
except ImportError:  # the build needs only the standard library; the tests need jsonschema
    jsonschema = None


@unittest.skipUnless(jsonschema, "jsonschema is missing: python -m pip install -r requirements-dev.txt")
class Schema(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.vp = load(ROOT / "validate_pack.py", "validate_pack")
        cls.schemas = {f.name: json.loads(f.read_text(encoding="utf-8")) for f in sorted(SCHEMA.glob("*.schema.json"))}
        cls.registry = Registry().with_resources([(s["$id"], Resource.from_contents(s)) for s in cls.schemas.values()])
        cls.fx = load_fixtures()
        cls.reasons = json.loads((SCHEMA / "reasons.json").read_text(encoding="utf-8"))["reasons"]

    def validator(self, name, extra=None):
        s = self.schemas[name + ".schema.json"]
        if extra:
            s = {"$schema": s["$schema"], "allOf": [{"$ref": s["$id"]}, extra]}
        return jsonschema.Draft202012Validator(s, registry=self.registry, format_checker=jsonschema.Draft202012Validator.FORMAT_CHECKER)

    def check(self, stem, doc):
        types = set(self.fx["cards"]["types"])
        f = {"cards": lambda d: self.vp.check_card(d, types), "tables": self.vp.check_table, "manifests": self.vp.check_manifest, "drafts": self.vp.check_draft}[stem]
        return sorted({f"{x['code']}:{x['field']}" for x in f(doc)})

    def test_schemas_are_valid_and_published(self):
        for name, s in self.schemas.items():
            jsonschema.Draft202012Validator.check_schema(s)
            self.assertTrue(s["$id"].endswith("/schema/" + name), name)
            self.assertIn("published contract", s["description"], name)

    def test_fixtures_agree_with_the_validator_and_the_schema(self):
        self.assertEqual(sorted(self.fx), sorted(KINDS), "one fixture file for each kind")
        for stem, f in self.fx.items():
            v = self.validator(KINDS[stem], {"properties": {"type": {"enum": f["types"]}}} if stem == "cards" else None)
            for case in f["cases"]:
                with self.subTest(fixture=stem, case=case["name"]):
                    self.assertEqual(self.check(stem, case["doc"]), sorted(set(case["codes"])), "validate_pack.py")
                    errors = [e.message[:120] for e in v.iter_errors(case["doc"])]
                    if case["codes"] and not case.get("schemaBlind"):
                        self.assertTrue(errors, "the schema accepts a case the page and validator reject")
                    else:
                        self.assertEqual(errors, [], "the schema rejects a case the page and validator accept" if not case["codes"] else "schemaBlind: the schema rejects it after all; drop schemaBlind")

    def test_every_reason_code_is_used_and_known(self):
        used = {c.split(":")[0] for f in self.fx.values() for case in f["cases"] for c in case["codes"]}
        self.assertEqual(used - set(self.reasons), set(), "fixtures use codes schema/reasons.json doesn't have")
        self.assertEqual(set(self.reasons) - used, set(), "reason codes no fixture tests")
        for code, r in self.reasons.items():
            self.assertEqual(sorted(r), ["label", "message", "skip"], code)
            self.assertTrue(r["label"] and r["message"] and isinstance(r["skip"], bool), code)
        skip = {k for k, r in self.reasons.items() if r["skip"]}
        for f in self.fx.values():
            for case in f["cases"]:
                codes = {c.split(":")[0] for c in case["codes"]}
                if codes & skip:  # a reader stops at the reason it leaves a document out for
                    self.assertEqual(len(case["codes"]), 1, case["name"])

    @unittest.skipUnless(shutil.which("node"), "Node.js is needed to read lib/formats.js")
    def test_format_versions_match_the_registry(self):
        js = "const F = require(process.argv[1]); console.log(JSON.stringify(Object.fromEntries(F.kinds.map(k => [k, F.current(k)]))));"
        cur = json.loads(subprocess.run(["node", "-e", js, str(ROOT / "lib" / "formats.js")], capture_output=True, text=True, check=True).stdout)
        self.assertEqual(self.vp.CARD_FORMAT, cur["cards/*"])
        self.assertEqual(self.vp.TABLE_FORMAT, cur["tables/*"])
        self.assertEqual(self.schemas["card.schema.json"]["properties"]["v"]["maximum"], cur["cards/*"])
        self.assertEqual(self.schemas["table.schema.json"]["properties"]["v"]["maximum"], cur["tables/*"])
        self.assertEqual(self.schemas["manifest.schema.json"]["properties"]["formatVersion"]["maximum"], cur["pack/manifest"])

    def test_shipped_packs_and_the_example_match_the_schema(self):
        for pj in sorted((ROOT / "packs").glob("*/pack.json")):
            with self.subTest(pack=pj.parent.name):
                m = json.loads(pj.read_text(encoding="utf-8"))
                self.assertEqual([e.message for e in self.validator("pack").iter_errors(m)], [])
                self.assertEqual(self.vp.check_manifest(m), [])
        ex = ROOT / "plugin" / "skills" / "open-example" / "assets" / "artex-example"
        if (ex / "pack-data.json").exists():
            d = json.loads((ex / "pack-data.json").read_text(encoding="utf-8"))
            types = [t["k"] for t in d["pack"]["types"]]
            cv, tv = self.validator("card", {"properties": {"type": {"enum": types}}}), self.validator("table")
            bad = [(c.get("id"), e.message[:80]) for c in d["cards"] for e in cv.iter_errors(c)]
            self.assertEqual(bad, [], "example cards")
            self.assertEqual([(n, e.message[:80]) for n, t in d["tables"].items() for e in tv.iter_errors(t)], [], "example tables")
            self.assertEqual([x for c in d["cards"] for x in self.vp.check_card(c, set(types))], [], "example cards, validate_pack.py")
        for f in sorted((ROOT / "packs" / "artex" / "example" / "store" / "drafts").glob("*.json")):
            with self.subTest(draft=f.name):
                doc = json.loads(f.read_text(encoding="utf-8"))
                self.assertEqual([e.message[:80] for e in self.validator("draft").iter_errors(doc)], [])
                self.assertEqual(self.vp.check_draft(doc), [])


if __name__ == "__main__":
    sys.exit(0 if unittest.main(exit=False, verbosity=1).result.wasSuccessful() else 1)
