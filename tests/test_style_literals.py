"""No prompt names a fixed language variant or author (issue #69).

Every Claude prompt takes its spelling, voice and author from the report's style (engine/template.html, styleLines and claudePrompt).
It also checks that validate_pack.py knows the same style choices as the page.
This test fails if a literal like "Write in Australian English", "TIA is the author" or a fixed 'en-AU' comes back: in the engine
(outside the STYLE-TABLE block, where the choices are listed) and in the hosts' system prompts.
Run: python -I tests/test_style_literals.py (check_all.py runs it too).
"""
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# the files that hold prompt text: the page, and the system prompts of the MCP App
FILES = ["engine/template.html", "mcp/lib/ops-export.js", "mcp/bridge/host-extras.js"]
FIXED = re.compile(r"Australian|British English|American English|US English|\bTIA\b|TIA's|['\"`]en-(?:AU|GB|US)['\"`]")
TABLE = re.compile(r"// STYLE-TABLE\n.*?// /STYLE-TABLE\n", re.S)


def hits(rel):
    text = (ROOT / rel).read_text(encoding="utf-8")
    if rel == "engine/template.html":
        blocks = TABLE.findall(text)
        assert len(blocks) == 1, "engine/template.html: expected one // STYLE-TABLE ... // /STYLE-TABLE block (update tests/test_style_literals.py if it moved)"
        text = text.replace(blocks[0], "\n" * blocks[0].count("\n"))  # keep line numbers
    return [f"{rel}:{n}: {line.strip()[:160]}" for n, line in enumerate(text.splitlines(), 1) if FIXED.search(line)]


class StyleLiterals(unittest.TestCase):
    def test_no_fixed_language_or_author(self):
        found = [h for f in FILES for h in hits(f)]
        self.assertEqual(found, [], "a fixed language variant or author is back; take it from the report's style (styleLines) instead:\n" + "\n".join(found))

    def test_validator_knows_the_engine_choices(self):  # validate_pack.py checks pack.json style against the same choices the page keeps
        import ast
        t = (ROOT / "engine/template.html").read_text(encoding="utf-8")
        body = lambda name: re.search(r"const " + name + r" = \{(.*?)\};\n", t, re.S).group(1)
        engine = {"voice": re.findall(r"(\w+): '", body("STYLE_VOICE")), "language": re.findall(r"'(en-[A-Z]{2})': \{", body("STYLE_LANG")),
                  "reliabilityScale": re.findall(r"(\w+): '", body("STYLE_RELIABILITY")), "uncertaintyScale": re.findall(r"'?([\w-]+)'?: \{label", body("STYLE_SCALES"))}
        known = ast.literal_eval(re.search(r"known = (\{.*?\})\n", (ROOT / "validate_pack.py").read_text(encoding="utf-8"), re.S).group(1))
        for field, keys in engine.items():
            self.assertEqual(set(known[field]), set(keys), f"style.{field}: validate_pack.py and engine/template.html differ")

    def test_the_check_catches_one(self):  # the pattern itself still bites
        for s in ("- Write in Australian English.", "TIA is the author", "toLocaleString('en-AU')"):
            self.assertTrue(FIXED.search(s), s)


if __name__ == "__main__":
    sys.exit(0 if unittest.main(exit=False).result.wasSuccessful() else 1)
