# Attendly

Student Attendance & Campus Identity application built with **Next.js (App Router + API Routes)**, **TypeScript**, **Tailwind CSS**, and **Supabase** (Auth, PostgreSQL + RLS, Storage), deployed on **Vercel**.

## Architecture

- **Frontend & Server API Routes (Vercel / Next.js)**:
  - Server Components handle authenticated SSR routes (`/dashboard`, `/profile`, `/discover`) and guest redirects (`/`, `/login`, `/register`).
  - API routes (`/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/resend`, `/api/profile`, `/api/profile/avatar`, `/api/students/discover`, `/api/attendance`) and `/auth/callback` run server-side using `@supabase/ssr`.
- **Database & Security (`supabase/migrations/`)**:
  - `0001_attendly_profiles_and_ids.sql`: `profiles` (UUID primary key, separate `college_roll_number` and `attendly_id`, no password column), per-college roll number uniqueness (`profiles_unique_roll_per_college_idx`), `pgcrypto` `generate_unique_attendly_id()`, append-only `issued_attendly_ids` registry (deleted IDs never reused), `handle_new_user()` trigger, `enforce_profile_immutability()` trigger, RLS policies, `avatars` storage bucket, and `search_students_by_attendly_id` discovery RPC.
  - `0002_attendance_tracking.sql`: `subjects` and `attendance_logs` tables with RLS (`auth.uid() = student_id`).
- **Optional Supabase Edge Function (`supabase/functions/register-student/index.ts`)**:
  - Included if you prefer executing privileged registration checks directly inside Supabase Edge Functions.

## Supabase Setup

1. Apply both SQL migrations in the Supabase SQL Editor:
   - `supabase/migrations/0001_attendly_profiles_and_ids.sql`
   - `supabase/migrations/0002_attendance_tracking.sql`
2. Configure **Authentication → URL Configuration**:
   - Site URL: your Vercel production URL (e.g. `https://<your-project>.vercel.app`)
   - Additional Redirect URLs: `https://<your-project>.vercel.app/auth/callback` and `http://localhost:3000/auth/callback`

## Vercel Deployment Setup

1. Import `https://github.com/vedhavyasdavuluri0807/Attendly` in Vercel.
2. Keep the **Next.js** framework preset and root directory `./`.
3. Add Environment Variables in Vercel Project Settings:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only)
4. Enable automatic deployments from the `main` branch.

## Verification

```bash
npm install
npm run typecheck
npm test
npm run build
```
