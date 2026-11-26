# Pill Time Gentle Nudge

Web frontend for the Medication Reminder API (see the repository root README).
Backend: the FastAPI app in `../backend` (default API address `http://127.0.0.1:8000`).

This project was built with [Lovable](https://lovable.dev).

> **Where this code lives:** this folder is a copy of https://github.com/LuluwahGW/LovableFE,
> the repository Lovable syncs with, adapted for this monorepo: the build is a single-page app
> (`spa: { enabled: true }` in `vite.config.ts`) and the API base URL can be set with
> `VITE_API_BASE_URL`. `../scripts/build-frontend.sh` builds it into `../backend/static/`
> (git-ignored) so the backend can serve it. Edits made in the Lovable editor land in the LovableFE repo,
> not here; copy them over and re-apply those two changes.

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/ed0a0e0a-e5ba-447c-a016-6cbc9650a98b).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
