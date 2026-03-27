"""Service-to-Service Authentication Middleware.

Validates internal service requests using hashed tokens.

Token Format: <service_id>:<timestamp>:<hmac_signature>
"""

import hmac
import hashlib
import time
from typing import Optional

from fastapi import Header, HTTPException, status, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from app.core.config import settings


class InternalTokenAuth:
    """Authentication for internal service-to-service requests."""

    TOKEN_HEADER = "X-Internal-Token"
    TOKEN_LIFETIME_SECONDS = 300  # 5 minutes
    TOKEN_SEPARATOR = ":"

    @classmethod
    def validate_token(cls, token: str) -> tuple[str, bool]:
        """
        Validate an internal service token.

        Args:
            token: Token string in format: service_id:timestamp:signature

        Returns:
            Tuple of (service_id, is_valid)

        Raises:
            HTTPException: If token is invalid
        """
        if not token:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Missing X-Internal-Token header",
            )

        # Parse token
        parts = token.split(cls.TOKEN_SEPARATOR)
        if len(parts) != 3:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid token format",
            )

        service_id, timestamp_str, signature = parts

        # Validate timestamp (prevent replay attacks)
        try:
            timestamp = int(timestamp_str)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid token timestamp",
            )

        current_time = int(time.time())
        time_diff = abs(current_time - timestamp)

        if time_diff > cls.TOKEN_LIFETIME_SECONDS:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Token expired or too far in future",
            )

        # Validate service_id is in allowed list
        allowed_services = settings.allowed_internal_services  # Use property
        if service_id not in allowed_services:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Service not authorized",
            )

        # Verify HMAC signature
        if not settings.internal_s2s_secret:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Internal authentication not configured",
            )
        
        message = f"{service_id}{cls.TOKEN_SEPARATOR}{timestamp_str}"
        expected_signature = hmac.new(
            settings.internal_s2s_secret.encode('utf-8'),
            message.encode('utf-8'),
            hashlib.sha256,
        ).hexdigest()

        # Constant-time comparison to prevent timing attacks
        if not hmac.compare_digest(signature, expected_signature):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid token signature",
            )

        return service_id, True

    @classmethod
    def get_token_from_request(cls, request: Request) -> Optional[str]:
        """Extract token from request headers."""
        return request.headers.get(cls.TOKEN_HEADER)

    @classmethod
    async def validate_request(cls, request: Request) -> str:
        """
        Validate internal service request.

        Args:
            request: FastAPI request object

        Returns:
            Service ID of the caller

        Raises:
            HTTPException: If validation fails
        """
        token = cls.get_token_from_request(request)

        if not token:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Missing X-Internal-Token header",
            )

        service_id, is_valid = cls.validate_token(token)

        if not is_valid:
            # This shouldn't happen as validate_token raises exceptions,
            # but included for completeness
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Token validation failed",
            )

        return service_id


# FastAPI dependency for internal endpoints
async def require_internal_auth(request: Request) -> str:
    """
    FastAPI dependency to require internal service authentication.

    Usage:
        @router.post("/internal/endpoint")
        async def endpoint(request: Request, service_id: str = Depends(require_internal_auth)):
            ...
    """
    return await InternalTokenAuth.validate_request(request)

