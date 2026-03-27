"""Test script to inspect UserRole relationship configuration."""
from app.models.database import UserRole
from sqlalchemy import inspect
from sqlalchemy.orm import configure_mappers

configure_mappers()

mapper = inspect(UserRole)
rel = mapper.relationships.get('user')

print("=" * 80)
print("UserRole.user relationship inspection")
print("=" * 80)
print(f"Relationship exists: {rel is not None}")
if rel:
    print(f"Target: {rel.entity.class_.__name__}")
    print(f"Has _user_defined_foreign_keys: {hasattr(rel, '_user_defined_foreign_keys')}")
    if hasattr(rel, '_user_defined_foreign_keys'):
        fks = rel._user_defined_foreign_keys
        print(f"Foreign keys: {[c.key for c in fks] if fks else 'None'}")
    print(f"Has foreign_keys property: {hasattr(rel, 'foreign_keys')}")
    if hasattr(rel, 'foreign_keys'):
        print(f"foreign_keys property: {rel.foreign_keys}")
    print(f"Has primaryjoin: {hasattr(rel, 'primaryjoin')}")
    if hasattr(rel, 'primaryjoin'):
        print(f"primaryjoin: {rel.primaryjoin}")

