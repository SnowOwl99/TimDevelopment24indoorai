# Application Database Migrations

Database migration scripts for the application database.

## Usage

```bash
# Run migrations
alembic upgrade head

# Create new migration
alembic revision --autogenerate -m "description"
```

