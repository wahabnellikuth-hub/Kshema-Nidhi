# Chundamanna Mahallu Kshemanidhi Management System

A mobile-first collective welfare contribution management system established in **April 2026** for **Chundamanna Mahallu**.

## Tech Stack

- **Frontend:** React + Vite + TypeScript + Tailwind CSS
- **Database & Auth:** Supabase PostgreSQL + Supabase Auth + Row Level Security (RLS)
- **Charts:** Recharts
- **PDF Member Import:** PDF.js (`pdfjs-dist`)
- **Exports:** SheetJS (`xlsx`), jsPDF + AutoTable, HTML5 Canvas PNG Status Card
- **Deployment:** Netlify (`netlify.toml` configured for SPA routing)

## 1. Supabase Setup

1. Create a new Supabase project.
2. Open the **SQL Editor** in Supabase and run the entire contents of [`supabase/schema.sql`](./supabase/schema.sql).
   - This creates all 7 relational tables (`organisers`, `members`, `monthly_periods`, `payments`, `activity_logs`, `reminder_logs`, `organisation_settings`), indexes, triggers, and strict RLS policies.
   - The very first user who registers in the app is automatically granted the `super_admin` role. Additional team members can be pre-registered by the Super Admin under **Settings → Organisers** (`super_admin`, `organiser`, or `viewer`).
3. Copy `.env.example` to `.env` and fill in your Supabase keys:

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

## 2. Local Development & Testing

```bash
npm install
npm test
npm run dev
```

## 3. Production Build & Netlify Deployment

```bash
npm run build
```

1. Connect the repository to Netlify (or deploy the `dist` directory).
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in **Netlify Site Settings → Environment Variables**.
3. `netlify.toml` handles `npm run build`, publishes `dist`, and configures SPA fallback redirects (`/* -> /index.html 200`).
