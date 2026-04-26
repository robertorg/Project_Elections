# Frontend — Peru Electoral Data Analytics Platform

React 19 + TypeScript single-page application built with Vite. Displays live Peruvian election results with interactive geographic visualizations, probabilistic predictions, historical time-series charts, and an AI chat interface powered by the backend's RAG system.

---

## Structure

```
Frontend/
├── index.html                      # HTML entry point (SEO meta, Open Graph tags)
├── vite.config.ts                  # Build config, Tailwind plugin, /api proxy to backend
├── .env.example                    # Environment variable template
├── public/
│   ├── favicon.svg
│   ├── peru-departamentos.geojson  # GeoJSON for D3-geo choropleth map layer
│   ├── partidos/                   # Party logo images (00000001.jpg ...)
│   ├── robots.txt
│   └── sitemap.xml
└── src/
    ├── main.tsx                    # React root, mounts <App />
    ├── App.tsx                     # Router, layout, document title management
    ├── index.css                   # Global styles and CSS custom properties
    ├── types/
    │   └── election.ts             # Shared TypeScript interfaces, candidate colors, party visuals
    ├── hooks/
    │   └── useElectionData.ts      # Data fetching and polling hook (live refresh)
    ├── components/
    │   ├── Navbar.tsx
    │   ├── CandidateCard.tsx
    │   ├── ElectionMap.tsx         # D3-geo choropleth map component
    │   ├── DiffEvolutionChart.tsx  # Lead/gap evolution chart (Recharts)
    │   ├── TimelineChart.tsx       # Vote share over time (Recharts)
    │   └── SeoBlock.tsx
    └── pages/
        ├── Dashboard.tsx           # Home — overview of all elections
        ├── MapPage.tsx             # Interactive geographic map with drill-down
        ├── CandidatosPage.tsx      # Candidate profiles and vote shares
        ├── PrediccionPage.tsx      # Monte Carlo prediction results and probability display
        ├── HistorialPage.tsx       # Historical snapshot browser
        ├── ChatPage.tsx            # AI assistant (RAG-powered, streaming SSE)
        ├── ActasPage.tsx           # Browse official acta (ballot sheet) images
        ├── APIPage.tsx             # API reference documentation
        ├── UbigeoPage.tsx          # UBIGEO administrative code lookup
        ├── AboutPage.tsx           # Project information
        └── NotFound.tsx            # 404 fallback
```

---

## Pages & Data Visualizations

| Route | Page | Data displayed |
|---|---|---|
| `/` | Dashboard | Live vote totals across all five election types; actas-counted progress |
| `/mapa` | Electoral Map | D3-geo choropleth of Peru by department; click to drill into provinces and districts |
| `/candidatos` | Candidates | Per-candidate vote counts, percentages, party logos, and ranking |
| `/prediccion` | Predictions | Monte Carlo simulation output: probability each candidate finishes 1st or 2nd, with confidence display |
| `/historial` | History | Snapshot timeline browser; shows how results evolved as ballots were counted |
| `/chat` | AI Assistant | Streaming chat interface backed by RAG — responses are grounded in real-time election data |
| `/actas` | Acta Browser | File browser for downloaded official ONPE ballot sheets (PDFs organized by geography/election type) |
| `/API_DOCS` | API Docs | Interactive documentation for the backend REST API |
| `/ubigeo` | UBIGEO Reference | Lookup table for Peru's 1,800+ administrative geographic codes |
| `/about` | About | Project methodology and data source information |

---

## Key Components

### `ElectionMap.tsx`
- Renders a D3-geo choropleth of Peru's 25 departments + Callao using `peru-departamentos.geojson`.
- Color encodes vote share for a selected candidate.
- Supports click-through drill-down to provinces and districts by fetching geographic data on demand from the backend.

### `TimelineChart.tsx` and `DiffEvolutionChart.tsx`
- Built with Recharts.
- `TimelineChart` shows vote-share evolution across all candidates as actas percentage increases.
- `DiffEvolutionChart` plots the margin between first and second place over time, making lead changes visible at a glance.

### `useElectionData.ts`
- Custom React hook that polls the backend at a configurable interval.
- Handles loading/error states and provides typed data to all pages.
- Designed to be easy to swap for a WebSocket implementation if needed.

---

## Key Dependencies

| Package | Purpose |
|---|---|
| `react` 19 | UI framework |
| `react-router-dom` 7 | Client-side routing |
| `tailwindcss` 4 | Utility-first CSS |
| `recharts` | Chart components (timeline, diff evolution) |
| `d3-geo` | Geographic projections for the choropleth map |
| `react-markdown` | Renders markdown in the AI chat page |
| `lucide-react` | Icon set |

---

## Environment Variables

Copy `.env.example` to `.env.local`:

```
VITE_API_BASE=/api
VITE_API_TARGET=http://localhost:8000
```

`VITE_API_BASE` is the URL prefix used for all API calls. In development, Vite proxies requests to `VITE_API_TARGET`. In production, a reverse proxy (e.g., Nginx) handles routing.

---

## Development

```bash
npm install
npm run dev      # start dev server with HMR at http://localhost:5173
npm run build    # production build to dist/
npm run preview  # preview the production build locally
```
