-- Creates the first admin login directly in the database (username: admin).
-- CHANGE the password below before running on production.
do $$
declare uid uuid := gen_random_uuid();
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', 'admin@anubhuti-society.app', extensions.crypt('CHANGE_ME_Admin@2026', extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '', '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', 'admin@anubhuti-society.app', 'email_verified', true), 'email', now(), now(), now());
  insert into public.profiles (id, username, role, name, email, must_change) values (uid, 'admin', 'admin', 'Society Admin', 'anshu@growwww.in', true);
end $$;
