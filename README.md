# Indeed Job Assistant — Chrome Extension

AI-powered Indeed job search assistant. Scrapes jobs, evaluates fit with OpenAI, generates cover letter drafts, and assists with form filling. Human-in-the-loop: extension fills fields, you click submit.

## Quick Start

```bash
npm install
npm run dev          # HMR dev mode — opens Chrome with extension loaded
npm run build        # Production build → .output/chrome-mv3/
npm run compile      # Type-check only (vue-tsc --noEmit)
```

### Load Unpacked (manual)

1. `npm run build`
2. Open `chrome://extensions` → Enable Developer Mode
3. Click **Load unpacked** → select `.output/chrome-mv3/`

## Configure Settings

1. Click the extension icon → **⚙ Settings** (or right-click icon → Options)
2. Enter your **OpenAI API key** and select a model
3. Set your **Indeed search URL** (the URL you normally search on Indeed)
4. Add interested/disliked technologies, rate thresholds, custom prompt instructions
5. Settings auto-save on change

## How It Works

1. **Scan** — Background alarm (or manual "Scan Now") opens your Indeed search URL and scrapes job listings
2. **Evaluate** — Each new job is sent to OpenAI for fit analysis (approved/rejected + reasoning)
3. **Draft** — Approved jobs get a tailored cover letter draft
4. **Review** — Side panel shows all jobs with status filters; click a job to open the full detail editor
5. **Apply** — Open the job page, click "Fill Apply Form" to auto-fill, then submit manually

## Project Structure

```
src/
  types/index.ts                  — Domain models, enums, message types
  utils/
    storage.ts                    — Typed WXT storage items + CRUD helpers
    openai.ts                     — AI evaluation & refinement prompts
  entrypoints/
    background.ts                 — Alarm orchestration, scan pipeline, message bus
    indeed-scraper.content.ts     — Content script: DOM scraper + form filler
    sidepanel/                    — Side panel UI (job inbox, filters, search)
    options/                      — Settings/admin page
    popup/                        — Quick-action popup
    job-detail/                   — Full-page job editor + apply prep
  assets/main.css                 — Tailwind v4 + utility classes
```

## Permissions

| Permission | Why |
|---|---|
| `storage` | Local persistence of jobs + settings |
| `alarms` | Periodic background scanning |
| `tabs` | Open/reuse Indeed tabs for scraping |
| `sidePanel` | Side panel UI |
| `activeTab` | Content script interaction |
| `*://*.indeed.com/*` | Host permission for scraping + form fill |
