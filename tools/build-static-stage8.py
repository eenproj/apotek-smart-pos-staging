#!/usr/bin/env python3
"""Compatibility alias; use `python tools/build.py` from repository root."""
from pathlib import Path
import subprocess, sys
script = Path(__file__).with_name("build.py")
raise SystemExit(subprocess.call([sys.executable, str(script), *sys.argv[1:]], cwd=script.parents[1]))
