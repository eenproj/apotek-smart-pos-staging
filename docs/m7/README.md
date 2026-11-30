# M7 overlay
Copy `tools/m7-release.py`, `tests/m7-release-smoke.py`, and `docs/m7/` into the repository root. No existing application source, deployment workflow, GAS project, PWA config, or M6 tool is overwritten.

Run:
```cmd
python tests\m7-release-smoke.py
python tools\m7-release.py --help
```
See `M7-CONTROLLED-PRODUCTION-DEPLOYMENT.md` for the controlled sequence. This overlay does not deploy.
