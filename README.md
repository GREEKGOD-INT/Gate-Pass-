# Gate-Pass- (AWS Code Quest, Track 5)

**Live app:** https://rlf57fji5y--gate-pass.amplify.app/

A student requests an out-pass, the warden approves it, and the student gets a KMS-signed pass shown as a QR code that refreshes and is bound to their phone. Guards and faculty scan it, including when the network is down.

## Features

| Feature | Status |
|---|---|
| Login with roles, pass request, approval, QR pass | Tested on AWS |
| Scanning and repeat-scan rejection | Built, end-to-end test pending |
| Offline scanning and sync | Built, end-to-end test pending |
| Live headcount, flags and attendance export | Built, end-to-end test pending |

## Roles

| Role | What they do |
|---|---|
| `student` | Requests a pass and shows the QR |
| `warden` | Approves or rejects requests |
| `guard` | Scans passes |
| `faculty` | Scans passes, views `/dashboard` and emails attendance |

Accounts are created by an admin. There is no self sign-up.

## AWS services

- **Cognito:** login and roles
- **API Gateway and Lambda:** backend
- **DynamoDB and DynamoDB Streams:** passes, scan logs and live headcount
- **KMS:** pass signing
- **SES:** pass and attendance emails
- **S3:** attendance CSV files
- **Amplify Hosting:** web app

## Project layout

```
template.yaml      AWS resources (SAM)
backend/auth/      role checks and HTTP helpers
backend/passes/    requests, approval, signing (Python)
backend/checkin/   check-in and offline sync (Node.js)
backend/reports/   headcount, flags, export (Python)
web/               React app (offline and dashboard code in web/src)
scripts/seed.py    demo scan data
infra/             demo user script
docs/              API contract and pass format
tests/             backend tests
```

## Run the web app locally

```bash
cd web
cp .env.example .env.local
npm install
npm run dev
```

Set these in `.env.local`, using the stack outputs:

```
VITE_USE_MOCK=false
VITE_API_BASE_URL=<ApiUrl>
VITE_COGNITO_USER_POOL_ID=<UserPoolId>
VITE_COGNITO_CLIENT_ID=<UserPoolClientId>
```

`VITE_USE_MOCK=true` runs a demo mode with sample data and no AWS.

## Deploy

1. In SES, in the same region as the stack, verify the sender and recipient email addresses.
2. Build and deploy:
   ```bash
   sam build
   sam deploy --guided
   ```
   Set `SenderEmail`, `FacultyEmails` and `AppUrl` (the live app address, without the final `/`).
3. Open `<ApiUrl>/public-key`, copy `publicKey`, and deploy again with it as `IssuerPublicKey`. Scanning fails without it.
4. Create demo users with `infra/seed_users.sh` (instructions are at the top of the script).
5. In Amplify, set the four `VITE_` variables above and redeploy the app.

## Demo

1. Log in as a student and request a pass.
2. Log in as a warden and approve it.
3. Show the student's QR and scan it as a guard. Scan it again to see it rejected.
4. Open the scanner while online, disconnect, scan another pass, then reconnect.
5. Log in as faculty, open `/dashboard` and press **Email attendance**.

To load sample dashboard data on a demo stack, set `SCANLOGS_TABLE`, `DUPLICATES_TABLE`, `HEADCOUNT_TABLE`, `STUDENTS_TABLE` and `PASSES_TABLE` from the stack outputs, then run `python scripts/seed.py --wipe`. This **deletes all scan records**.

## Tests

```bash
pip install -r requirements-dev.txt
pytest

cd web
npm test
```

## Security

- KMS signs each pass, and its private key never leaves KMS.
- The phone's private key is non-extractable and stays on the device.
- No keys, passwords or `.env` files are committed.

## Current limits

- The dashboard and export cover all scans, not one event.
- Offline scanning needs the scanner page opened while online first.
- An offline repeat scan shows "invalid" rather than "already used".

## AI tools used

Claude (Anthropic) assisted with code and documentation.
