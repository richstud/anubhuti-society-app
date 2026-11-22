# Anubhuti Society App (prototype)

Android app for Anubhuti Apartment with three logins: **Admin**, **Security** and **Member**.
Built by GrowWWW.

## Download
Every push to `main` builds a signed APK automatically (GitHub Actions) and publishes it here:
**Releases → latest → `Anubhuti-Society.apk`**

## Features
- **Security**: choose wing (A1–A8) → floor (G, 1–3) → flat, enter visitor name/phone/purpose → resident is notified; entry only after the resident taps *Allow*. Guest-pass check, visitor log, emergency alerts.
- **Member**: Allow / Deny visitors, raise complaints (3-day reply deadline), guest passes, notices, SOS, change password.
- **Admin**: create logins as `Wing-Flat` (e.g. `A2-33`, ground floor `A2-01`) and guard logins, reset passwords, remove users with a mandatory reason (history kept), reply to complaints, sign project approvals with an email OTP, notices, settings.

## Architecture
- `app/src/main/assets/www/index.html` – the whole app UI (HTML/JS), loaded in a WebView.
- `app/src/main/assets/www/config.js` – Supabase project URL + publishable key.
- Backend: Supabase project **anubhuti-society** (Mumbai) – Postgres with row-level security, realtime, and two Edge Functions:
  - `admin-users` – create / reset / remove / restore users (admin only)
  - `sign-otp` – sends and verifies the OTP used to sign approvals
- Logins use Supabase Auth. Usernames map to internal emails `<username>@anubhuti-society.app`.

## Before going to production
- Email OTP: add an email service (e.g. Resend) – set Edge Function secrets `RESEND_API_KEY` and `OTP_FROM_EMAIL`. Until then the code is shown on screen.
- Supabase dashboard → Authentication → disable "Allow new users to sign up" and enable leaked-password protection.
- Push notifications when the app is closed: add Firebase Cloud Messaging.
- Replace the prototype signing key in `keystore/` with a private key stored as a GitHub secret before publishing to Google Play.
