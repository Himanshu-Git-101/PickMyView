<div align="center">

# 🏟️ PickMyView

**See the match before you book the seat.**

An interactive **3D cricket stadium seat-view explorer** and **IPL 2027 ticket booking app** powered by React Three Fiber, Blender-crafted `.glb` stadiums, custom day/night shaders, and a FastAPI + SQLite booking engine.

<p>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Three.js-0.174-000000?style=for-the-badge&logo=three.js&logoColor=white" alt="Three.js" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/FastAPI-0.128-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/Blender-GLB%20Pipeline-F5792A?style=for-the-badge&logo=blender&logoColor=white" alt="Blender" />
</p>

<p>
  <a href="#-features">Features</a> •
  <a href="#-stadium-gallery">Gallery</a> •
  <a href="#-architecture">Architecture</a> •
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-13-built-in-stadiums">Stadiums</a> •
  <a href="#-api-reference">API</a>
</p>

<br />

<img src="public/stadium-media/narendra-modi-stadium/overview.jpg" alt="Narendra Modi Stadium overview" width="100%" />

</div>

---

## Why PickMyView?

Buying stadium tickets usually means guessing from a flat 2D map. **PickMyView** puts you inside the bowl instead — orbit high above the floodlights, drop into any stand, click a seat, check the exact sightline to the pitch, and lock up to **10 seats for 8 minutes** while you check out.

---

## ✨ Features

| | Feature | What it does |
| :-: | --- | --- |
| 🎥 | **True 3D Seat Sightlines** | Orbit the stadium, dive into stand sections, and preview the view directly from individual instanced seats. |
| 🌗 | **Day & Night Atmosphere** | Switch between bright daylight and floodlit night matches with custom shaders, dynamic lighting, and PBR materials. |
| 🧱 | **Real PBR Surfaces** | Textured Bermuda turf, pitch clay, precast concrete, PTFE roof membrane, brushed steel, and solar glass. |
| 🏟️ | **13 Indian Cricket Venues** | Prebuilt Blender `.glb` models, procedural bowls, blueprints, and runtime support for adding custom stadiums (`localStorage`). |
| 🎟️ | **IPL 2027 Booking Flow** | Browse fixtures, hold seats with an **8-minute TTL lock**, enforce a **10-ticket cap per match**, confirm orders, and view digital tickets. |
| ⚡ | **Full-Stack Persistence** | FastAPI + SQLite backend with a built-in Python stdlib HTTP fallback and local browser repository layer. |

---

## 📸 Stadium Gallery

<table>
  <tr>
    <td align="center" width="50%">
      <img src="public/stadium-media/wankhede-stadium/overview.jpg" alt="Wankhede Stadium" />
      <br /><strong>Wankhede Stadium</strong> · Mumbai
    </td>
    <td align="center" width="50%">
      <img src="public/stadium-media/eden-gardens/overview.jpg" alt="Eden Gardens" />
      <br /><strong>Eden Gardens</strong> · Kolkata
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="public/stadium-media/m-chinnaswamy-stadium/overview.jpg" alt="M. Chinnaswamy Stadium" />
      <br /><strong>M. Chinnaswamy Stadium</strong> · Bengaluru
    </td>
    <td align="center" width="50%">
      <img src="public/stadium-media/ma-chidambaram-stadium/overview.jpg" alt="M. A. Chidambaram Stadium" />
      <br /><strong>M. A. Chidambaram Stadium</strong> · Chennai
    </td>
  </tr>
</table>

---

## 🧩 Architecture

```mermaid
flowchart LR
    subgraph Client["Frontend (React 19 + Vite 6)"]
        UI["Booking HUD & Modals"]
        R3F["3D Scene\n(React Three Fiber + Three.js)"]
        Data["Venue Registry & IPL 2027 Fixtures"]
        Repo["Booking Repository\n(API / Local Fallback)"]
    end

    subgraph Assets["3D & Media Pipeline"]
        Blender["Blender Python Scripts\n(blender/)"] --> GLB["13 Stadium .glb Models\n(public/models/stadiums/)"]
        Scripts["Ref Scripts\n(scripts/)"] --> Media["Panoramas & Stills\n(public/stadium-media/)"]
    end

    subgraph Backend["Booking API (127.0.0.1:8787)"]
        FastAPI["FastAPI + Uvicorn\n(stdlib HTTP fallback)"]
        SQLite[("SQLite\npickmyview_v2.db")]
        FastAPI --> SQLite
    end

    GLB --> R3F
    Media --> UI
    Data --> R3F
    Data --> UI
    UI --> Repo
    Repo -->|"/api proxy"| FastAPI
```

---

## 🚀 Quick Start

### Prerequisites
- **Node.js 18+** & `npm`
- **Python 3.10+** (for the booking backend)

### 1. Clone & install frontend packages

```bash
git clone https://github.com/Himanshu-Git-101/PickMyView.git
cd PickMyView
npm install
```

### 2. Start the booking backend *(optional — enables API persistence)*

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
npm run dev:backend
```

> Runs on `http://127.0.0.1:8787`. Vite automatically proxies `/api/*` requests during development.

### 3. Launch the app

```bash
npm run dev
```

Open the URL printed in your terminal (usually `http://localhost:5173`) and pick a stadium.

---

## 🏟️ 13 Built-In Stadiums

<details>
<summary><strong>Click to expand the full venue list</strong></summary>

<br />

| # | Stadium | City | GLB Model |
| :-: | --- | --- | --- |
| 1 | Narendra Modi Stadium | Ahmedabad | `narendra-modi-stadium.glb` |
| 2 | Wankhede Stadium | Mumbai | `wankhede-stadium.glb` |
| 3 | M. Chinnaswamy Stadium | Bengaluru | `m-chinnaswamy-stadium.glb` |
| 4 | Eden Gardens | Kolkata | `eden-gardens.glb` |
| 5 | M. A. Chidambaram Stadium (Chepauk) | Chennai | `ma-chidambaram-stadium.glb` |
| 6 | Arun Jaitley Stadium | New Delhi | `arun-jaitley-stadium.glb` |
| 7 | Rajiv Gandhi Intl Stadium | Hyderabad | `rajiv-gandhi-stadium.glb` |
| 8 | Ekana Cricket Stadium | Lucknow | `ekana-stadium.glb` |
| 9 | Sawai Mansingh Stadium | Jaipur | `sawai-mansingh-stadium.glb` |
| 10 | Mullanpur Cricket Stadium | New Chandigarh | `mullanpur-stadium.glb` |
| 11 | HPCA Stadium | Dharamsala | `hpca-stadium.glb` |
| 12 | Barsapara Cricket Stadium | Guwahati | `barsapara-stadium.glb` |
| 13 | ACA-VDCA Stadium | Visakhapatnam | `aca-vdca-stadium.glb` |

</details>

---

## 🛠️ Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run dev:backend` | Run the FastAPI + SQLite backend (`.venv/bin/python backend/main.py`) |
| `npm run validate:stadiums` | Validate all 13 stadium configs in `src/data/stadiums/` |
| `npm run build` | Validate stadiums, type-check (`tsc -b`), and build for production |
| `npm run preview` | Preview the production build locally |
| `npm run fetch:refs` | Fetch and stitch reference imagery (`scripts/fetch-and-stitch-refs.mjs`) |
| `npm run create:stadium` | Build a stadium config from references (`scripts/create_stadium_from_refs.py`) |

---

## 🔌 API Reference

| Method | Endpoint | Purpose |
| :-: | --- | --- |
| `GET` | `/api/health` | Health check |
| `GET` | `/api/matches/{match_id}/state` | Get booked, your held, and others' held seats |
| `POST` | `/api/matches/{match_id}/holds` | Hold or refresh seats (8-min TTL, max 10 seats/match) |
| `DELETE` | `/api/matches/{match_id}/holds` | Release your active holds |
| `POST` | `/api/matches/{match_id}/confirm` | Confirm held seats & generate a digital ticket order |
| `GET` | `/api/tickets` | List all confirmed ticket orders |
| `POST` | `/api/matches/{match_id}/reset` | Reset holds and bookings for a match |

---

## 📂 Project Layout

<details>
<summary><strong>Click to expand directory tree</strong></summary>

<br />

```text
PickMyView/
├── assets/                  # PBR textures & stadium plan images
├── backend/                 # FastAPI + SQLite booking server (port 8787)
│   ├── main.py
│   └── requirements.txt
├── blender/                 # Blender Python generators & GLB export pipeline
│   ├── common_arch.py
│   ├── export_and_verify.py
│   ├── materials.py
│   ├── rebuild_all_stadiums.py
│   └── stadiums/            # Per-stadium geometry builders (13 venues)
├── public/
│   ├── models/stadiums/     # Exported .glb 3D stadium models
│   ├── stadium-media/       # Overviews & stand panoramas
│   └── stadium-references/  # Reference stills, storyboards & walkthroughs
├── scripts/                 # Reference download & stadium generation tools
└── src/
    ├── components/          # 3D scene, camera rig, HUD & ticket modals
    │   └── stadium/         # Field, bowl, instanced seats, lighting & shaders
    ├── data/
    │   ├── architecture/    # Stadium blueprints & docs
    │   ├── ipl2027/         # Schedule & team configs
    │   └── stadiums/        # Venue definitions, registry & validator
    ├── pages/               # HomePage
    ├── services/            # Booking API client & local fallback repository
    ├── types/               # TypeScript venue & seat types
    └── utils/               # PBR texture generators & custom shaders
```

> **Note:** `node_modules/`, `dist/`, `.venv/`, `backend/*.db`, `tmp/`, and `assets/stadium-refs/` are gitignored to keep the repo fast to clone.

</details>

---

<div align="center">

Built by **[Himanshu-Git-101](https://github.com/Himanshu-Git-101)**

</div>
