#!/usr/bin/env python3
"""Assemble self-contained mockups: <name>.src.html + _base.css + _glyphs.html -> <name>.html"""
import sys, pathlib
here = pathlib.Path(__file__).parent
base = (here / "_base.css").read_text()
glyphs = (here / "_glyphs.html").read_text()
names = sys.argv[1:] or [p.name[:-9] for p in here.glob("*.src.html")]
for n in names:
    src = (here / f"{n}.src.html").read_text()
    out = src.replace("/*BASE*/", base).replace("<!--GLYPHS-->", glyphs)
    (here / f"{n}.html").write_text(out)
    print("built", n)
