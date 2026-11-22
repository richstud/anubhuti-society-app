# Moving from the temporary database to production

The current backend (Supabase project `anubhuti-society`, ref `ztdrsifjtcbrabduofdu`) is **temporary**.
Everything needed to rebuild it lives in this folder.

1. Create the production Supabase project (Mumbai, ap-south-1).
2. Run `migrations/0001_society_schema.sql` (all tables, security rules, realtime).
3. Edit the password in `migrations/0002_first_admin.sql`, then run it (first admin login).
4. Deploy the two Edge Functions in `functions/` (`admin-users`, `sign-otp`), both with JWT verification on.
5. Copy data from the temp project if wanted: export `auth.users`, `auth.identities` and every `public` table
   (`pg_dump --data-only --schema=public` plus the two auth tables) and import into production.
   User passwords carry over because the hashed passwords are in `auth.users`.
6. Set Edge Function secrets `RESEND_API_KEY` and `OTP_FROM_EMAIL` so signing OTPs go out by email.
7. Authentication settings: turn off "Allow new users to sign up"; turn on leaked-password protection.
8. Point the app at production: change `url` and `key` in `app/src/main/assets/www/config.js`, push to `main`,
   and the new APK builds automatically.
