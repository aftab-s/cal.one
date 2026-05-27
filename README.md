# cal.one

cal.one is a calm, unified productivity hub that brings events, tasks, and reminders from multiple providers into one minimal interface.

## Phase 1 MVP

This repository currently contains the web application MVP for:

- A unified dashboard with `Today`, `Week`, and `Agenda` views
- Provider-aware account linking and unlinking
- Merged tasks and events across Google and Microsoft sources
- Global search plus provider, type, status, source, and date filters
- Create, edit, delete, complete, and reschedule flows for tasks and events
- Light and dark themes with a quiet visual system

## Stack

- Next.js
- React
- TypeScript
- Tailwind CSS
- Framer Motion

## Current integration approach

The app is intentionally scaffolded around a unified item model and connected account model. The current data layer is mocked so the interface, UX, and core product behavior can be validated before wiring real provider APIs.

That means the next implementation layer is straightforward:

1. Replace `lib/mock-data.ts` with server-backed provider adapters.
2. Add OAuth flows for Google and Microsoft.
3. Store encrypted access and refresh tokens on the backend.
4. Run background sync jobs to normalize provider data into the unified model.
5. Push mutations from the dashboard back to the source provider.

## Getting started

Install dependencies and run the app:

```bash
npm install
npm run dev
```

Then open `http://localhost:3000`.
