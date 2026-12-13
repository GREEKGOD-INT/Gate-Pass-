# Gate Pass+ (AWS Code Quest, Track 5)

Student requests an out-pass or event entry, the warden approves, and the student gets a
KMS-signed pass shown as a QR that refreshes every 20 seconds and is bound to their phone.
Guards and faculty verify it even offline.

This branch (`feature/identity-signing`, Person A) contains: Cognito roles, KMS signing,
SES pass email, API Gateway + Lambdas, the shared `verify_pass` module and the SAM template.

## AWS services
Cognito, API Gateway (HTTP API), Lambda, DynamoDB, KMS, SES (more are added by the other branches).

## Layout
```
template.yaml        SAM: API, Lambdas, Cognito, KMS, DynamoDB, IAM
backend/auth/        role checks + HTTP helpers
backend/passes/      Lambdas, credential format, verify_pass (shared)
infra/seed_users.sh  demo users, one per role
docs/                api-contract.md, pass-format.md
tests/               pytest (mocked AWS, no account needed)
```

## Run the tests (no AWS needed)
```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
pytest
```

## Deploy (one command)
```bash
# 1. In the SES console (same region as the stack) verify your sender email and each demo
#    recipient email. New accounts start in the SES sandbox.
# 2. Build and deploy
sam build --use-container       # or just `sam build` if the build works on your machine
sam deploy --guided             # SenderEmail = your verified address; AppUrl optional
# 3. Create the demo users
export USER_POOL_ID=<UserPoolId from outputs>
export DEMO_PASSWORD='ChangeMe2026'   # 8+ chars with upper, lower, digit
export STUDENT_EMAIL=... WARDEN_EMAIL=... GUARD_EMAIL=... FACULTY_EMAIL=...
bash infra/seed_users.sh
```
Stack outputs give the frontend `ApiUrl`, `UserPoolId` and `UserPoolClientId`.

## Quick smoke test
```bash
TOKEN=$(aws cognito-idp initiate-auth --auth-flow USER_PASSWORD_AUTH --client-id <UserPoolClientId> \
  --auth-parameters USERNAME=$STUDENT_EMAIL,PASSWORD=$DEMO_PASSWORD --query AuthenticationResult.IdToken --output text)
curl -H "Authorization: $TOKEN" <ApiUrl>/requests
curl <ApiUrl>/public-key
```

## Security notes
- Pass credentials are signed once by KMS (ECC P-256). The private key never leaves KMS.
- The phone's private key is non-extractable and never leaves the device.
- Lambdas use least-privilege IAM roles. No keys or `.env` files are committed.
- Users are created by an admin only, so nobody can self-assign a role.

## AI tools used
Claude (Anthropic) assisted with code and documentation. Libraries: cryptography, segno, boto3, pytest, moto.
# Gate-Pass-
A system where one verified entry event becomes the foundation for attendance, using rotating QR codes, a device-bound identity, and location checks.
