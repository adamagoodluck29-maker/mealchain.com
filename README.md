# JobConnect NG

A full-stack job board starter where employers submit vacancies and job seekers browse listings and apply on the employer's external website.

## Included
- Job seeker and employer registration/login
- JWT authentication and password hashing
- Public job search by keyword, location and employment type
- Job detail pages with external application links
- Saved jobs for seekers
- Employer dashboard, job submission, closing/reopening and deletion
- Admin review queue and basic platform statistics
- New employer listings require admin approval before they become public
- SQLite database created automatically

## Requirements
- Node.js 18 or newer
- npm

## Run locally
1. Extract this project.
2. Open a terminal in the project folder.
3. Install dependencies:
   ```bash
   npm install
   ```
4. Copy `.env.example` to `.env` and replace `JWT_SECRET` with a long random secret.
5. Start the frontend and API:
   ```bash
   npm run dev
   ```
6. Open http://localhost:5173

The API runs at http://localhost:4000.

## Create an administrator
Add these values to `.env` before starting the server for the first time:
```env
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=Use-A-Long-Unique-Password
```
The first administrator account is created automatically if that email is not already registered. Remove these two variables after the initial account is created. Sign in with that email and password, then open `/admin`.

## User roles
- Job seeker: register as `I'm looking for a job`.
- Employer: register as `I'm hiring / employer`.
- Admin: create with the environment variables above.

## Important production steps
This is a functional starter, not a finished audited commercial service. Before public launch:
- Deploy behind HTTPS and set a strong `JWT_SECRET`.
- Set `CLIENT_ORIGIN` to your real frontend origin.
- Use a managed PostgreSQL database or managed SQLite-compatible service for production scale and backups.
- Add email verification, password reset, rate limiting, bot protection and audit logs.
- Add employer identity verification and a clear job-reporting process.
- Review every external application URL and moderate suspicious listings.
- Add privacy policy, terms, cookie notice and data retention/deletion workflows.
- Configure backups, monitoring and security headers.
- Test PayPal/payment functionality only if monetisation is added later; no payments are implemented in this starter.

## Notes
- Applications are intentionally external. JobConnect NG does not collect CVs or application forms.
- The external application link opens in a new tab with `noopener noreferrer`.
- New employer submissions are `pending`; admin approval is required to publish.
