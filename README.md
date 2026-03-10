# Meeting Insight Orchestrator

Meeting Insight Orchestrator is an AI-enabled workflow application for turning Webex recordings and transcripts into structured, LLM-ready meeting outputs.

It reduces a repetitive manual sequence into a focused 4-step flow:

1. Connect Webex
2. Load meetings
3. Open a transcript workspace
4. Copy the prepared prompt + transcript into your approved LLM client

Designed and built by Michael Joyce.

## Why It Exists

- Shortens a high-friction meeting review workflow into a fast local operator flow.
- Keeps Webex credentials out of frontend code paths.
- Stores secrets locally on the machine running the app.
- Supports both single-meeting review and bulk transcript export.

## Core Capabilities

- Webex meeting listing with quick date windows and advanced filters
- On-demand transcript retrieval and local caching
- Prompt template editing with reset-to-default behavior
- One-click copy + open flow for external LLM clients
- Bulk transcript export for all visible or selected meetings
- Local-only settings and encrypted credential storage

## Architecture

- Frontend: Next.js + TypeScript in [`/Users/mijoyce/Code/2026/GetTranscript/ui`](/Users/mijoyce/Code/2026/GetTranscript/ui)
- Backend: FastAPI + Python in [`/Users/mijoyce/Code/2026/GetTranscript/backend`](/Users/mijoyce/Code/2026/GetTranscript/backend)
- Persistence: local SQLite cache + encrypted local secrets file
- Runtime: recommended local script or optional container startup

## Prerequisites

- Node.js 20+
- npm 10+
- Python 3.11+
- A Webex account with access to recordings and transcripts
- A Webex OAuth integration if you want in-app login instead of a temporary developer token
- Optional: Docker Compose or Podman for containerized startup

## Installation

```bash
git clone <your-repo-url>
cd GetTranscript
cp .env.example .env
```

Then update `.env` with your own Webex OAuth client values.

## Environment Variables

Create a local `.env` file from [`.env.example`](/Users/mijoyce/Code/2026/GetTranscript/.env.example). Do not commit it.

| Variable | Required | Purpose | Local default |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_API_BASE` | No | Frontend base URL for the backend API | `http://localhost:8765/api` |
| `CORS_ALLOW_ORIGINS` | No | Comma-separated frontend origins allowed by the backend | `http://localhost:3000,http://localhost:3001` |
| `WEBEX_CLIENT_ID` | Yes for OAuth login | Webex OAuth client ID | Placeholder only |
| `WEBEX_CLIENT_SECRET` | Yes for OAuth login | Webex OAuth client secret | Placeholder only |
| `WEBEX_OAUTH_REDIRECT_URI` | No | Redirect URI registered in your Webex integration | `http://127.0.0.1:8765/oauth/webex/callback` |
| `WEBEX_OAUTH_SCOPES` | No | Space-delimited Webex scopes used for login | See `.env.example` |
| `WEBEX_UI_REDIRECT_ON_SUCCESS` | No | Frontend route to return to after OAuth completes | `http://localhost:3001/settings` |

Notes:

- If you prefer not to use `.env` for OAuth credentials, you can save the Webex App ID and App Secret in the Settings UI. They are stored encrypted on the local machine.
- The Webex temporary token flow and custom LLM client URL are configured in the app UI, not in `.env`.

## Recommended Local Run

The fastest clean-start path is the local script:

```bash
bash scripts/run_local.sh
```

That script will:

- create a backend virtual environment if needed
- install backend dependencies
- install frontend dependencies with `npm ci` if needed
- start the API on `http://localhost:8765`
- start the UI on `http://localhost:3001`

## Optional Container Run

Docker Compose:

```bash
docker compose up --build
```

Podman Compose:

```bash
podman compose -f podman-compose.yml up --build
```

Stop either stack with the matching `down` command.

## First-Run Flow

1. Open `http://localhost:3001/settings`
2. Connect Webex
   You can use either a temporary developer token or full OAuth login
3. Click the built-in Webex connection test
4. Open `Meetings`
5. Choose a meeting and open its workspace
6. Review the transcript artifact
7. Use the copy-and-open action to move the prepared payload into your approved LLM client

## How The Workflow Works

1. The backend lists Webex recordings and related meeting metadata.
2. The UI shows a compact operator table with recording access, password, transcript state, and actions.
3. When a meeting workspace is opened, the backend fetches or reuses a cached transcript artifact.
4. The saved prompt template is combined with the transcript artifact.
5. The combined output is copied locally for the user to paste into an external LLM client.

## Project Structure

- [`/Users/mijoyce/Code/2026/GetTranscript/backend`](/Users/mijoyce/Code/2026/GetTranscript/backend): FastAPI routes, Webex client, transcript formatting, local storage
- [`/Users/mijoyce/Code/2026/GetTranscript/ui`](/Users/mijoyce/Code/2026/GetTranscript/ui): Next.js application and operator UI
- [`/Users/mijoyce/Code/2026/GetTranscript/scripts`](/Users/mijoyce/Code/2026/GetTranscript/scripts): local startup helper
- [`/Users/mijoyce/Code/2026/GetTranscript/docs`](/Users/mijoyce/Code/2026/GetTranscript/docs): publish checklist and screenshot placeholders

## Troubleshooting

- `npm run lint` prompts for setup
  Use the checked-in ESLint config in this repo. If you still see the prompt, remove local tool caches and rerun from [`/Users/mijoyce/Code/2026/GetTranscript/ui`](/Users/mijoyce/Code/2026/GetTranscript/ui).

- Webex login does not start
  Verify `WEBEX_CLIENT_ID` and `WEBEX_CLIENT_SECRET` are set in `.env` or saved in Settings.

- Webex login returns `invalid_scope`
  Confirm your Webex integration includes:
  `spark:kms`, `spark:people_read`, `meeting:schedules_read`, `meeting:participants_read`, `meeting:transcripts_read`, `meeting:recordings_read`

- Meetings page stays empty
  Test the Webex connection in Settings first, then retry the meetings page.

- A meeting opens but no transcript appears
  Some recordings do not have a Webex transcript published yet. Use the workspace troubleshooting details to confirm availability.

- Ports are already in use
  Stop any older local run or compose stack already using `3001` or `8765` before restarting.

## Local Data Handling

- Secrets are stored encrypted on the local machine.
- Transcript artifacts and meeting metadata are cached locally.
- New installs use the Meeting Insight Orchestrator application support folder.
- Existing local installs may continue using the earlier local app data folder name for compatibility.
- Container runs store data in the named application volume defined in the compose files.

## Screenshots

Screenshot placeholders live under [`/Users/mijoyce/Code/2026/GetTranscript/docs/screenshots`](/Users/mijoyce/Code/2026/GetTranscript/docs/screenshots).

Suggested captures:

- Settings page with both connection paths visible
- Meetings table with transcript states and actions
- Meeting workspace with transcript artifact and actions
- Connected-account header state

## Future Improvements

- CI for lint, typecheck, build, and release gating
- More granular transcript diagnostics and retry workflows
- Team-level configuration for shared prompt templates
- Optional deployment profile beyond local-first usage

## License

This project is released under the MIT License. See [LICENSE](/Users/mijoyce/Code/2026/GetTranscript/LICENSE).
