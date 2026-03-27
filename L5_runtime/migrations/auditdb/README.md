# Audit Database Migrations

Database migration scripts for the audit database.

## Usage

```bash
# Run migrations
alembic upgrade head

# Create new migration
alembic revision --autogenerate -m "description"
```

