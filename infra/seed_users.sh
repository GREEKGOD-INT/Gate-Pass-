#!/usr/bin/env bash
# Create one demo user per role in the Cognito pool.
# Usage:
#   export USER_POOL_ID=ap-south-1_xxxxxxxxx      # from `sam deploy` outputs
#   export DEMO_PASSWORD='Gatepass2026'           # needs upper, lower and a digit (8+ chars)
#   export STUDENT_EMAIL=... WARDEN_EMAIL=... GUARD_EMAIL=... FACULTY_EMAIL=...
#   bash infra/seed_users.sh
set -euo pipefail
: "${USER_POOL_ID:?set USER_POOL_ID}"
: "${DEMO_PASSWORD:?set DEMO_PASSWORD}"

create_user() {
  local email="$1" group="$2"
  aws cognito-idp admin-create-user --user-pool-id "$USER_POOL_ID" --username "$email" \
    --user-attributes Name=email,Value="$email" Name=email_verified,Value=true \
    --message-action SUPPRESS >/dev/null 2>&1 || echo "  ($email already exists)"
  aws cognito-idp admin-set-user-password --user-pool-id "$USER_POOL_ID" \
    --username "$email" --password "$DEMO_PASSWORD" --permanent
  aws cognito-idp admin-add-user-to-group --user-pool-id "$USER_POOL_ID" \
    --username "$email" --group-name "$group"
  echo "created $group: $email"
}

create_user "${STUDENT_EMAIL:?set STUDENT_EMAIL}" student
create_user "${WARDEN_EMAIL:?set WARDEN_EMAIL}" warden
create_user "${GUARD_EMAIL:?set GUARD_EMAIL}" guard
create_user "${FACULTY_EMAIL:?set FACULTY_EMAIL}" faculty
