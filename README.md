# Sapares Portfolio

For Vercel deployment, follow [VERCEL.md](./VERCEL.md). Vercel requires a PostgreSQL connection for persistent dashboard data.

A responsive, animated portfolio with a password-protected content dashboard. The public site reads published content from the server. Drafts remain private until you publish.

## Run locally

Install Node.js 20.12 or newer, then open a terminal in this folder.

~~~text
npm install
npm run setup
npm start
~~~

Choose a dashboard password of at least 12 characters during setup. Open http://127.0.0.1:3000 for the portfolio and http://127.0.0.1:3000/admin for the dashboard. On Windows, use `npm.cmd` if PowerShell blocks `npm`.

## Edit and publish

Log in to the dashboard to edit your profile, links, photo, About section, skills, projects, experiments and journey. Add, remove and reorder items in the lists. Mark a project as featured to put it first.

**Save draft** stores changes privately on the server. **Publish to website** updates what visitors see. Empty About, experiments and journey sections stay hidden until you add content and publish it.

## Recover dashboard access

Select **Forgot password?**, then **Email me a code**. Enter the code sent to the registered recovery email and choose a new password. Codes expire after 10 minutes and work once. Resetting signs out existing sessions.

Email delivery requires server configuration. Copy `.env.example` to `.env` locally, or set the same variables in your hosting provider's secret settings. Set `GMAIL_USER` and either `GMAIL_APP_PASSWORD` or the three Google OAuth2 variables. `RECOVERY_EMAIL` defaults to sapares08@gmail.com. Restart the server after changing settings. Never commit or share these secrets.

Google requires 2-Step Verification for app passwords, and some accounts cannot create them. OAuth2 is also supported. See [Google's app-password help](https://support.google.com/mail/answer/185833) and [Nodemailer Gmail setup](https://nodemailer.com/guides/using-gmail). Gmail delivery depends on Google's account and sending policies.

If the host uses `ADMIN_PASSWORD`, change that secret in the host settings and restart the service instead.

## Host publicly

Use a Node.js host. Static-only hosting cannot run the dashboard. For a public deployment, connect a managed PostgreSQL database so changes survive redeploys and are available from every device.

## Persistent storage

1. Create a PostgreSQL database with your hosting provider.
2. Set `DATABASE_URL` in the host's private environment settings. Use the connection string and TLS settings supplied by the provider. Never put it in browser code or commit it.
3. Start the app with `npm start`. On the first connection, existing local `data/auth.json`, `draft.json` and `published.json` are imported only if their database records are missing. Existing database records take precedence. Keep the original data directory until you have verified the import.
4. Log in and publish a small change, then open the site on another device. The public site reads the same published content.

Without `DATABASE_URL`, the app uses local files. These survive only while the host retains that disk. If a database URL is set but the connection fails, the app stops instead of falling back to local files.

Uploaded photos and logos are stored in PostgreSQL by default. For a private S3-compatible bucket, set `S3_BUCKET`, `S3_REGION` and, if needed, `S3_ENDPOINT` and `S3_FORCE_PATH_STYLE=true`. Provide credentials through the host's secret settings or its workload identity. Keep the bucket private. Existing database images remain readable when you enable the bucket. Keep the bucket configuration available for images stored there.

### Backups

Enable automated database backups and point-in-time recovery with your database provider when available. If using a bucket, enable its versioning and backup options too. No storage can guarantee permanent retention without backups.

Run `npm run backup` to export content, password hash and uploaded images into a private file in `backups/`. Keep an encrypted copy separately from the host. Backups contain sensitive data and must not be committed. The export is a point-in-time application export, so avoid editing while creating it.

To restore, configure `DATABASE_URL` for a **new, empty database** and run `npm run restore -- path-to-backup.json --confirm`. Restore refuses a database containing portfolio records or images. After restoring, check the content and login before switching the live host to the new database. If a restore fails partway through, use a fresh empty database for the next attempt.

## Host settings

| Variable | Purpose |
| --- | --- |
| `HOST` | Set to `0.0.0.0` when the host requires it. Defaults to `127.0.0.1`. |
| `PORT` | The port supplied by your host. Defaults to `3000`. |
| `PUBLIC_ORIGIN` | Your exact HTTPS origin, such as `https://portfolio.example.com`, without a trailing slash. |
| `DATA_DIR` | Optional path to a persistent private directory. Defaults to `data` in this folder. |
| `ADMIN_PASSWORD` | Optional secret of at least 12 characters. Overrides the password saved by setup. |

Run `npm start` as the service start command. Configure HTTPS at your host or reverse proxy. Set `PUBLIC_ORIGIN` to enable secure session cookies and enforce the expected browser origin. Configure a password with `npm run setup` on the host using the same `DATA_DIR`, or set `ADMIN_PASSWORD` using the host's secret settings. Never commit passwords or the data directory.

For local-file mode, back up the private data directory. It contains the password hash, drafts and published content. Run one server instance with this version. Sessions expire after eight hours and are cleared when the server restarts. Database-backed content persists across restarts.

## Content and design

The initial profile and contact links come from your supplied details. BILL BOSS uses its original logo and features described in its [public repository](https://github.com/sapares08/Billing-System-App). Its web source uses HTML, CSS and JavaScript. The supplied color portrait is layered over the animated system graphic. New dashboard uploads use a framed portrait treatment.

The interface supports keyboard navigation and reduced-motion preferences. Edit `seed.js` only to change the initial defaults for a fresh installation. Existing published content takes precedence.
