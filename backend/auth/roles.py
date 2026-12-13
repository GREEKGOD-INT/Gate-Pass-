"""Role checks for API Gateway HTTP API + Cognito JWT authorizer.

API Gateway has already verified the token's signature, issuer and audience by the time
a Lambda runs. These helpers read the verified claims and enforce roles (Cognito groups).
"""
from auth.http import HttpError

STUDENT = "student"
WARDEN = "warden"
GUARD = "guard"
FACULTY = "faculty"
ALL_ROLES = (STUDENT, WARDEN, GUARD, FACULTY)


def claims(event):
    ctx = (event or {}).get("requestContext") or {}
    return ((ctx.get("authorizer") or {}).get("jwt") or {}).get("claims") or {}


def groups(event):
    """HTTP APIs deliver array claims as the string "[student warden]"; handle both shapes."""
    raw = claims(event).get("cognito:groups") or []
    if isinstance(raw, str):
        raw = [g for g in raw.strip().strip("[]").replace(",", " ").split() if g]
    return [str(g) for g in raw]


def user_id(event):
    sub = claims(event).get("sub")
    if not sub:
        raise HttpError(401, "Missing or invalid token", "UNAUTHORIZED")
    return sub


def require_role(event, *allowed):
    """Return the caller's id if they hold at least one allowed role, else raise 403."""
    sub = user_id(event)
    if not set(allowed) & set(groups(event)):
        raise HttpError(403, f"Requires role: {' or '.join(allowed)}", "FORBIDDEN")
    return sub
