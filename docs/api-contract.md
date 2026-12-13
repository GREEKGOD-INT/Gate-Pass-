# Gate Pass+ API contract

Owner: Person A. Agree changes with the whole team before merging.
Endpoints marked **TBD** belong to Person B / D; their shapes are proposals until they confirm.

## Conventions
- Base URL: the `ApiUrl` output of `sam deploy`.
- Auth: send the Cognito **ID token** as `Authorization: <idToken>` (no "Bearer" prefix needed). The ID token carries `email`, which the pass email needs.
- Roles are Cognito groups: `student`, `warden`, `guard`, `faculty`. Wrong role -> `403`.
- Times are Unix timestamps in **seconds** (UTC). Binary values are **base64url**, no padding.
- Errors: `{"error": "CODE", "message": "human text"}`.
- Success: `200`, or `201` for creates.

## Endpoints (Person A, implemented)

| Method + path | Role | Purpose |
|---|---|---|
| `POST /requests` | student | Create a pass request |
| `GET /requests` | student, warden | Student: own requests. Warden: `?status=PENDING` (default), `APPROVED`, `REJECTED` |
| `POST /requests/{id}/decision` | warden | Approve or reject |
| `POST /device` | student | Register the phone's public key |
| `GET /passes/mine` | student | Active signed credentials (the phone turns them into a live QR) |
| `GET /public-key` | none | KMS verification key for scanners |

### POST /requests
```json
{ "reason": "Doctor visit", "type": "outpass", "validFrom": 1800000000, "validTo": 1800007200 }
```
`type`: `outpass` (default) or `event`. Window max 7 days, `validTo` must be in the future.
Returns `201` with the request item (`requestId`, `status: "PENDING"`, ...).

### POST /requests/{id}/decision
```json
{ "decision": "approve", "note": "optional" }
```
Approve returns `{ "requestId", "status": "APPROVED", "passId", "emailSent": true }`.
Errors: `409 NO_DEVICE` (student has no registered device), `409 ALREADY_DECIDED`, `409 WINDOW_OVER`, `502 ISSUE_FAILED` (request stays PENDING).

### POST /device
```json
{ "publicKey": "<base64url raw P-256 point, from WebCrypto exportKey('raw')>", "label": "Pixel 7" }
```
One device per student. Registering again replaces the key; passes issued earlier stop working on the new phone.

### GET /passes/mine
```json
{ "passes": [ { "passId": "...", "type": "outpass", "validFrom": 0, "validTo": 0,
                "credential": "<b64url>", "signature": "<b64url>", "devicePublicKey": "<b64url>", "used": false } ] }
```

### GET /public-key
```json
{ "keyId": "...", "algorithm": "ECDSA_P256_SHA256", "publicKey": "<b64url raw point>" }
```
Scanners download this once while online and store it for offline checks.

## Endpoints owned by Person B / D (TBD, proposed)
- `POST /checkin` (guard, faculty): `{ "qr": "<qr text>", "gate": "Main", "direction": "exit" }` -> `{ "result": "ALLOWED" | "DENIED", "reason": "<PassError code | ALREADY_USED>" }`
- `POST /sync` (guard, faculty): `{ "scans": [ { "qr": "...", "gate": "...", "direction": "...", "scannedAt": 0 } ] }`
- `GET /headcount`, `GET /flags`, `POST /export` (Person D)

Both must call `passes.verify_pass.verify_pass(qr, kms_public_key)` and enforce single use with a DynamoDB conditional write on the Passes table.

## Tables (defined in `template.yaml`)
- **Requests**: `requestId` (PK), `studentId`, `studentEmail`, `studentName`, `reason`, `type`, `validFrom`, `validTo`, `status` (PENDING/APPROVED/REJECTED), `createdAt`, `decidedBy`, `decidedAt`, `note`, `passId`. GSIs: `StudentIndex` (studentId, createdAt), `StatusIndex` (status, createdAt).
- **Passes**: `passId` (PK), `studentId`, `requestId`, `type`, `validFrom`, `validTo`, `devicePublicKey`, `credential`, `signature`, `status` (ACTIVE), `used` (bool, **Person B flips this with a conditional write**), `issuedAt`, `approvedBy`. GSI: `StudentIndex` (studentId, issuedAt).
- **Devices**: `studentId` (PK), `publicKey`, `label`, `registeredAt`.
- **Scans**: Person B adds this to `template.yaml` (ask Person A).

## Error codes from verify_pass
`BAD_FORMAT`, `BAD_KEY`, `BAD_SIGNATURE` (altered or not issued by us), `NOT_YET_VALID`, `EXPIRED`, `DEVICE_SIGNATURE_INVALID` (wrong phone), `QR_STALE` (older than 20 s, e.g. a screenshot).
