#!/usr/bin/env python3
"""Assemble nested APOTEK SMART POS sources into GAS-compatible HTML and PWA bundle."""
from __future__ import annotations
import argparse, hashlib, json, re, shutil, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST_PATH = ROOT / "BUILD-MANIFEST.json"
INCLUDE_RE = re.compile(r'<\?!=\s*include\([\'\"]([A-Za-z0-9_-]+)[\'\"]\);\s*\?>')
MARKER = ".apotek-build-files.json"


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def safe_repo_path(relative: str) -> Path:
    p = (ROOT / relative).resolve()
    if p != ROOT and ROOT not in p.parents:
        raise ValueError(f"Path escapes repository root: {relative}")
    return p


def load_manifest():
    data = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    if data.get("schema_version") != 1:
        raise ValueError("Unsupported BUILD-MANIFEST schema_version")
    entries = data.get("files")
    if not isinstance(entries, list) or not entries:
        raise ValueError("BUILD-MANIFEST.files must be a non-empty array")
    outputs, sources = set(), set()
    normalized = []
    for entry in entries:
        source = entry.get("source", "")
        output = entry.get("output", "")
        if not source.startswith("src/") or Path(source).is_absolute():
            raise ValueError(f"Invalid source path: {source}")
        if Path(output).name != output or not output.endswith(".html"):
            raise ValueError(f"Output must be a flat .html filename: {output}")
        if source in sources:
            raise ValueError(f"Duplicate source mapping: {source}")
        if output in outputs:
            raise ValueError(f"Duplicate output filename: {output}")
        sources.add(source); outputs.add(output)
        source_path = safe_repo_path(source)
        if not source_path.is_file():
            raise FileNotFoundError(f"Missing source file: {source}")
        normalized.append((source_path, output, entry))
    indexes = [x for x in normalized if x[1] == "index.html"]
    if len(indexes) != 1:
        raise ValueError("Manifest must map exactly one index.html")
    return data, normalized, {out: path for path, out, _ in normalized}, indexes[0][0]


def expand_includes(text: str, flat_sources: dict[str, Path], stack=()):
    def replace(match):
        name = match.group(1)
        filename = name + ".html"
        if filename not in flat_sources:
            raise FileNotFoundError(f"Unmapped include '{name}' (include chain: {' -> '.join(stack) or 'index.html'})")
        if name in stack:
            raise RuntimeError("Recursive include: " + " -> ".join((*stack, name)))
        child = flat_sources[filename].read_text(encoding="utf-8")
        return expand_includes(child, flat_sources, (*stack, name))
    return INCLUDE_RE.sub(replace, text)


def write_atomic(path: Path, data: bytes):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + ".tmp")
    temp.write_bytes(data)
    temp.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify-baseline", action="store_true", help="also compare current src files and generated PWA bundle with the immutable M1/M2 Stage 8 baseline hashes/artifact")
    args = parser.parse_args()

    data, entries, flat_sources, index_path = load_manifest()
    gas_dir = safe_repo_path(data["outputs"]["gas_html"])
    pwa_path = safe_repo_path(data["outputs"]["pwa_bundle"])

    # Resolve every include before writing anything; fail fast on missing/cyclic references.
    expanded = expand_includes(index_path.read_text(encoding="utf-8"), flat_sources).encode("utf-8")

    # Optional immutable-baseline verification (not used for ordinary feature development).
    if args.verify_baseline:
        migration = json.loads((ROOT / "MIGRATION-MANIFEST.json").read_text(encoding="utf-8"))
        baseline_map = {x["github_source_path"]: x["sha256"] for x in migration.get("files", [])}
        for source_path, output_name, _ in entries:
            rel = source_path.relative_to(ROOT).as_posix()
            expected = baseline_map.get(rel)
            if expected and sha256(source_path.read_bytes()) != expected:
                raise RuntimeError(f"Baseline SHA-256 mismatch: {rel}")
        baseline_bundle = ROOT / "compat/stage8-flat-baseline/index.bundle.html"
        if not baseline_bundle.is_file() or expanded != baseline_bundle.read_bytes():
            raise RuntimeError("Generated PWA bundle differs from immutable Stage 8 baseline bundle")

    gas_dir.mkdir(parents=True, exist_ok=True)
    marker_path = gas_dir / MARKER
    previous = set()
    if marker_path.exists():
        try:
            previous = set(json.loads(marker_path.read_text(encoding="utf-8")).get("generated", []))
        except Exception as exc:
            raise RuntimeError(f"Cannot read existing build marker safely: {exc}")

    current = set()
    for source_path, output_name, _ in entries:
        target = gas_dir / output_name
        write_atomic(target, source_path.read_bytes())
        current.add(output_name)
    # Remove only stale files listed by this builder's previous marker; never remove unrelated files.
    for stale in previous - current:
        if Path(stale).name == stale and stale.endswith(".html"):
            candidate = gas_dir / stale
            if candidate.is_file(): candidate.unlink()
    marker = {"builder":"tools/build.py", "manifest":"BUILD-MANIFEST.json", "generated":sorted(current)}
    write_atomic(marker_path, (json.dumps(marker,indent=2)+"\n").encode("utf-8"))
    write_atomic(pwa_path, expanded)

    print(f"M3 build completed")
    print(f"  Source mappings : {len(entries)}")
    print(f"  GAS HTML output : {gas_dir.relative_to(ROOT).as_posix()}/ ({len(current)} files)")
    print(f"  PWA bundle      : {pwa_path.relative_to(ROOT).as_posix()} ({len(expanded)} bytes)")
    if args.verify_baseline:
        print("  Baseline check  : PASS (all mapped hashes + bundle byte-identical)")

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"BUILD FAILED: {exc}", file=sys.stderr)
        sys.exit(1)
