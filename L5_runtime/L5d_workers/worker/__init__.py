"""
L5d Workers - Background job execution service.

Responsibilities:
- Execute background jobs (KPIs, exports, reports)
- Perform heavy computations asynchronously
- Fetch upstream data via L4b only
- Write results to App DB
- Emit job-level audit events
"""

__version__ = "0.1.0"

