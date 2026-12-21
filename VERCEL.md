# Publish on Vercel

The site uses Vercel Functions for the dashboard and PostgreSQL for persistent content, images, sessions and password recovery. A database connection is required. The local server still works with `npm start`.

## Setup

1. Import this folder into a Vercel project using the **Other** framework preset. Keep the project root at the folder containing `package.json` and `vercel.json`.
2. In the Vercel Marketplace, connect a PostgreSQL integration such as Neon. Review the plan and terms before creating the resource. Make sure the Production environment has `DATABASE_URL`. Use a separate database for Preview deployments.
3. Move your existing local content and password to the production database before using the dashboard. From this folder, with the production database connection available privately in the environment, run `npm run migrate`. This imports missing local records and leaves existing database records unchanged. Keep your local `data/` and backups until you have checked the hosted site.
4. In Vercel's private environment settings, set `GMAIL_USER`, `GMAIL_APP_PASSWORD` and `RECOVERY_EMAIL` for email recovery. Alternatively set the three Google OAuth variables described in the README. Never commit these values. Do not set `ADMIN_PASSWORD` if you want email password recovery.
5. Deploy or redeploy after changing settings. Open the site and visit `/admin`. Check login, a private draft, publishing and email recovery. HTTPS cookies are enabled automatically on Vercel.

The app initializes its database tables on first use. The database account needs permission to create tables. Enable your database provider's backups and keep a separate encrypted copy of `npm run backup` exports. Vercel's local function filesystem does not persist content.

## Command-line setup

If you use the Vercel CLI, sign in and link the project first. The CLI can run a local command with the project's environment variables without writing them to a file. Use the Production environment for the migration. Make sure you have selected the intended project and database before importing.

The `.vercelignore` file excludes local passwords, backups and data from uploads. The local migration transfers the records through the database connection. Do not upload `.env` or `data/` to GitHub.
