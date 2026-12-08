# BidPilot deployment and launch checklist

BidPilot is a Node.js/Express + React application. It can run on AppJet, but its container-local SQLite database and local upload directory are NOT durable across container replacement. Connect external persistence before accepting real customer data.

## 1. AppJet deployment

1. Keep the appjet branch as the production branch.
2. Review and merge the security pull request only after its CI checks pass.
3. In AppJet, open the application configuration and add the environment variables below.
4. Redeploy/restart the app after changing runtime environment variables.
5. Check /api/health and confirm the database reports postgres and storage reports supabase.

AppJet Free supports app hosting, but its container-local files are ephemeral. For persistent data, use Supabase or another external database/object-storage provider. AppJet virtual disks are a paid-plan option.

## 2. Required persistent database

Create a Supabase project and copy its PostgreSQL connection string from the project database settings.

Set this server-side variable:

- SUPABASE_DB_URL — PostgreSQL connection string for the BidPilot database.

On startup, BidPilot creates its relational schema through server/sql/schema.js. Do not put the connection string in frontend code, a public repository, or a client-side environment variable.

When the app is running in sqlite mode, its records live in the application container and can be lost if that container is replaced. Do not use that mode for real customer records on AppJet.

## 3. Required persistent document storage

In Supabase Storage, create a bucket named bidpilot-documents and set it to PRIVATE.

Set these server-only variables:

- SUPABASE_URL — Supabase project URL.
- SUPABASE_SERVICE_ROLE_KEY — service-role key; keep it secret and server-side only.
- SUPABASE_STORAGE_BUCKET — bidpilot-documents (optional if using the default).

BidPilot proxies document access through authenticated API routes. Never make the document bucket public and never expose the service-role key in the browser.

## 4. Public URL and email

Set:

- APP_BASE_URL — the exact canonical HTTPS origin of the deployed BidPilot app, for example https://your-domain.example (no trailing slash).

This is required for password-reset and team-invitation links. BidPilot deliberately does not trust request Origin or Host headers to create security-sensitive links.

To enable email, configure either:

- RESEND_API_KEY and MAIL_FROM, or
- MAIL_WEBHOOK_URL and optionally MAIL_WEBHOOK_TOKEN.

Verify the sender domain with your email provider before sending customer emails. Without a configured provider, password-reset and team-invitation emails are not delivered.

## 5. AI provider

AI drafting is optional. The current implementation reads one deployment-wide provider key:

- AI_API_KEY (or OPENAI_API_KEY)
- AI_PROVIDER
- AI_BASE_URL
- AI_MODEL

This is a server-wide key managed by the BidPilot operator. It is NOT a per-customer/workspace bring-your-own-key feature. If enabled, proposal context selected by a workspace is sent to that configured provider. Make this clear in customer-facing privacy and AI disclosures. Do not enable AI for customer data until the provider, retention terms and privacy notice have been reviewed.

The application remains usable without AI through manual answers and approved knowledge reuse.

## 6. Payments and subscriptions

Payment processing is not implemented in this deployment. The plan selector currently changes feature limits only; it does not charge a customer. Do not describe the product as accepting paid subscriptions until a payment provider, checkout flow, signed webhook handling, subscription lifecycle and failed-payment behaviour have been integrated and tested.

## 7. Verification before public launch

- [ ] Merge only after GitHub CI passes (npm run check).
- [ ] Set APP_BASE_URL.
- [ ] Set SUPABASE_DB_URL; verify /api/health reports PostgreSQL.
- [ ] Create a private bidpilot-documents bucket and set Supabase Storage variables; verify /api/health reports Supabase storage.
- [ ] Configure and test transactional email using a dedicated test account.
- [ ] Configure AI only after privacy and provider terms are reviewed, or keep it disabled.
- [ ] Test registration, login, password reset, invitation, file upload/download, export and workspace isolation.
- [ ] Connect and test a real payment gateway before taking subscriptions.
- [ ] Configure monitoring, backup and incident-response procedures.
- [ ] Do not upload real confidential customer RFPs until persistence, access controls and backups are verified.
