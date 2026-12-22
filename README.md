# PickMyView

An interactive 3D cricket stadium seat-view explorer and IPL 2027 ticket booking web app built with React, Three.js / React Three Fiber, Blender-generated `.glb` stadium models, and a lightweight FastAPI + SQLite booking backend.

Explore 13 Indian cricket stadiums in 3D, switch between day and night lighting, inspect stand-level and seat-level sightlines, and hold or book tickets with an 8-minute seat-lock timer.

---

## Features

- **Interactive 3D Stadiums** — Orbit around the stadium bowl, jump into stand sections, and preview the exact pitch sightline from individual seats using React Three Fiber, `@react-three/drei`, and instanced seat rendering.
- **Day & Night Atmosphere** — Toggle between daylight and floodlit night views with custom shaders, stadium lighting, and PBR textures (turf, pitch clay, concrete, PTFE membrane, brushed steel, solar glass).
- **13 Built-In Venues** — Prebuilt `.glb` models, procedural bowls, and architectural blueprints for major Indian cricket grounds (plus runtime support for adding custom stadiums stored in `localStorage`).
- **IPL 2027 Match Selection & Booking Flow** — Browse fixtures, pick seats with a max 10-ticket cap per match, hold seats for 8 minutes, confirm orders, and view digital tickets in *My Tickets*.
- **Full-Stack Persistence** — FastAPI + SQLite backend (`backend/main.py`) with a built-in Python stdlib HTTP fallback and local browser repository support.
- **Blender & Reference Asset Pipeline** — Python scripts to rebuild/export all 13 stadium `.glb` models and fetch/prepare stadium reference media.

---

## Included Stadiums

| Stadium | City | Model |
| --- | --- | --- |
| Narendra Modi Stadium | Ahmedabad | `narendra-modi-stadium.glb` |
| Wankhede Stadium | Mumbai | `wankhede-stadium.glb` |
| M. Chinnaswamy Stadium | Bengaluru | `m-chinnaswamy-stadium.glb` |
| Eden Gardens | Kolkata | `eden-gardens.glb` |
| M. A. Chidambaram Stadium (Chepauk) | Chennai | `ma-chidambaram-stadium.glb` |
| Arun Jaitley Stadium | New Delhi | `arun-jaitley-stadium.glb` |
| Rajiv Gandhi Intl Stadium | Hyderabad | `rajiv-gandhi-stadium.glb` |
| Ekana Cricket Stadium | Lucknow | `ekana-stadium.glb` |
| Sawai Mansingh Stadium | Jaipur | `sawai-mansingh-stadium.glb` |
| Mullanpur Cricket Stadium | New Chandigarh | `mullanpur-stadium.glb` |
| HPCA Stadium | Dharamsala | `hpca-stadium.glb` |
| Barsapara Cricket Stadium | Guwahati | `barsapara-stadium.glb` |
| ACA-VDCA Stadium | Visakhapatnam | `aca-vdca-stadium.glb` |

---

## Tech Stack

- **Frontend:** React 19, TypeScript 5.7, Vite 6, Tailwind CSS 4
- **3D Rendering:** Three.js (`0.174`), `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`, `n8ao`
- **Backend:** Python, FastAPI, Uvicorn, Pydantic, SQLite (`backend/pickmyview_v2.db`, gitignored)
- **3D Modeling Pipeline:** Blender Python scripts (`blender/`) exporting glTF/GLB assets to `public/models/stadiums/`

---

## Getting Started

### Prerequisites

- **Node.js** (18+ recommended) and `npm`
- **Python 3.10+** (for the booking backend)

### 1. Install Frontend Dependencies

```bash
npm install
```

### 2. Set Up & Run the Backend (Optional for full API persistence)

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
npm run dev:backend
```

The backend runs on `http://127.0.0.1:8787`. Vite proxies `/api` requests to it automatically during development.

### 3. Start the Frontend Dev Server

```bash
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`).

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run dev:backend` | Run the FastAPI + SQLite booking backend (`.venv/bin/python backend/main.py`) |
| `npm run validate:stadiums` | Validate all stadium configs in `src/data/stadiums/` |
| `npm run build` | Validate stadiums, type-check (`tsc -b`), and build for production |
| `npm run preview` | Preview the production build locally |
| `npm run fetch:refs` | Fetch and stitch stadium reference media (`scripts/fetch-and-stitch-refs.mjs`) |
| `npm run create:stadium` | Generate a stadium from reference assets (`scripts/create_stadium_from_refs.py`) |

---

## Backend API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check |
| `GET` | `/api/matches/{match_id}/state` | Fetch booked, user-held, and other-held seats for a match |
| `POST` | `/api/matches/{match_id}/holds` | Place or refresh an 8-minute seat hold (up to 10 seats/match) |
| `DELETE` | `/api/matches/{match_id}/holds` | Release active seat holds for the client |
| `POST` | `/api/matches/{match_id}/confirm` | Confirm held seats and create a digital ticket order |
| `GET` | `/api/tickets` | List confirmed ticket orders |
| `POST` | `/api/matches/{match_id}/reset` | Reset seat holds and bookings for a match |

---

## Project Structure

```text
PickMyView/
├── assets/                  # PBR textures & stadium plan images
├── backend/                 # FastAPI + SQLite booking API
│   ├── main.py
│   └── requirements.txt
├── blender/                 # Blender Python generators & GLB exporter
│   ├── common_arch.py
│   ├── export_and_verify.py
│   ├── materials.py
│   ├── rebuild_all_stadiums.py
│   └── stadiums/            # Per-stadium Blender scripts (13 venues)
├── public/
│   ├── models/stadiums/     # Exported .glb 3D stadium models
│   ├── stadium-media/       # Overview & panorama media per venue
│   └── stadium-references/  # Reference stills, storyboards & walkthroughs
├── scripts/                 # Reference download & stadium creation scripts
└── src/
    ├── components/          # 3D scene, camera rig, HUD & modals
    │   └── stadium/         # Field, bowl, instanced seats, lighting, shaders
    ├── data/
    │   ├── architecture/    # Stadium blueprint data & docs
    │   ├── ipl2027/         # Schedule & team data
    │   └── stadiums/        # Venue configs, registry & validator
    ├── pages/               # HomePage
    ├── services/            # Booking API & local repository layer
    ├── types/               # TypeScript venue/seat types
    └── utils/               # PBR texture generators & custom shaders
```

---

## Note on Local Assets

The following folders are intentionally excluded in `.gitignore` to keep the repository lightweight:

- `node_modules/`, `dist/`, `.venv/`
- `backend/*.db` (runtime SQLite database, created automatically)
- `tmp/` (local verification renders)
- `assets/stadium-refs/` (large raw reference image archive)
