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
import re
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

    def test_a_grading_off_the_scales_is_a_warning_not_an_error(self):
        """The page leaves the value out and keeps the card (reasons.json: grading, skip false), so a pack whose cards already used the names still builds."""
        self.assertFalse(self.reasons["grading"]["skip"])
        manifest = {"id": "t", "title": "T", "pageTitle": "T", "subtitle": "s", "storage": "t", "exportSlug": "t", "idPattern": "F-\\d+",
                    "unknownRefHint": "x", "citedByTitle": "x", "types": [{"k": "finding", "label": "Finding", "colour": "#FB923C", "role": "finding"}]}
        graded = [c for c in self.fx["cards"]["cases"] if c["codes"] and all(x.startswith("grading:") for x in c["codes"])]
        self.assertTrue(any(c["name"] == "a pack's own confidence and reliability fields, kept from before grading" for c in graded))
        for case in graded:
            with self.subTest(case=case["name"]):
                errors, warnings = self.vp.validate(manifest, {"cards": [case["doc"]]})
                self.assertEqual(errors, [])
                self.assertEqual(sum("is not a grading the page knows" in w for w in warnings), len(set(case["codes"])), warnings)

    @unittest.skipUnless(shutil.which("node"), "Node.js is needed to read lib/formats.js")
    def test_format_versions_match_the_registry(self):
        js = "const F = require(process.argv[1]); console.log(JSON.stringify(Object.fromEntries(F.kinds.map(k => [k, F.current(k)]))));"
        cur = json.loads(subprocess.run(["node", "-e", js, str(ROOT / "lib" / "formats.js")], capture_output=True, text=True, check=True).stdout)
        self.assertEqual(self.vp.CARD_FORMAT, cur["cards/*"])
        self.assertEqual(self.vp.TABLE_FORMAT, cur["tables/*"])
        self.assertEqual(self.schemas["card.schema.json"]["properties"]["v"]["maximum"], cur["cards/*"])
        self.assertEqual(self.schemas["table.schema.json"]["properties"]["v"]["maximum"], cur["tables/*"])
        self.assertEqual(self.schemas["manifest.schema.json"]["properties"]["formatVersion"]["maximum"], cur["pack/manifest"])
        self.assertEqual(self.schemas["blueprint.schema.json"]["properties"]["v"]["maximum"], cur["blueprints/*"])

    def test_blueprint_schema_accepts_saved_blueprints_and_refuses_what_the_page_refuses(self):
        v = self.validator("blueprint")
        ok = json.loads((ROOT / "tests" / "fixtures" / "formats" / "store" / "blueprints" / "u-weekly-note.json").read_text(encoding="utf-8"))
        self.assertEqual([e.message[:120] for e in v.iter_errors(ok)], [])
        self.assertEqual([e.message[:120] for e in v.iter_errors({"name": "Only a name and sections", "sections": []})], [])
        # the sections meant to answer each question: optional, by position, headings only
        linked = {**ok, "pirSections": [["Summary", "Detections"]]}
        self.assertEqual([e.message[:120] for e in v.iter_errors(linked)], [])
        self.assertEqual([e.message[:120] for e in v.iter_errors({**ok, "pirSections": [[]]})], [])
        for name, bad in {"not a list": "Summary", "a question's links not a list": ["Summary"], "a link that is not a heading": [[3]], "an empty heading": [[""]],
                          "the same section twice": [["Summary", "Summary"]], "too many sections for one question": [[f"S{i}" for i in range(21)]], "more entries than questions can be": [[] for _ in range(61)]}.items():
            with self.subTest(links=name):
                self.assertTrue(list(v.iter_errors({**ok, "pirSections": bad})), "the schema accepts question links the page would drop")
        # the page refuses each of these with a reason (tests/user-blueprints.js, "files that are refused")
        for name, bad in {"not an object": [1, 2], "no name": {"id": "u-x", "sections": []}, "an empty name": {"name": "  ", "sections": []}, "no sections list": {"id": "u-x", "name": "X"},
                          "a built-in id": {"id": "executive", "name": "X", "sections": []}, "a newer format": {"v": 99, "id": "u-x", "name": "X", "sections": []}}.items():
            with self.subTest(case=name):
                self.assertTrue(list(v.iter_errors(bad)), "the schema accepts a blueprint the page refuses")

    def test_every_built_in_blueprint_matches_the_schema_and_the_starters_are_complete(self):
        """The built-in blueprints (engine/blueprints/blueprints.json, written by make_blueprints.py) are the shape a report's own blueprint has,
        so a copy made in the editor is a valid document. A built-in id is not a user id, so each is checked as a copy: without its id."""
        v = self.validator("blueprint")
        path = ROOT / "engine" / "blueprints" / "blueprints.json"
        doc = json.loads(path.read_text(encoding="utf-8"))
        spec = importlib.util.spec_from_file_location("make_blueprints", ROOT / "engine" / "blueprints" / "make_blueprints.py")
        mk = importlib.util.module_from_spec(spec); spec.loader.exec_module(mk)
        self.assertEqual(doc, mk.build(), "engine/blueprints/blueprints.json is stale: run python -I engine/blueprints/make_blueprints.py")
        groups = [g["id"] for g in doc["groups"]]
        self.assertEqual(len(groups), len(set(groups)))
        self.assertTrue(all(g["label"].strip() and g["from"].strip() and g["credit"].strip() for g in doc["groups"]), "every group has a label and says where it is from")
        ids = [b["id"] for b in doc["blueprints"]]
        self.assertEqual(len(ids), len(set(ids)), "blueprint ids are unique")
        for b in doc["blueprints"]:
            with self.subTest(blueprint=b["id"]):
                self.assertNotRegex(b["id"], r"^u-", "a built-in id never looks like one of a report's own")
                self.assertEqual([e.message[:160] for e in v.iter_errors({k: x for k, x in b.items() if k != "id"})], [])
                self.assertIn(b["group"], groups)
                self.assertTrue(b["pirs"] and b["sections"] and any(s.get("required") for s in b["sections"]))
                # the question check: every question of a built-in blueprint names the sections meant to answer it, each one of its own sections, once
                heads_of = [s["heading"] for s in b["sections"]]
                self.assertEqual(len(b["pirSections"]), len(b["pirs"]))
                self.assertTrue(all(a and len(a) == len(set(a)) and set(a) <= set(heads_of) for a in b["pirSections"]), "every question is linked to sections of its own blueprint")
                self.assertIsInstance(b["uses"], list)
        aud = re.search(r"const PL_AUDIENCE = \[(.*?)\];", (ROOT / "engine" / "template.html").read_text(encoding="utf-8")).group(1)
        audiences = re.findall(r"'([^']+)'", aud)
        starters = [b for b in doc["blueprints"] if b["group"] == "audience"]
        self.assertEqual(sorted(b["audience"].split(" ")[0] for b in starters), ["Operational", "Strategic", "Tactical", "Technical"])
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertTrue(all(f"**{b['name']}**" in readme for b in starters) and "**By audience**" in readme, "README's How to use names the starter set")
        for b in starters:
            with self.subTest(starter=b["id"]):
                self.assertIn(b["audience"], audiences, "a starter's audience is one of the Framework's audience list, word for word")
                self.assertIn(b["format"], ["Long report", "Short version or blog", "Talk"])
                self.assertTrue(3 <= len(b["pirs"]) <= 5, "three to five questions")
                self.assertEqual(sorted(k for k, x in b["rules"].items() if x.strip()), ["actions", "exclude", "include", "length"], "the four authoring rules")
                self.assertTrue(all(s["guide"].strip() and "\n\n" in s["guide"] for s in b["sections"]), "every section has a purpose line and guidance")
                text = json.dumps(b, ensure_ascii=False)
                self.assertNotRegex(text, r"\bT[A0]?\d{4}\b", "no ATT&CK ID is written into a starter: they are looked up, never recalled")
                self.assertNotRegex(text, "[\u2013\u2014]", "no dashes used as punctuation")
                heads = [s["heading"] for s in b["sections"]]
                self.assertEqual(len(heads), len(set(heads)))
                required = {s["heading"] for s in b["sections"] if s.get("required")}
                for q, linked in zip(b["pirs"], b["pirSections"]):
                    self.assertTrue(required & set(linked), f"a section that must be written answers each question: {q!r} is linked only to optional ones")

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
