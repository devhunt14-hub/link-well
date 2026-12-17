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
