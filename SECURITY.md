# Security Policy

## Supported versions

Only the latest commit on the `main` branch is supported.

## Reporting a vulnerability

Please do **not** open a public issue for security problems.

Report vulnerabilities privately through GitHub Security Advisories:

1. Open the **Security** tab of this repository.
2. Click **Report a vulnerability** (private vulnerability reporting).

If private reporting is not available, open a minimal public issue asking for a private contact channel, without including exploit details.

Please include:

- the affected framework (`music-forge`, `asset-forge-3d` or `asset-forge-2d`) and version or commit;
- steps to reproduce, ideally with a small input file (JSON score, Python asset script or JS generator);
- the impact you observed.

You can expect an acknowledgement within a few days. Please give the maintainer reasonable time to fix the issue before any public disclosure.

## Scope notes

- forge-suite runs locally and processes files you provide (JSON scores, Python/JavaScript generator scripts). Generator scripts are executed as code, so only run scripts from sources you trust.
- `music-forge setup-soundfont` downloads MuseScore_General.sf2 over HTTPS from the MuseScore mirror and checks its SHA-256.
