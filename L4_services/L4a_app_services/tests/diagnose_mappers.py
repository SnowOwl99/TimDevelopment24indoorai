"""Diagnostic script to check for duplicate mappers/registries."""
import sys
from sqlalchemy.orm import configure_mappers

# Import all models
from app.models.database import User, UserRole
from app.db.base import Base

print("=" * 80)
print("DIAGNOSTIC: Checking for duplicate mappers/registries")
print("=" * 80)

# Check UserRole
print(f"\nUserRole.__module__: {UserRole.__module__}")
print(f"UserRole class id: {id(UserRole)}")
print(f"UserRole table: {UserRole.__table__.fullname}")

# Check User
print(f"\nUser.__module__: {User.__module__}")
print(f"User class id: {id(User)}")
print(f"User table: {User.__table__.fullname}")

# Check Base registry
print(f"\nBase registry id: {id(Base.registry)}")
print(f"Mapped classes count: {len(Base.registry.mappers)}")

print("\nAll mappers in registry:")
for m in Base.registry.mappers:
    print(f"  - {m.class_.__name__}: module={m.class_.__module__}, id={id(m.class_)}")

# Check for duplicates
user_role_classes = [m.class_ for m in Base.registry.mappers if m.class_.__name__ == "UserRole"]
user_classes = [m.class_ for m in Base.registry.mappers if m.class_.__name__ == "User"]

if len(user_role_classes) > 1:
    print(f"\n⚠️  WARNING: Found {len(user_role_classes)} UserRole classes!")
    for i, cls in enumerate(user_role_classes):
        print(f"  {i+1}. {cls.__module__} (id={id(cls)})")

if len(user_classes) > 1:
    print(f"\n⚠️  WARNING: Found {len(user_classes)} User classes!")
    for i, cls in enumerate(user_classes):
        print(f"  {i+1}. {cls.__module__} (id={id(cls)})")

# Try to configure mappers
print("\n" + "=" * 80)
print("Attempting to configure mappers...")
print("=" * 80)

try:
    configure_mappers()
    print("OK: Mappers configured successfully")
    
    print(f"\nUserRole relationships: {list(UserRole.__mapper__.relationships.keys())}")
    print(f"User relationships: {list(User.__mapper__.relationships.keys())}")
    
    # Dump FK columns for each relationship
    print("\nRelationship details:")
    for rel in UserRole.__mapper__.relationships:
        fk_cols = []
        if hasattr(rel, '_user_defined_foreign_keys') and rel._user_defined_foreign_keys:
            fk_cols = [c.key for c in rel._user_defined_foreign_keys]
        print(f"  {rel.key}: foreign_keys={fk_cols}, target={rel.entity.class_.__name__}")
        
except Exception as e:
    print(f"FAILED to configure mappers: {e}")
    import traceback
    traceback.print_exc()

