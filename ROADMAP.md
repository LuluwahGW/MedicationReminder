# Roadmap

Tick a box (`[ ]` → `[x]`) when a step is done. GitHub shows these as checkboxes.

## Done

- [x] React frontend in the repo, served by the backend
- [x] Email reminders when a dose is due (SMTP or console)
- [x] Account deletion removes medications, reminders and invites (no more 500)
- [x] Search box text visible
- [x] Finished one-time reminders cleared at the end of their day; empty medications archived

## 1. Ship what exists

- [x] Gmail SMTP set up; `--send-test` email arrived
- [x] Real reminder email arrives at its scheduled time
- [ ] Merge `feat/lovable-frontend` into `master` and push
- [ ] Update the `docs/` PDF and DOCX (remove Replit, add email reminders and MCP)

## 2. MCP server (local)

- [ ] `backend/mcp_server.py` with the `mcp` Python SDK, stdio transport
- [ ] Read tools: `list_medications`, `upcoming_doses`, `list_reminders`
- [ ] Write tool: `mark_taken` (same "taken" rule as the app)
- [ ] Pick the user from a token in an env var
- [ ] Test with MCP Inspector (`npx @modelcontextprotocol/inspector`)
- [ ] Connect to Claude Code with `claude mcp add`
- [ ] Tests for the tools
- [ ] README section with a screenshot of Claude using it

## 3. Deploy

- [ ] Choose an always-on host (a sleeping host sends no emails)
- [ ] Managed Postgres (`DATABASE_URL`)
- [ ] Set `SECRET_KEY`, `REMINDER_TIMEZONE`, `SMTP_*`, `APP_URL`
- [ ] Build the frontend into the deploy (Dockerfile or build command)
- [ ] Check outbound SMTP works on the host
- [ ] End-to-end check on Postgres
- [ ] Live URL in the README

## 4. MCP server (remote)

- [ ] Mount the MCP server on FastAPI at `/mcp` (streamable HTTP)
- [ ] OAuth sign-in so it works as a claude.ai connector
- [ ] `add_reminder` tool with a confirmation step

## 5. Reliability

- [ ] Run the reminder loop in a separate worker, or in n8n
- [ ] Timezone per user
- [ ] Email through an API provider (Resend or SendGrid)
- [ ] Alembic migrations instead of SQLite column patching

## 6. Features

- [ ] Push notifications with Firebase Cloud Messaging
- [ ] Alert the caregiver when a dose is missed
- [ ] Adherence history and a weekly summary email
- [ ] Password reset by email

## 7. Polish

- [ ] Dockerfile that also builds the frontend (one `docker run` for everything)
- [ ] Screenshots and a short demo recording in the README
- [ ] Frontend tests for the reminder and account flows
- [ ] Move the login token from `localStorage` to an httpOnly cookie
