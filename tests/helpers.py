from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec

from passes import credential as cred

NOW = 1_800_000_000


def new_key():
    return ec.generate_private_key(ec.SECP256R1())


def sign_raw(key, message):
    """Sign like WebCrypto: 64-byte r||s."""
    return cred.der_to_raw(key.sign(message, ec.ECDSA(hashes.SHA256())))


class FakeKms:
    """Stands in for boto3's KMS client using a local P-256 key (returns DER like KMS)."""

    def __init__(self, key):
        self.key = key

    def sign(self, KeyId, Message, MessageType, SigningAlgorithm):
        assert MessageType == "RAW" and SigningAlgorithm == "ECDSA_SHA_256"
        return {"Signature": self.key.sign(Message, ec.ECDSA(hashes.SHA256()))}

    def get_public_key(self, KeyId):
        der = self.key.public_key().public_bytes(
            serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
        )
        return {"PublicKey": der}


def event(sub, group, body=None, path=None, query=None, email=None):
    import json

    claims = {"sub": sub, "email": email or f"{sub}@example.com", "cognito:groups": f"[{group}]"}
    return {
        "requestContext": {"authorizer": {"jwt": {"claims": claims}}},
        "body": json.dumps(body) if body is not None else None,
        "pathParameters": path,
        "queryStringParameters": query,
    }
