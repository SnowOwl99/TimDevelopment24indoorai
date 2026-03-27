# Local Development Infrastructure

**This directory is for local development only. Production infrastructure is provided via Azure-managed services.**

This directory contains utilities and configurations for running dependencies locally during development:

- **redis/** - Local Redis setup (optional, can use dev Azure Redis)
- **servicebus-emulator/** - Azure Service Bus emulator (optional, can use dev Azure Service Bus namespace)
- **sql/** - Local SQL Server setup (optional, can use dev Azure SQL)

## Usage

For local development, you can either:
1. Use the local infrastructure defined here
2. Connect to Azure-managed dev environment services

See `infra/docker/docker-compose.dev.yml` for how these are integrated into the local development setup.

