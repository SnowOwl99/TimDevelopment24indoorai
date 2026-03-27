"""Minimal reproduction test for FK ambiguity issue."""
from sqlalchemy import ForeignKey, Integer
from sqlalchemy.dialects.mssql import UNIQUEIDENTIFIER
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship, configure_mappers


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "Users"
    __table_args__ = {"schema": "um"}

    user_id: Mapped[str] = mapped_column("UserId", UNIQUEIDENTIFIER, primary_key=True)

    user_roles = relationship(
        "UserRole",
        foreign_keys="UserRole.user_id",
        back_populates="user",
    )

    assigned_roles = relationship(
        "UserRole",
        foreign_keys="UserRole.assigned_by_user_id",
        back_populates="assigned_by_user",
    )


class UserRole(Base):
    __tablename__ = "UserRoles"
    __table_args__ = {"schema": "um"}

    user_id: Mapped[str] = mapped_column("UserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"), primary_key=True)
    role_id: Mapped[int] = mapped_column("RoleId", Integer, primary_key=True)

    assigned_by_user_id: Mapped[str | None] = mapped_column("AssignedByUserId", UNIQUEIDENTIFIER, ForeignKey("um.Users.UserId"))

    user = relationship(
        "User",
        foreign_keys=[user_id],
        back_populates="user_roles",
    )

    assigned_by_user = relationship(
        "User",
        foreign_keys=[assigned_by_user_id],
        back_populates="assigned_roles",
    )


if __name__ == "__main__":
    try:
        configure_mappers()
        print("OK: mappers configured successfully")
        print(f"UserRole relationships: {list(UserRole.__mapper__.relationships.keys())}")
        print(f"User relationships: {list(User.__mapper__.relationships.keys())}")
    except Exception as e:
        print(f"FAILED: {e}")
        import traceback
        traceback.print_exc()

