# Design mockups

Reference renders of the look described in `../design.md`, one self-contained HTML page per screen
(`menu`, `board`, `board-run`, `deck`, `dialog`). Open them in a browser at 412x915 (Pixel 8).

Each `<name>.html` is assembled by `_build.py` from `<name>.src.html`, `_base.css` (the token and
component CSS the spec is derived from) and `_glyphs.html` (the SVG icon set). Card art loads from
NetrunnerDB and the fonts from `../../engine/fonts/`; nothing is bundled.
