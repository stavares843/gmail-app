# Gmail AI Sorting App

Connect one or more Gmail accounts and let AI sort the inbox: Google Gemini puts each new email in one of your categories and writes a one-line summary, the email is archived in Gmail, and you can unsubscribe from senders in bulk.

## Features

- Several Gmail accounts per user (Google OAuth)
- Your own categories, each with a description Gemini uses to sort
- Summaries, auto-archive, bulk delete
- Bulk unsubscribe: sends the `mailto:` request from your Gmail, or opens the page with a headless browser and clicks the button
- Filter by account; unsubscribe status shown on each email

Each sync reads up to 50 emails from the last 30 days.

## Stack

Next.js 14 and Tailwind (`apps/web`), Express, Passport and Playwright (`apps/api`), Prisma and Postgres (`packages/db`), Gemini (`gemini-flash-latest`). pnpm workspaces with Turbo.

## Security

- Gmail OAuth tokens are encrypted in the database (AES-256-GCM, `TOKEN_ENCRYPTION_KEY`).
- The API only accepts cookie requests from `WEB_URL`, and every route is limited to the signed-in user's data.
- Unsubscribe links come from senders, so the browser can't reach private or internal addresses, and `mailto:` links can't add mail headers.

## Run locally

You need Node 18+, pnpm 9, Docker, a Google Cloud project with the Gmail API enabled, and a [Gemini API key](https://aistudio.google.com/app/apikey).

```bash
pnpm install
docker run -d --name gmail-ai-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=gmail_ai -p 5432:5432 postgres:15

cp .env.example .env                        # DATABASE_URL for Prisma
cp apps/api/.env.example apps/api/.env      # fill in Google, Gemini and the two secrets
cp apps/web/.env.example apps/web/.env

pnpm db:generate && pnpm db:push
pnpm --filter @app/api playwright:install

pnpm --filter @app/api dev                  # http://localhost:4000
pnpm --filter @app/web dev                  # http://localhost:3000
```

Google OAuth client: type Web application, redirect URI `http://localhost:4000/auth/google/callback`. On the consent screen, add yourself as a test user; the app asks for the Gmail read, modify and send scopes.

## Tests

```bash
pnpm test
```

## Deploy

The API runs on Fly.io (`fly.toml`, Dockerfile in `apps/api`) and the web app on Vercel. On Fly, set the secrets before deploying:

```bash
fly secrets set SESSION_SECRET="$(openssl rand -base64 32)" TOKEN_ENCRYPTION_KEY="$(openssl rand -base64 32)" \
  DATABASE_URL=... GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... GOOGLE_REDIRECT_URI=... GEMINI_API_KEY=...
```

`WEB_URL` in `fly.toml` must be the Vercel URL. On Vercel, set `NEXT_PUBLIC_API_URL` to the Fly URL.

## Notes

- Google only lets test users sign in until the app passes OAuth verification.
- Unsubscribing through a web page depends on how each page is built, so some fail.

## License

MIT
