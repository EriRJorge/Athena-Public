# Setup Guide

## Requirements

- Python 3.11+ for the local intake watcher
- Node.js 20+ and npm for the TypeScript policy core

## Run the Python watcher

From the repository root, copy the example config to an ignored local file and
edit the three directory paths. Keep the file on a trusted local disk:

```powershell
Copy-Item .\engine\config.example.json .\engine\config.local.json
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python .\engine\watcher.py --config .\engine\config.local.json --once
```

Place a valid command JSON document in the configured inbox directory. A
decision record appears in the outbox and the input file moves to the archive.
Without `--once`, the process polls continuously. `Ctrl+C` stops it.

The watcher accepts only three demonstration actions, checks role tiers and
timestamps, limits file size, and writes metadata-only status. It intentionally
does not execute accepted commands. Directory permissions should restrict
writers to trusted local users; this file-based demo is not safe for a shared or
network-exposed inbox.

## Build the TypeScript core

```powershell
Set-Location .\runtime-ts
npm install
npm run build
```

`dist/` and `node_modules/` are excluded from version control. The TypeScript
module is a library entry point with no server or provider integration.

## Before deploying

Implement authenticated identity resolution, server-side approval records,
durable idempotency, encrypted storage, rate limits, monitoring, and a tested
kill switch. Store provider credentials only in a secret manager. Complete
threat modeling and review retention and third-party data handling. Never
connect live accounts or physical devices to this scaffold without those
controls.
