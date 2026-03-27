"""
Service-to-Service Authentication for L5d Workers.

Generates authentication tokens for calling L4b Data Access service.
"""

import hmac
import hashlib
import time
import os
from typing import Optional, Dict


class S2SAuth:
    """Service-to-Service authentication token generator."""
    
    SERVICE_ID = "l5d-workers"
    TOKEN_HEADER = "X-Internal-Token"
    TOKEN_LIFETIME_SECONDS = 300  # 5 minutes
    TOKEN_SEPARATOR = ":"
    
    def __init__(self, secret: str):
        """
        Initialize S2S authentication.
        
        Args:
            secret: Shared secret for S2S authentication (from INTERNAL_S2S_SECRET env var)
        """
        if not secret:
            raise ValueError("INTERNAL_S2S_SECRET is required for S2S authentication")
        self.secret = secret
    
    def generate_token(self) -> str:
        """
        Generate an S2S authentication token.
        
        Token format: <service_id>:<timestamp>:<hmac_signature>
        
        Returns:
            Authentication token string
        """
        timestamp = str(int(time.time()))
        message = f"{self.SERVICE_ID}{self.TOKEN_SEPARATOR}{timestamp}"
        
        signature = hmac.new(
            self.secret.encode('utf-8'),
            message.encode('utf-8'),
            hashlib.sha256,
        ).hexdigest()
        
        return f"{self.SERVICE_ID}{self.TOKEN_SEPARATOR}{timestamp}{self.TOKEN_SEPARATOR}{signature}"
    
    def get_auth_headers(self) -> dict[str, str]:
        """
        Get HTTP headers for S2S authentication.
        
        Returns:
            Dictionary with authentication headers
        """
        token = self.generate_token()
        return {
            self.TOKEN_HEADER: token,
        }


def get_s2s_auth() -> Optional[S2SAuth]:
    """
    Get S2S authentication instance from environment.
    
    Returns:
        S2SAuth instance or None if not configured
    """
    secret = os.getenv("INTERNAL_S2S_SECRET")
    if not secret:
        return None
    return S2SAuth(secret)

