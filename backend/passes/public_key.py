"""GET /public-key (no login needed, it is a public key): KMS verification key for scanners."""
import os

from auth.http import api
from passes import credential as cred
from passes.issue_pass import get_public_key_raw

_cache = {}


@api
def handler(event, context):
    if "raw" not in _cache:
        _cache["raw"] = get_public_key_raw()
    return {
        "keyId": os.environ["SIGNING_KEY_ID"],
        "algorithm": "ECDSA_P256_SHA256",
        "format": "base64url of the 65-byte uncompressed point (WebCrypto raw)",
        "publicKey": cred.b64e(_cache["raw"]),
    }
