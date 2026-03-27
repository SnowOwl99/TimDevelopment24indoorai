import { redirect } from 'next/navigation'

export default function FinanceRootPage() {
  redirect('/reporting/dashboards/finance/creditors/overview')
}
