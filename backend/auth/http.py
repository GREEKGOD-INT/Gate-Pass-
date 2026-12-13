"""Tiny HTTP helpers shared by every Lambda (owned by Person A)."""
import base64
import json
import logging
from decimal import Decimal
from functools import wraps

log = logging.getLogger()
log.setLevel(logging.INFO)

_DEFAULT_CODES = {
    400: "BAD_REQUEST",
    401: "UNAUTHORIZED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    409: "CONFLICT",
}


class HttpError(Exception):
    def __init__(self, status, message, code=None):
        super().__init__(message)
        self.status = status
        self.message = message
        self.code = code or _DEFAULT_CODES.get(status, "ERROR")


def _json_default(value):
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    raise TypeError(f"Cannot serialise {type(value)}")


def response(status, body=None):
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps({} if body is None else body, default=_json_default),
    }


def json_body(event):
    raw = (event or {}).get("body")
    if not raw:
        return {}
    if event.get("isBase64Encoded"):
        raw = base64.b64decode(raw).decode("utf-8")
    try:
        data = json.loads(raw)
    except ValueError:
        raise HttpError(400, "Body must be valid JSON")
    if not isinstance(data, dict):
        raise HttpError(400, "Body must be a JSON object")
    return data


def api(fn):
    """Wrap a handler: return a dict (200) or (status, dict); HttpError -> JSON error."""

    @wraps(fn)
    def wrapper(event, context=None):
        try:
            result = fn(event, context)
            if isinstance(result, dict) and "statusCode" in result:
                return result
            if isinstance(result, tuple):
                return response(*result)
            return response(200, result)
        except HttpError as err:
            return response(err.status, {"error": err.code, "message": err.message})
        except Exception:  # noqa: BLE001
            log.exception("Unhandled error")
            return response(500, {"error": "INTERNAL", "message": "Something went wrong"})

    return wrapper
