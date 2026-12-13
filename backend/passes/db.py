import os
from functools import lru_cache

import boto3


@lru_cache(maxsize=None)
def table(env_name: str):
    """DynamoDB table named by an environment variable (created lazily, reused when warm)."""
    return boto3.resource("dynamodb").Table(os.environ[env_name])
