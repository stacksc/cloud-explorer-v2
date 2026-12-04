# Cloud Explorer v2

Browse and search the CLI commands of AWS, Azure, Google Cloud, OCI, Alibaba, IBM Cloud and OVHcloud.

## Quick start

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt

# Build data/cloud.db (~80 MB, ~5 s, git-ignored) from data/source/
.venv/bin/python data/build_db.py

# Build the local semantic index for Ask (~30 MB, ~10 min on a laptop CPU, git-ignored).
# Downloads a small open model (BAAI/bge-small-en-v1.5, ~67 MB) into data/models/ once.
.venv/bin/python data/build_embeddings.py

# Rebuild NIST controls and command→control mappings (~6 s) from the official catalog + rules + reviews
.venv/bin/python data/build_controls.py

# Run the API → http://localhost:8000/docs
.venv/bin/uvicorn api.main:app --reload

# Tests
.venv/bin/python -m pytest -q
```

## Frontend (`web/`, Vite + React + TypeScript + Tailwind)

```bash
cd web && npm install
npm run dev      # http://localhost:5173, proxies /api to :8000 (hot reload)
npm run build    # writes web/dist; FastAPI then serves the app at http://localhost:8000/
```

Keyboard: `⌘K` / `Ctrl+K` or `/` opens the command palette.

## Source data (`data/source/`)

The only inputs needed to rebuild everything. Copied from v1 `www/providers`; verify with
`cd data/source && shasum -a 256 -c SHA256SUMS`.

- `<provider>.json.gz`: CLI command trees (commands, options, help text)
- `<provider>_command_to_controls.jsonz`: v1's similarity-based NIST matches and ~50k AI narratives (kept for reference;
  narratives are shown only where the new rules produce the same pair)
- `NIST_SP-800-53_rev5_catalog.json.gz`: official NIST SP 800-53 Rev. 5.2.0 catalog (OSCAL), from
  github.com/usnistgov/oscal-content
- `control_rules.toml`: explicit command→control rules, each with a stated reason (drafted by an AI assistant,
  **unreviewed**)
- `control_reviews.csv`: human review decisions, applied last on every build

## NIST mappings: how to review

Mappings are rule-based and labelled **unreviewed** until a person decides. To review one, add a row to
`data/source/control_reviews.csv` and rebuild:

```csv
provider,command,control,decision,reviewer,date,note
aws,iam create-user,AC-2,accept,J. Smith,2026-12-04,Creates accounts; supports AC-2(a)-(c)
az,keyvault secret set,SC-28,reject,J. Smith,2026-12-04,Secret storage, not data at rest
```

`accept` marks the mapping reviewed (or adds it if no rule produced it); `reject` removes it. A command that no rule
covers has no mapping on purpose. Don't use unreviewed mappings as compliance evidence.

## API

| Endpoint | Purpose |
|---|---|
| `GET /api/providers` | Providers with command counts |
| `GET /api/tree/{provider}?path=s3` | Children of a node (empty path = top-level services) |
| `GET /api/commands/{provider}/{path}` | Command detail, e.g. `/api/commands/aws/s3/cp` |
| `GET /api/search?q=list buckets&provider=aws` | Full-text search (path > description > options) |
| `GET /api/ask?q=list storage buckets` | Best command per cloud for a plain-language task (local meaning + keyword search) |
| `GET /api/controls[/{id}]` | NIST 800-53 controls, per-cloud coverage, mapped commands, official NIST link |

Ask needs no AI service, API key or per-request cost: questions are embedded on the server's CPU (~2 ms)
and matched against the prebuilt index.

Config: `CLOUD_DB` (database path), `CLOUD_EMBEDDINGS`, `CLOUD_MODELS`, `CORS_ORIGINS` (comma-separated).

## Deploy to Fly.io

One container (`Dockerfile`) holds the API, the built web app, `cloud.db`, the Ask index and the model.
Production never downloads or builds anything (`HF_HUB_OFFLINE=1`); the image build fails if a data file is missing.

```bash
brew install flyctl
fly auth login                       # opens a browser
# 1. Build the data files locally (git-ignored; Fly uploads them with the build context, ~175 MB)
.venv/bin/python data/build_db.py && .venv/bin/python data/build_embeddings.py && .venv/bin/python data/build_controls.py
# 2. Create the app (pick a unique name; also updates `app` in fly.toml)
fly launch --no-deploy --copy-config --name <your-unique-name>
# 3. Build on Fly's servers and deploy
fly deploy
fly open                             # https://<your-unique-name>.fly.dev
```

Custom domain from GoDaddy: `fly certs add explorer.example.com`, then add the DNS records it prints
(a CNAME to `<app>.fly.dev` for a subdomain) in GoDaddy's DNS settings.

Sizing: Ask needs ~550 MB once loaded, so `fly.toml` asks for 1 GB. Machines stop when idle and start on the
next request (first request then takes a few seconds).
