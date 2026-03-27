import type { HREmployeeRequestStatus, HREmployeeRequestType } from '@/lib/api/types'

export const REQUEST_TYPE_LABELS: Record<HREmployeeRequestType, string> = {
  new: 'New Employee',
  extension: 'Extension',
  change: 'Change',
  ending: 'Ending',
}

export const STATUS_BADGE_VARIANTS: Record<HREmployeeRequestStatus, string> = {
  draft: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300',
  pending_approval: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
  approved: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  rejected: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  processing: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300',
  completed: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  failed: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
}

export function statusBadgeClass(status: string): string {
  return STATUS_BADGE_VARIANTS[status as HREmployeeRequestStatus] ?? STATUS_BADGE_VARIANTS.draft
}

export const LOKET_STATUS_PIPELINE = [
  'pending_approval',
  'approved',
  'sent_to_loket',
  'invulformulier_verstuurd',
  'invulformulier_ingevuld',
  'contract_aangemaakt',
  'contract_verstuurd',
  'bij_werknemer',
  'bij_werkgever',
  'ondertekend',
  'contract_geweigerd',
  'werknemer_aangemaakt',
] as const

export const LOKET_STATUS_LABELS: Record<string, string> = {
  pending_approval: 'Pending Approval',
  approved: 'Approved',
  sent_to_loket: 'Sent to Loket',
  invulformulier_verstuurd: 'Form Sent',
  invulformulier_ingevuld: 'Form Completed',
  invulformulier_fout: 'Form Error',
  contract_aangemaakt: 'Contract Created',
  contract_verstuurd: 'Contract Sent',
  bij_werknemer: 'With Employee',
  bij_werkgever: 'With Employer',
  ondertekend: 'Signed',
  contract_geweigerd: 'Declined',
  werknemer_aangemaakt: 'Employee Created',
  failed: 'Failed',
  invite_email_failed: 'Email Failed',
}

export const TERMINATION_TYPE_LABELS: Record<string, string> = {
  resignation: 'Resignation',
  dismissal: 'Dismissal',
  mutual: 'Mutual Agreement',
  end_of_contract: 'End of Contract',
}

export const CHANGE_TYPE_LABELS: Record<string, string> = {
  hours: 'Hours Change',
  function: 'Function Change',
  venue: 'Venue Transfer',
  salary: 'Salary Change',
}

export const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  fulltime: 'Full-time',
  parttime: 'Part-time',
  zero_hours: '0-hours',
}

export const ONBOARDING_STATUS_OPTIONS = [
  { value: 'all', label: 'All Onboarding Statuses' },
  ...LOKET_STATUS_PIPELINE.map((s) => ({ value: s, label: LOKET_STATUS_LABELS[s] ?? s })),
]
