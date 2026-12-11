# GrainGuard AI — Production Deployment Guide

To get sub-second API speeds in production, host the **FastAPI backend** in the same geographic region as your **Supabase** project and deploy the **Next.js frontend** on Vercel.

---

## Step 1: Push Repository to GitHub
Make sure `.env` and `.env.local` remain untracked (verified via `git status`):
```powershell
git init
git add .
git commit -m "chore: prepare GrainGuard AI for production deployment"
git remote add origin <your-github-repo-url>
git push -u origin main
```

---

## Step 2: Deploy FastAPI Backend (Render / Railway / Fly.io)
Using **Render** (`render.yaml` Blueprint is included at repo root):
1. Open [Render Dashboard](https://dashboard.render.com/) -> **New +** -> **Blueprint** and select your GitHub repository.
2. Choose the region closest to your Supabase database region.
3. Set the secret environment variables in Render (`sync: false` keys):
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPABASE_JWT_SECRET` (optional fallback if HS256 tokens are ever used)
   - `LLM_API_KEY` (your Groq API key)
   - `CORS_ORIGINS` = `https://your-vercel-app.vercel.app`
   - `CORS_ORIGIN_REGEX` = `https://.*\\.vercel\\.app` (optional, for preview deployments)
4. Verify live health endpoint: `https://<your-backend-domain>/api/v1/health` -> `"status": "ok"`.

---

## Step 3: Deploy Next.js Frontend (Vercel)
1. Open [Vercel Dashboard](https://vercel.com/new) and import your GitHub repository.
2. Set **Root Directory** to `frontend`.
3. Add Environment Variables:
   - `NEXT_PUBLIC_SUPABASE_URL` = your Supabase URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = your Supabase publishable/anon key
   - `NEXT_PUBLIC_API_BASE_URL` = `https://<your-backend-domain>` (no trailing slash)
4. Click **Deploy** and copy your live `.vercel.app` URL.

---

## Step 4: Final Cross-Link & Supabase Auth Redirects
1. Update `CORS_ORIGINS` on Render/Railway to match your exact `https://<your-vercel-app>.vercel.app` URL.
2. In **Supabase Dashboard -> Authentication -> URL Configuration**:
   - **Site URL:** `https://<your-vercel-app>.vercel.app`
   - **Redirect URLs:** add `https://<your-vercel-app>.vercel.app/**`
3. Open your live Vercel URL, register or sign in, create a storage unit & grain batch, and run a simulation scenario to confirm the complete flow for your CEO demo.
