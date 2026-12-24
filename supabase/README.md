# OrbitNotes accounts and sync

Local writing does not require an account, a Supabase project, or an AI key. The published web app uses **username and password** for optional cloud sync. There is no email confirmation, email-based password reset, or support recovery promise. Store the password in a password manager.

## Configure a new installation

1. Create a dedicated, empty Supabase project. Do not apply these migrations to an unrelated application or database.
2. Apply every file in `migrations/` in ascending filename order. The SQL creates per-user workspace storage, revision checks, recovery snapshots and the optional AI quota function. Keep row-level security and the SQL permissions enabled.
3. In Authentication, enable the **Email** provider and **Allow new users to sign up**, disable **Confirm email**, and keep anonymous sign-ins disabled. The client normalizes a username and maps it to a reserved, non-deliverable identifier at `users.orbitnotes.invalid`. It does not collect a real email. With confirmation enabled, new users cannot receive a confirmation link or start a session.
4. Set Authentication → URL Configuration → **Site URL** to the exact HTTPS production URL. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` before building the web and desktop apps. Use a publishable (or legacy anon) key only, **never a secret/service-role key**. These build-time variables are embedded in the public app. Rebuild and redeploy after changing them.
5. Test signup, logout, login and save/reload on another browser profile with disposable accounts. A fresh account should not see the first account’s notes in a reused browser. Only test with synthetic content. Browser local mode, signed-in caches, and a desktop installation are distinct. For shared computers use separate OS/browser profiles; local backups are not encrypted account vaults. A Mac with existing unbound local notes requires confirmation before upload on first signup.

The app’s approved username format is 3–32 characters, beginning with a letter or digit, followed by letters, digits, hyphens or underscores. Usernames are case-insensitive. A desktop project manually configured to use a different backend can still use that project’s email workflow.

## Optional hosted AI

On the server only, set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` to the same project. Supply your own private provider configuration and set `AI_ALLOWED_USER_IDS` to a comma-separated list of explicitly approved Supabase user IDs. If no IDs are listed, nobody gets hosted AI access. The old optional email restriction can further restrict those IDs, but email is never sufficient authorization. Signing up for notes does not spend or grant access to the operator’s AI keys.

## Testing and cleanup

Use an isolated staging project when possible. In a dedicated test database, `verify-workspace-compressed.sql` checks ownership, revision and recovery behavior with temporary records inside a rolled-back transaction. Browser signup tests against a real project create **real test users**; closing the browser or signing out does not remove them. Only the project administrator should remove specifically identified disposable users from Authentication after testing. Never enumerate, read, or delete unrelated users’ workspaces as part of testing.
