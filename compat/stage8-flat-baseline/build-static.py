#!/usr/bin/env python3
"""Build static APOTEK bundle from Apps Script HTML partials."""
from pathlib import Path
import re, sys
ROOT=Path(__file__).resolve().parent
INDEX=ROOT/'index.html'
pattern=re.compile(r'<\?!=\s*include\([\'\"]([A-Za-z0-9_-]+)[\'\"]\);\s*\?>')
def expand(text,stack=()):
    def repl(m):
        name=m.group(1)
        if name in stack: raise RuntimeError('Recursive include: '+' -> '.join(stack+(name,)))
        p=ROOT/(name+'.html')
        if not p.exists(): raise FileNotFoundError(p)
        return expand(p.read_text(),stack+(name,))
    return pattern.sub(repl,text)
result=expand(INDEX.read_text())
(ROOT/'index.bundle.html').write_text(result)
print(f'Built index.bundle.html ({len(result)} chars)')
