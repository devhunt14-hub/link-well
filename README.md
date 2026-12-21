# LinkWell — Smart Networking, CRM, Meeting Alarms, Quotations & Invoices

**Every Connection Counts. Every Opportunity Matters.**

## Architecture
- **Frontend (`client/`)**: React 18, TypeScript, Tailwind CSS, React Router, TanStack Query, Zustand, Socket.IO Client, Recharts, `html5-qrcode`, `tesseract.js`, `xlsx`, PWA Service Worker + Manifest.
- **Backend (`server/`)**: Node.js, Express.js, TypeScript, Turso / libSQL (`@libsql/client`), Socket.IO, Resend, OpenAI API, PDFKit, `qrcode`, `bcryptjs`, `jsonwebtoken`, `zod`.
- **Vercel Serverless Entrypoint (`api/index.ts` + `vercel.json`)**: Runs both the React SPA (`client/dist`) and Express API (`/api/*`) in a single Vercel project.

## Deploy Both Frontend & Backend to Vercel

### Option 1: Deploy via GitHub + Vercel Dashboard
1. Push this repository to GitHub.
2. Go to [vercel.com/new](https://vercel.com/new) and import your repository.
3. Leave the **Root Directory** as `.` (project root) — Vercel will automatically read `vercel.json`.
4. Add the following **Environment Variables** in Vercel Project Settings:
   - `TURSO_DATABASE_URL` = `libsql://well-connect-sudharsanvalampuri.aws-ap-south-1.turso.io`
   - `TURSO_AUTH_TOKEN` = `<your-turso-auth-token>` (required in production!)
   - `JWT_SECRET` = `<long-random-secret-string>`
   - `CLIENT_URL` = `https://<your-vercel-domain>.vercel.app`
   - `NODE_ENV` = `production`
   - Optional: `RESEND_API_KEY`, `EMAIL_FROM`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`, `OPENAI_API_KEY`
5. Click **Deploy**.

### Option 2: Deploy via Vercel CLI
```bash
npm i -g vercel
vercel login
vercel --prod
```
Then set the environment variables above with `vercel env add <NAME> production` and redeploy (`vercel --prod`).

> **Note on Real-Time WebSockets & Persistent Background Alarms:** Vercel Serverless Functions handle all REST APIs, OTP auth, CRM, quotations, invoices, and Turso database operations. For continuous background Socket.IO WebSockets and 24/7 alarm polling, you can optionally host `server/` on Render while keeping the frontend on Vercel.

## Running Locally
```bash
npm install
npm --prefix server install
npm --prefix client install
npm run dev
```

## Running Tests & Production Build
```bash
npm test
npm run build
```

## Admin Portal Setup

### Creating the First Admin User
No hardcoded admin password is shipped in the codebase. Create (or promote) an admin account with the CLI script:
```bash
cd server
ADMIN_EMAIL=you@domain.com ADMIN_PASSWORD=StrongPassword123! ADMIN_USERNAME=admin ADMIN_NAME="Platform Admin" npx tsx src/scripts/createAdmin.ts
```

### Admin Portal Frontend Routes (requires `role = 'admin'`)
- `/admin` — Dashboard (stats, monthly signups chart, users by plan pie chart, activity trend, needs attention panel, recent signups & admin actions)
- `/admin/organizations` — Business profiles / organizations table with search, plan & status filters, pagination
- `/admin/users` — Paginated users directory with search, filters, sorting, create user, suspend/activate, plan change, soft-delete, and CSV export
- `/admin/users/:id` — Full user detail (profile, business, plan, usage stats, entity tabs, activity logs, admin audit logs, complaints, reset password, suspend, delete)
- `/admin/complaints` — Complaint moderation queue (dismiss, warn via email, suspend with reason & duration, soft-delete user)
- `/admin/app-content` — Branding, logo upload (PNG/JPG/SVG/WebP, max 1 MB, stored as data URL in `site_settings`), live landing & login previews, and CMS copy
- `/admin/settings` — Subscription plan management, OTP expiry & max attempts, read-only system status

### New Backend Routes
- `POST /api/complaints` — Authenticated user complaint submission (5/day limit, prevents duplicate open reports)
- `GET /api/admin/stats/signups?months=12` — Monthly signups time series
- `GET /api/admin/organizations` — Paginated organizations list from `business_profiles`
- `GET /api/admin/users/:id` — Full user detail with counts, activity logs, audit logs, and complaints
- `POST /api/admin/users/:id/reset-password` — Sends temporary password reset email via Resend
- `POST /api/admin/users/:id/suspend` & `POST /api/admin/users/:id/activate` — Suspension with reason/duration, cache invalidation, socket disconnect, and email notice
- `DELETE /api/admin/users/:id` — Soft-delete requiring matching `{ confirmEmail }` and blocked while open complaints exist
- `GET /api/admin/complaints`, `GET /api/admin/complaints/:id`, `PATCH /api/admin/complaints/:id`
- `POST /api/admin/uploads/logo` — Multer-validated logo upload (rate-limited, max 1 MB)
- `GET /api/admin/settings` & `PUT /api/admin/settings` — OTP configuration
