import { redirect } from 'next/navigation'

export default function DebtorsRootPage() {
  redirect('/reporting/dashboards/finance/debtors/overview')
}
