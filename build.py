#!/usr/bin/env python3
"""Build the portable single-file app: inline src/fonts.css into src/template.html -> index.html"""
import pathlib
root = pathlib.Path(__file__).resolve().parent
template = (root / "src" / "template.html").read_text(encoding="utf-8")
fonts = (root / "src" / "fonts.css").read_text(encoding="utf-8")
assert "/*__FONTS_CSS__*/" in template, "font placeholder missing"
out = template.replace("/*__FONTS_CSS__*/", fonts)
(root / "index.html").write_text(out, encoding="utf-8")
print(f"index.html written: {len(out.encode('utf-8'))} bytes")
