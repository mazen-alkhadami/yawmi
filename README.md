# يَومي | Yawmi v2.0

**Multi-Tenant SaaS Attendance, Shifts, Overtime & Workforce Governance Platform**  
*منصة سحابية ذكية لإدارة الحضور والانصراف، الورديات، العمل الإضافي، وحوكمة الموارد البشرية — مصممة للسوق السعودي والخليجي بتوقيت `Asia/Riyadh`.*

[![Next.js](https://img.shields.io/badge/Next.js-15.5-black?logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-149ECA?logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?logo=tailwindcss)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_%2B_RLS-3ECF8E?logo=supabase)](https://supabase.com/)
[![PWA](https://img.shields.io/badge/PWA-Web_Push_%2B_Biometrics-4F46E5)](#)

---

## 1. Project Overview | نظرة عامة

**Yawmi (يَومي) v2.0** is a **PWA-first, multi-tenant SaaS workforce governance platform** built for companies, retail chains, and enterprises operating in Saudi Arabia and the GCC. It replaces traditional biometric hardware with **cryptographically signed Dynamic QR Kiosks + GPS Geofencing**, **strict device binding**, **WebAuthn biometric quick-unlock**, and **automated attendance governance** anchored to the `Asia/Riyadh` (`UTC+3`) timezone.

- **Timezone Precision:** All check-ins, shift boundaries, early check-in windows (max 60 minutes before shift start), late penalties, and daily reports are computed in `Asia/Riyadh` (`src/lib/attendance/date.ts`).
- **Bilingual RTL/LTR & Theme Engine:** Full Arabic (RTL) and English (LTR) support with Cairo typography, Dark/Light modes, and dynamic per-company `--brand-primary` theming.
- **No Unapproved Overtime:** Early arrivals are clamped to `shift.start_time` (`src/lib/attendance/workHours.ts`), and overtime is credited **only** via approved Overtime Requests.

---

## 2. Core Features & Role Portals | البوابات والأدوار

| Portal / Route | Audience | Key Capabilities |
| :--- | :--- | :--- |
| **Employee App (`/app`)** | Employees | • Dynamic 60s QR (`SHA-256`) & Static QR + GPS Haversine Geofence check-in/out<br>• 60-minute early check-in window validation<br>• Strict single-device binding (`device_id`)<br>• Mandatory 4-digit PIN + WebAuthn Biometrics (`Face ID / Fingerprint`) & 15-min auto-lock<br>• Smart post-checkout Overtime Prompt (if ≥ 15 min past `shift.end_time`)<br>• Unified `+` / `-` Time Balance counter (`approved OT - (late + early leave)`)<br>• Digital Employee ID card & Web Push alerts |
| **Supervisor Portal (`/supervisor`)** | Branch Supervisors | • Branch-scoped live attendance & pending employee approvals<br>• Review Leave, Permission, Manual Edit & Overtime requests (with actual checkout vs. shift end verification)<br>• Daily & weekly WhatsApp summary generator |
| **Company Manager (`/dashboard`)** | Company Admins & Managers | • Live Attendance Monitor (`/dashboard/live`) with Realtime Postgres updates & `"حاضر مبكراً"` early badge<br>• Multi-branch & multi-shift management with custom grace periods (`/dashboard/branches`, `/dashboard/shifts`)<br>• Employee management, device unbinding & branded password reset emails (`/dashboard/employees`)<br>• Monthly reports with UTF-8 Arabic Excel CSV export, printable PDF & Financial Month Lock (`/dashboard/reports`)<br>• Audit logs (`/dashboard/audit-log`), custom company branding (`/dashboard/settings`), & Live Support Chat widget |
| **Super Admin HQ (`/hq`)** | Platform Owners (`super_admin`) | • Dynamic subscription plans & pricing editor (`/api/hq/plans` + `/api/platform-config`)<br>• Company suspend/activate controls (`/api/hq/companies/status`) & role-aware suspended screens<br>• Bank-transfer upgrade approvals & one-click auto-processing for company activation requests (`/api/hq/support-requests`)<br>• Dedicated Live Support Chat & response-hours configuration (`/api/support-chat`)<br>• Global maintenance mode, announcements & platform-wide Web Push broadcaster |

---

## 3. Subscription Plans & Feature Gating Matrix

Feature access is enforced centrally via `src/lib/planFeatures.ts` (`hasFeature`, `getRequiredPlan`, `getFeatureMetadata`) on both the UI (`UpgradePromptModal.tsx`) and server API routes (`/api/company/plan-action`):

| Feature / Limit | Starter (`starter`) | Pro (`pro`) | Enterprise (`enterprise` / `business`) |
| :--- | :---: | :---: | :---: |
| **Branches & Employees Quota** | Dynamic (`max_branches` / `max_employees`) | Dynamic (`max_branches` / `max_employees`) | Dynamic (`max_branches` / `max_employees` + per-company overrides) |
| **Dynamic QR Kiosk + GPS Geofence + PWA** | ✅ | ✅ | ✅ |
| **Live Attendance Logs (`/dashboard/live`)** | ✅ | ✅ | ✅ |
| **Export Excel (UTF-8) & Print PDF (`export_reports`)** | 🔒 | ✅ | ✅ |
| **Multiple Shifts & Custom Grace Periods (`multi_shifts_grace`)** | 🔒 | ✅ | ✅ |
| **Branch Supervisor Portal & Assignment (`supervisor_portal`)** | 🔒 | ✅ | ✅ |
| **Requests Workflow: Leave, Permission & Overtime (`requests_workflow`)** | 🔒 | ✅ | ✅ |
| **Financial Month Closing & Lock (`month_lock`)** | 🔒 | 🔒 | ✅ |
| **Custom Branding, Logo & Org Identity (`custom_branding`)** | 🔒 | 🔒 | ✅ |
| **Strict Device Unbind & Advanced Audit Log (`device_binding_audit`)** | 🔒 | 🔒 | ✅ |

---

## 4. Security & Multi-Tenant Architecture

- **Tenant & Role Isolation:**
  - Next.js `src/middleware.ts` refreshes sessions via `@supabase/ssr` and protects `/dashboard`, `/supervisor`, `/app`, and `/hq`.
  - PostgreSQL **Row-Level Security (RLS)** enforces company scoping across tables, while privileged server routes verify `supabase.auth.getUser()`, caller role, and `company_id` before using `createAdminClient()` (`SUPABASE_SERVICE_ROLE_KEY`).
- **Server-Side Plan Enforcement:** `/api/company/plan-action` validates the company's active plan before allowing `close_month`, `update_branding`, `assign_supervisor`, or `reset_device`, returning `403 Forbidden` with `{ code: "UPGRADE_REQUIRED", requiredPlan }` on unauthorized attempts.
- **Unified Branded Emails (Brevo SMTP via `nodemailer`):** `src/lib/email/sendYawmiEmail.ts` wraps all outgoing transactional emails in a unified Arabic RTL HTML template:
  - Pre-registration 6-digit Email OTP (`/api/auth/send-email-otp`, `/api/auth/verify-email-otp`) with 10-minute expiry & 60s cooldown.
  - Direct recovery link password resets (`/api/auth/forgot-password` with rate limiting & `/api/auth/send-reset-email`).
  - Employee approval welcome emails (`/api/auth/send-approval-email`).
- **Session & Device Security:**
  - Mandatory 4-digit security PIN (`profiles.security_pin_hash` via SHA-256) + optional WebAuthn Biometric unlock (`SecurityLockModal.tsx`) with 15-minute inactivity auto-lock.
  - Security Web Push login alert (`login_security_alert`) on every successful sign-in.
- **Cron Protection:** `/api/cron/smart-push` requires `Authorization: Bearer <CRON_SECRET>` (enforced in production with `503` if unconfigured).

---

## 5. Tech Stack

- **Framework:** Next.js `15.5.29` (App Router, Route Handlers, Middleware)
- **UI & Styling:** React `19.3.1`, TypeScript `5.9.3`, Tailwind CSS `3.4.19`, `lucide-react`, `next-themes`, Google Font `Cairo`
- **Backend & Database:** Supabase (`@supabase/supabase-js` `2.119.2`, `@supabase/ssr` `0.5.2`) — PostgreSQL, Auth, RLS, Storage (`company-logos`, `request-attachments`), Realtime
- **QR & Geolocation:** `qrcode.react` `4.2.0`, `html5-qrcode` `2.3.8`, Web Crypto `SHA-256`, Browser Geolocation API + Haversine formula
- **Messaging & Notifications:** `web-push` `4.0.0` (VAPID), Custom Service Worker (`public/sw.js`), `nodemailer` `10.6.1` (Brevo SMTP)
- **Hosting:** Vercel-ready Next.js build (`npm run build`)

---

## 6. Environment Variables

Configure these variables in `.env.local` (local) and Vercel Project Settings (production). **Never commit actual secrets.**

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Supabase anonymous public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server Only | Supabase service role key for `createAdminClient()` |
| `NEXT_PUBLIC_SITE_URL` | Public | Canonical production URL (e.g. `https://yawmi.app`) for direct recovery links |
| `NEXT_PUBLIC_APP_URL` | Public | Metadata base URL fallback |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Public | Web Push VAPID public key |
| `VAPID_PRIVATE_KEY` | Server Only | Web Push VAPID private key |
| `VAPID_SUBJECT` | Server Only | VAPID contact URI (e.g. `mailto:support@yawmi.app`) |
| `SMTP_HOST` | Server Only | SMTP server host (e.g. `smtp-relay.brevo.com`) |
| `SMTP_PORT` | Server Only | SMTP port (`587` or `465`) |
| `SMTP_USER` | Server Only | SMTP username |
| `SMTP_PASS` | Server Only | SMTP password / API key |
| `SMTP_FROM` | Server Only | Sender address (e.g. `Yawmi <no-reply@yawmi.app>`) |
| `CRON_SECRET` | Server Only | Bearer secret protecting `/api/cron/smart-push` |

---

## 7. Database Migrations & Local Setup

### Database Migrations (`supabase/migrations/`)

Run the SQL migrations in order in the **Supabase SQL Editor** (or via Supabase CLI):

- **Core & v1.x Foundations:** `001_initial_schema.sql` → `016_v20_smart_push_notifications.sql` (companies, branches, shift templates, profiles, attendance logs, requests, audit logs, platform settings, push subscriptions & logs).
- **v2.0 Governance, Security & Support Migrations:**
  1. `017_v20_overtime_request_governance.sql` — Adds `'overtime'` to `public.requests(type)` check constraint.
  2. `018_v20_security_pin.sql` — Adds `security_pin_hash` column to `public.profiles`.
  3. `019_v20_email_otps.sql` — Creates `public.email_verifications` for pre-registration OTPs + `service_role` grants.
  4. `020_v20_security_audit_fixes.sql` — Hardens `service_role` & `anon`/`authenticated` table privileges.
  5. `021_v20_hq_support_requests.sql` — Creates `public.hq_support_requests` with RLS policies.
  6. `022_v20_support_chat.sql` — Creates `support_settings`, `support_conversations`, and `support_messages` for Manager ↔ HQ live chat.

### Local Development & Production Build

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.local.example .env.local

# 3. Start local development server
npm run dev

# 4. Run linter & production build check
npm run lint
npm run build
```
