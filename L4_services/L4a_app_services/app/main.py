"""FastAPI application entry point."""
import logging
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import JSONResponse
from sqlalchemy.orm import configure_mappers
logger = logging.getLogger(__name__)

# Import all models first to ensure SQLAlchemy mappers are configured
# This must happen before importing any services that use the models
from app.models.database import (  # noqa: F401
    Department,
    Role,
    Permission,
    RolePermission,
    User,
    EntraGroup,
    UserEntraGroup,
    EntraGroupRoleMap,
    UserRole,
    RoleAssignmentRule,
    AccessProfileCache,
)
from app.models.database.job_control import (  # noqa: F401
    JobDefinition,
    JobSchedule,
    JobRun,
)
from app.models.database.venue import (  # noqa: F401
    Venue,
    VenueMapping,
    VenueManager,
)
from app.models.database.workforce import (  # noqa: F401
    Office,
)
from app.models.database.budget_prognosis import BudgetPrognosis  # noqa: F401
from app.models.database.kanban import (  # noqa: F401
    Board,
    Stream,
    Task,
)
from app.models.database.facilities_matrix import (  # noqa: F401
    MatrixRule,
)
from app.models.database.facilities_ticket import (  # noqa: F401
    Ticket,
    TicketEvent,
)
from app.models.database.contracts import (  # noqa: F401
    Contract,
    ContractParty,
    ContractExtraction,
    ContractAlert,
    ContractNote,
    ContractAuditLog,
)
from app.models.database.invoices import (  # noqa: F401
    InvoiceTicket,
    InvoiceThreadMessage,
    InvoiceAttachment,
    InvoiceAnalysis,
    InvoiceRoutingDecision,
    InvoiceEntityRoutingConfig,
    InvoiceSupplierPatternConfig,
    InvoiceManualReviewAction,
)
from app.models.database.integrations import OAuthProvider  # noqa: F401
from app.models.database.hr import (  # noqa: F401
    EmployeeRequest,
    EmployeeType,
    SalaryMapping,
    ContractTemplate,
    OnboardingRequest,
)
from app.models.database.brands import (  # noqa: F401
    Brand,
    BrandPack,
    BrandAsset,
)
from app.models.database.email import (  # noqa: F401
    EmailTemplate,
    EmailTemplateVersion,
    MailingRule,
    EmailSendLog,
)

# Import Base and initialize database AFTER all models are imported
from app.db.base import Base, initialize_db

configure_mappers()

# Initialize database engine and session factory AFTER mappers are configured
initialize_db()

from app.api.v1.internal import identity, diag, workforce, venue_access, sessions, data_pull, aggregator_analytics, bdw_analytics, staff_mix, brand_portal as brand_portal_router
from app.api.v1.admin import roles, users, permissions, departments, role_assignment_rules, job_control, venues, integrations, brands as brands_router
from app.api.v1 import kanban as kanban_router
from app.api.v1 import facilities as facilities_router
from app.api.v1 import contracts as contracts_router
from app.api.v1 import invoices as invoices_router
from app.api.v1 import hr as hr_router
from app.api.v1 import hr_dashboard as hr_dashboard_router
from app.api.v1 import onboarding as onboarding_router
from app.api.v1 import email_templates as email_templates_router
from app.api.v1 import email_builder as email_builder_router
from app.api.v1 import mailing_rules as mailing_rules_router
from app.api.v1 import mailing as mailing_router
from app.api.v1 import send_log as send_log_router
from app.api.v1 import finance as finance_router
from app.api.v1 import exact_analytics as exact_analytics_router
from app.core.config import settings
from app.middleware import CorrelationIdMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
import os

try:
    import httpx
except ImportError:
    httpx = None  # type: ignore[assignment]


async def global_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Log unhandled exceptions with correlation id; return safe JSON (500/503) or pass through HTTPException."""
    correlation_id = getattr(request.state, "correlation_id", None) or "no-correlation-id"
    path = getattr(request, "url", None) and getattr(request.url, "path", "") or ""
    if isinstance(exc, HTTPException):
        logger.warning(
            "http_exception correlation_id=%s path=%s status=%s detail=%s",
            correlation_id, path, exc.status_code, exc.detail,
        )
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail, "correlationId": correlation_id},
        )
    # Connection failures to L4b (or other outbound HTTP) → 503 so clients know dependency is unavailable
    if httpx is not None and isinstance(exc, (httpx.ConnectError, httpx.NetworkError)):
        logger.warning(
            "l4b_unreachable correlation_id=%s path=%s error=%s",
            correlation_id, path, exc,
        )
        return JSONResponse(
            status_code=503,
            content={
                "detail": "Data Access service (L4b) unreachable. Check L4b is running and L4B_DATA_ACCESS_URL in L4a env.",
                "correlationId": correlation_id,
            },
        )
    logger.exception(
        "unhandled_exception correlation_id=%s path=%s method=%s error=%s",
        correlation_id, path, getattr(request, "method", ""), exc,
    )
    content = {"detail": "internal_error", "correlationId": correlation_id}
    if settings.debug:
        content["error_message"] = str(exc)
        content["error_type"] = type(exc).__name__
    return JSONResponse(status_code=500, content=content)


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    debug=settings.debug,
)

# Register global exception handler so 500s always return debuggable body
app.add_exception_handler(Exception, global_exception_handler)


class ServerIdMiddleware(BaseHTTPMiddleware):
    """Add server PID to response headers for debugging."""
    async def dispatch(self, request, call_next):
        response = await call_next(request)
        response.headers["X-Server-PID"] = str(os.getpid())
        return response


# Add middleware (order: last added = first to run)
app.add_middleware(ServerIdMiddleware)
app.add_middleware(CorrelationIdMiddleware)

# Register routers
app.include_router(identity.router)
app.include_router(diag.router)
app.include_router(workforce.router)
app.include_router(venue_access.router)
app.include_router(brand_portal_router.router)
app.include_router(sessions.router)
app.include_router(data_pull.router)
app.include_router(aggregator_analytics.router)
app.include_router(bdw_analytics.router)
app.include_router(staff_mix.router)

# Admin/RBAC routers
app.include_router(roles.router)
app.include_router(users.router)
app.include_router(permissions.router)
app.include_router(departments.router)
app.include_router(role_assignment_rules.router)
app.include_router(job_control.router)
app.include_router(venues.router)
app.include_router(kanban_router.router)
app.include_router(facilities_router.router)
app.include_router(contracts_router.router)
app.include_router(invoices_router.router)
app.include_router(hr_router.router)
app.include_router(hr_dashboard_router.router)
app.include_router(onboarding_router.router)
app.include_router(email_templates_router.router)
app.include_router(email_builder_router.router)
app.include_router(mailing_rules_router.router)
app.include_router(mailing_router.router)
app.include_router(send_log_router.router)
app.include_router(integrations.router)
app.include_router(brands_router.router)
app.include_router(finance_router.router)
app.include_router(exact_analytics_router.router)


@app.get("/health")
async def health():
    """Health check endpoint."""
    return {"status": "healthy"}

