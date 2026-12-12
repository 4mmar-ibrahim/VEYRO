# Deploy VEYRO on Vercel and Supabase

Use three Vercel projects from the same private Git repository. Enable **Include source files outside the Root Directory** for the API so the build can read the workspace lockfile. Use Node.js 24 and set `ENABLE_EXPERIMENTAL_COREPACK=1` on both Node projects so they use the pnpm version pinned in the workspace.

| Vercel project | Root directory | Framework |
| --- | --- | --- |
| Web | Repository root | Next.js |
| API | `apps/api` | NestJS |
| Chatbot | `apps/chatbot` | FastAPI |

Assign stable production URLs before configuring the projects. The API and chatbot URLs must accept server-to-server calls. The chatbot gateway checks its own bearer token. Configure Production environment variables before deploying. Keep local `.env` files, virtual environments, and build output out of Git.

## Supabase

Create a project and disable the **Data API** in its settings. VEYRO accesses PostgreSQL through Prisma and uses its own authentication. Do this before creating the VEYRO tables so they are never available through the Supabase generated API. Place Supabase and the API Function in nearby regions.

Set the API's `DATABASE_URL` to the Supabase **Transaction pooler** connection on port 6543 with `pgbouncer=true&connection_limit=1&sslmode=require` in the query string. Use a dedicated database login, keep its URL in Vercel secrets, and use the URL-encoded form of special characters in the password.

Before the first deployment and before a release that needs new database migrations, set `DATABASE_URL` in a separate migration shell to the **Session pooler** connection on port 5432, with `sslmode=require`. From the repository root run:

```powershell
pnpm db:migrate
```

The migration command inherits the shell URL. Keep the transaction URL configured on the running API. A fresh database starts empty. Existing records need a separate migration or restore plan. If migrating encrypted VINs, carry over their original `VIN_ENCRYPTION_KEY`.

## Vercel environment variables

### Web

```dotenv
NEXT_PUBLIC_VEYRO_DATA_SOURCE=api
NEXT_PUBLIC_VEYRO_API_URL=/api/v1
VEYRO_API_ORIGIN=https://your-api.vercel.app
```

The web project forwards `/api/v1/*` to the API. The browser stays on the web origin so the web middleware can see the HttpOnly session cookies. Change `VEYRO_API_ORIGIN` and redeploy if the API production hostname changes.

#### Nearby services and PWA

Set `GOOGLE_MAPS_API_KEY` on the web project as a server secret. Enable **Places API (New)** for Nearby Search, routing summaries, and Place Photos, and **Geocoding API** for manual address entry. Keep any APIs used by the existing workshop directory enabled. Set a separate `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` restricted to Maps JavaScript API and your production web referrer. Apply API restrictions and usage quotas to the server credential, and add IP restrictions when the deployment has stable outbound IPs.

The nearby finder sorts the closest candidates returned by Google using driving distance, shows up to ten per category, and renders places without route data after ranked results. The existing bookable workshop directory remains accessible. Verify location permission, address entry, directions and attribution on the deployed domain. The homepage app install section uses the browser install prompt when supported. Check Safari’s Add to Home Screen flow on iOS.

### API

```dotenv
NODE_ENV=production
DATABASE_URL=<Supabase transaction pooler URL>
JWT_SECRET=<unique random secret of at least 32 characters>
VIN_ENCRYPTION_KEY=<separate random secret of at least 32 characters>
CORS_ORIGIN=https://your-web.vercel.app
API_TRUST_PROXY_HOPS=1
AUTH_COOKIE_SECURE=true
AUTH_COOKIE_SAME_SITE=lax
CHATBOT_API_URL=https://your-chatbot.vercel.app/veyro/diagnostic-chat
CHATBOT_PROVIDER_MODE=veyro_rag
CHATBOT_API_KEY=<shared gateway token>
CHATBOT_TIMEOUT_MS=12000
```

Use the actual stable web origin, with no trailing slash. If enabling password reset delivery, set `PASSWORD_RESET_CHANNEL`, `PASSWORD_RESET_DELIVERY_URL`, `PASSWORD_RESET_DELIVERY_TOKEN`, and `PASSWORD_RESET_WEB_ORIGIN` for the deployed email/SMS gateway and web origin. On a new database, create the first Owner with `pnpm api:bootstrap-owner` from a trusted shell configured for the target database and the bootstrap credentials.

### Chatbot

```dotenv
OPENAI_BASE_URL=https://api.5abeer.ai/v1
OPENAI_MODEL=gpt-6.2-sol
OPENAI_API_KEY=<Khabeer API key>
VEYRO_GATEWAY_TOKEN=<same value as API CHATBOT_API_KEY, at least 32 characters>
```

Keep the Khabeer key in the chatbot project only. The existing FastAPI service loads the diagnostic dataset from the repository at startup.

## Verify the deployment

For optional Google sign-in, create a Google OAuth Web application and allow the public web URL ending in `/api/v1/auth/google/callback` as an authorized redirect URI. Set `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and `GOOGLE_OAUTH_REDIRECT_URI` on the API project. The redirect origin must match an entry in `CORS_ORIGIN`. Existing users sign in with their password and link Google on the authentication page. Google registration creates driver accounts. Admin and Owner accounts use the restricted staff login.

1. Check `/health` on the chatbot and `/api/v1/health` on the web origin. Confirm the configured model and the API's PostgreSQL status.
2. From the public web origin, sign in, reload a protected page, refresh the session, and log out. Confirm session cookies are Secure, HttpOnly and scoped to the web hostname.
3. With two test accounts, check ownership of vehicles and scans. Exercise bookings and expenses and confirm results persist after a page reload.
4. Send an Arabic message, an English message, and a question from a saved simulated scan. The assistant API response should report `gpt-6.2-sol`, and the corresponding requests should show in Khabeer usage.
5. If recovery is enabled, complete a reset with a test email or phone. Auth and chatbot limits currently live in each API instance. To enforce a single shared quota across Vercel instances, use shared storage for the counters before relying on those limits for production abuse control.
