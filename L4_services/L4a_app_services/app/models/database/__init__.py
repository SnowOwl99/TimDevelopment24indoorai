"""Database models."""
from app.models.database.department import Department
from app.models.database.role import Role
from app.models.database.permission import Permission
from app.models.database.role_permission import RolePermission
from app.models.database.user import User
from app.models.database.entra_group import EntraGroup
from app.models.database.user_entra_group import UserEntraGroup
from app.models.database.entra_group_role_map import EntraGroupRoleMap
from app.models.database.user_role import UserRole
from app.models.database.role_assignment_rule import RoleAssignmentRule
from app.models.database.access_profile_cache import AccessProfileCache
from app.models.database.job_control import JobDefinition, JobSchedule, JobRun
from app.models.database.venue import Venue, VenueMapping, VenueManager
from app.models.database.workforce import Office, Employee
from app.models.database.budget_prognosis import BudgetPrognosis, BudgetPrognosisSheet
from app.models.database.kanban import Board, Stream, Task
from app.models.database.facilities_matrix import MatrixRule, VenueResponderAssignment
from app.models.database.facilities_ticket import (
    Ticket,
    TicketComplication,
    TicketEvent,
    TicketInfoRequest,
    TicketInfoRequestAttachment,
    TicketIssueAttachment,
    TicketMaterialOrder,
    TicketMessage,
    TicketRequirementAnswer,
)
from app.models.database.facilities_preventive import (
    PreventiveSchedule,
    PreventiveChecklistItem,
    PreventiveInstance,
    PreventiveInstanceSubmission,
    PreventiveInstanceSubmissionItem,
    PreventiveInstanceSubmissionAttachment,
)
from app.models.database.facilities_media import (
    MediaAsset,
    MediaDerivative,
    UploadPart,
    UploadSession,
)
from app.models.database.contracts import (
    Contract,
    ContractParty,
    ContractExtraction,
    ContractAlert,
    ContractNote,
    ContractAuditLog,
)
from app.models.database.invoices import (
    InvoiceTicket,
    InvoiceThreadMessage,
    InvoiceAttachment,
    InvoiceAnalysis,
    InvoiceRoutingDecision,
    InvoiceEntityRoutingConfig,
    InvoiceSupplierPatternConfig,
    InvoiceManualReviewAction,
)
from app.models.database.integrations import OAuthProvider
from app.models.database.hr import (
    EmployeeType,
    SalaryMapping,
    ContractTemplate,
    EmployeeTypeFunctionMapping,
    EmployeeTypeRequestPermission,
    EmployeeRequest,
    OnboardingRequest,
    ContractAction,
    ContractTypeMapping,
    MasterTemplate,
    GeneratedTemplate,
)
from app.models.database.brands import (
    Brand,
    BrandPack,
    BrandAsset,
)
from app.models.database.email import (
    EmailTemplate,
    EmailTemplateVersion,
    MailingRule,
    EmailSendLog,
    SavedSection,
)

__all__ = [
    "Department",
    "Role",
    "Permission",
    "RolePermission",
    "User",
    "EntraGroup",
    "UserEntraGroup",
    "EntraGroupRoleMap",
    "UserRole",
    "RoleAssignmentRule",
    "AccessProfileCache",
    "JobDefinition",
    "JobSchedule",
    "JobRun",
    "Venue",
    "VenueMapping",
    "VenueManager",
    "Office",
    "Employee",
    "Board",
    "Stream",
    "Task",
    "MatrixRule",
    "VenueResponderAssignment",
    "Ticket",
    "TicketComplication",
    "TicketEvent",
    "TicketRequirementAnswer",
    "PreventiveSchedule",
    "PreventiveChecklistItem",
    "PreventiveInstance",
    "PreventiveInstanceSubmission",
    "PreventiveInstanceSubmissionItem",
    "PreventiveInstanceSubmissionAttachment",
    "TicketInfoRequest",
    "TicketInfoRequestAttachment",
    "TicketIssueAttachment",
    "TicketMaterialOrder",
    "TicketMessage",
    "MediaAsset",
    "MediaDerivative",
    "UploadPart",
    "UploadSession",
    "BudgetPrognosis",
    "BudgetPrognosisSheet",
    "Contract",
    "ContractParty",
    "ContractExtraction",
    "ContractAlert",
    "ContractNote",
    "ContractAuditLog",
    "InvoiceTicket",
    "InvoiceThreadMessage",
    "InvoiceAttachment",
    "InvoiceAnalysis",
    "InvoiceRoutingDecision",
    "InvoiceEntityRoutingConfig",
    "InvoiceSupplierPatternConfig",
    "InvoiceManualReviewAction",
    # Integrations
    "OAuthProvider",
    # HR
    "EmployeeType",
    "SalaryMapping",
    "ContractTemplate",
    "EmployeeTypeFunctionMapping",
    "EmployeeTypeRequestPermission",
    "EmployeeRequest",
    "OnboardingRequest",
    "ContractAction",
    "ContractTypeMapping",
    "MasterTemplate",
    "GeneratedTemplate",
    # Brands
    "Brand",
    "BrandPack",
    "BrandAsset",
    # Email
    "EmailTemplate",
    "EmailTemplateVersion",
    "MailingRule",
    "EmailSendLog",
    "SavedSection",
]

