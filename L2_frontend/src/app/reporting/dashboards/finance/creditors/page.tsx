import { redirect } from 'next/navigation'

export default function CreditorsRootPage() {
  redirect('/reporting/dashboards/finance/creditors/overview')
}
