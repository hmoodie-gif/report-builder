"""Element roles and glyphs must agree everywhere they are listed (issue #28).

Sources compared: ROLES and GLYPHS in engine/template.html, ROLES and GLYPHS in validate_pack.py, the --g-<glyph>
variables in engine/design-console.css, and the lists in ELEMENTS.md and
engine/base-guide.md. Adding a role or glyph means changing all of them; this test names the one that was missed.
Run: python -I tests/test_roles.py (check_all.py runs it too).
"""
import ast
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def template_lists():
    t = read("engine/template.html")
    g = re.search(r"const GLYPHS = (\[[^\]]*\]);", t)
    r = re.search(r"const ROLES = \{(.*?)\};\s*\n", t, re.S)
    assert g and r, "engine/template.html: GLYPHS or ROLES declaration not found (update tests/test_roles.py if it moved)"
    roles = dict(re.findall(r"(\w+): \{label: '[^']*', glyph: '(\w+)'\}", r.group(1)))
    return ast.literal_eval(g.group(1)), roles


def validator_lists():
    tree = ast.parse(read("validate_pack.py"))
    out = {}
    for n in tree.body:
        if isinstance(n, ast.Assign) and len(n.targets) == 1 and getattr(n.targets[0], "id", "") in ("ROLES", "GLYPHS"):
            out[n.targets[0].id] = list(ast.literal_eval(n.value))
    assert set(out) == {"ROLES", "GLYPHS"}, "validate_pack.py: ROLES and GLYPHS not both found"
    return out["GLYPHS"], out["ROLES"]


def css_glyphs(rel):
    return set(re.findall(r"--g-([a-z]+):\s*url\(", read(rel)))


class Roles(unittest.TestCase):
    def setUp(self):
        self.t_glyphs, self.t_roles = template_lists()
        self.v_glyphs, self.v_roles = validator_lists()

    def test_glyph_lists_match(self):
        self.assertEqual(self.t_glyphs, self.v_glyphs, "GLYPHS differ: engine/template.html vs validate_pack.py")

    def test_role_lists_match(self):
        self.assertEqual(list(self.t_roles), self.v_roles, "ROLES differ: engine/template.html vs validate_pack.py")

    def test_role_glyphs_are_known(self):
        for role, glyph in self.t_roles.items():
            self.assertIn(glyph, self.t_glyphs, f"role {role}: default glyph {glyph} is not in GLYPHS")

    def test_css_has_every_glyph(self):
        self.assertEqual(set(self.t_glyphs), css_glyphs("engine/design-console.css"), "--g-<glyph> variables in engine/design-console.css differ from GLYPHS")

    def test_console_css_is_checked(self):
        self.assertTrue(css_glyphs("engine/design-console.css"), "no --g-<glyph> variables found in engine/design-console.css")

    def test_elements_md_table(self):
        rows = dict(re.findall(r"^\| `(\w+)` \|.*\| (\w+) \|[^|]*\|\s*$", read("ELEMENTS.md"), re.M))
        self.assertEqual(rows, self.t_roles, "ELEMENTS.md role table differs from ROLES (role and default glyph)")
        m = re.search(r"one of `([a-z ]+)`\)", read("ELEMENTS.md"))
        self.assertTrue(m and m.group(1).split() == self.t_glyphs, "ELEMENTS.md glyph list differs from GLYPHS")

    def test_base_guide_roles(self):
        m = re.search(r"`role` is one of `([a-z ]+)`", read("engine/base-guide.md"))
        self.assertTrue(m and m.group(1).split() == self.v_roles, "engine/base-guide.md role list differs from ROLES")

    def test_pack_spec_glyphs(self):
        m = re.search(r"\(one of `([a-z ]+)`\)", read("PACK-SPEC.md"))
        if m:
            self.assertEqual(m.group(1).split(), self.t_glyphs, "PACK-SPEC.md glyph list differs from GLYPHS")


class CiteRoles(unittest.TestCase):
    """A card's `cites` roles (the Sources register, many to many): the page's SRC_ROLES (in the shared export module, lib/export.js) and the validator's CITE_ROLES agree."""

    def test_cite_roles_match(self):
        m = re.search(r"SRC_ROLES = (\[[^\]]*\])", read("lib/export.js"))
        self.assertTrue(m, "lib/export.js: SRC_ROLES not found")
        self.assertIn("SRC_ROLES, SRC_CITES_MAX, SRC_EID} = RB_EXPORT", read("engine/template.html"), "the page takes SRC_ROLES from the module")
        sys.path.insert(0, str(ROOT))
        import validate_pack
        self.assertEqual(ast.literal_eval(m.group(1)), list(validate_pack.CITE_ROLES), "cites roles differ: lib/export.js vs validate_pack.py")

    def test_validator_flags_bad_cites(self):
        sys.path.insert(0, str(ROOT))
        import validate_pack
        manifest = {"id": "t", "title": "T", "pageTitle": "T", "subtitle": "s", "storage": "t", "exportSlug": "t", "idPattern": "F-\\d+",
                    "unknownRefHint": "x", "citedByTitle": "x", "types": [{"k": "finding", "label": "Finding", "colour": "#FB923C", "role": "finding"}]}
        card = {"id": "F-1", "type": "finding", "title": "A", "cites": [{"key": "good-2024", "loc": "p. 3", "role": "supports"},
                                                                         {"key": "x", "loc": "p. 1"}, {"key": "good-2024", "loc": "page 1"},
                                                                         {"key": "good-2024", "loc": "§2", "role": "bogus"}]}
        errors, warnings = validate_pack.validate(manifest, {"cards": [card]})
        self.assertEqual(errors, [])
        self.assertEqual(sum("cites entry" in w for w in warnings), 3, warnings)
        errors, _ = validate_pack.validate(manifest, {"cards": [{**card, "cites": "good-2024"}]})
        self.assertTrue(any("cites must be a list" in e for e in errors), errors)


if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0]], verbosity=1)
