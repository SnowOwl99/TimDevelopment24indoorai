"""
C++ extensions for performance-critical operations.

This module provides Python bindings to C++ code for:
- Fast hashing (SHA-256 for employee/office IDs)
- Bulk data processing
- High-performance data transformations
"""

try:
    from .hash import generate_employee_hash, generate_office_hash
    __all__ = [
        "generate_employee_hash",
        "generate_office_hash",
    ]
except ImportError:
    # Fallback to Python implementation if C++ extension not available
    import hashlib
    
    def generate_employee_hash(employee_id: str) -> str:
        """Generate SHA-256 hash for employee ID (Python fallback)."""
        return hashlib.sha256(f"employee:{employee_id}".encode()).hexdigest()
    
    def generate_office_hash(office_id: str) -> str:
        """Generate SHA-256 hash for office ID (Python fallback)."""
        return hashlib.sha256(f"office:{office_id}".encode()).hexdigest()
    
    __all__ = [
        "generate_employee_hash",
        "generate_office_hash",
    ]

