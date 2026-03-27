"""mTLS helpers and documentation.

In production, mTLS is enforced at the **ingress/edge** layer
(Nginx, Envoy, or Azure Container Apps front door), not inside
this FastAPI application.  The ingress terminates TLS and can
forward the verified client identity via headers if needed.

This module provides documentation and utility functions for
certificate setup.  It does NOT perform runtime TLS enforcement.

## Development Setup

For local Docker Compose development, self-signed certificates
can be generated and volume-mounted:

    openssl req -x509 -newkey rsa:4096 -keyout key.pem -out cert.pem \\
        -days 365 -nodes -subj '/CN=l4b-data-access'

## Production Setup (Azure Container Apps)

- Enable mTLS on the ACA environment
- Configure the L6 container app to require client certificates
- L4b's managed identity or a provisioned client cert is validated
  by ACA before the request reaches the FastAPI app
"""
