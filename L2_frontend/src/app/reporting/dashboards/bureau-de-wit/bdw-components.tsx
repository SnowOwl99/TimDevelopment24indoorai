'use client'

type ScoreColor = 'GREEN' | 'YELLOW' | 'RED'

export function scoreColor(pct: number): ScoreColor {
  if (pct >= 80) return 'GREEN'
  if (pct >= 60) return 'YELLOW'
  return 'RED'
}

export function colorDot(color: ScoreColor) {
  const cls =
    color === 'GREEN' ? 'bg-green-500' : color === 'YELLOW' ? 'bg-yellow-500' : 'bg-red-500'
  return <span className={`inline-block h-2 w-2 rounded-full ${cls}`} />
}

export function GyrCounts({ green, yellow, red }: { green: number; yellow: number; red: number }) {
  return (
    <span className="tabular-nums text-xs">
      <span className="text-green-600">{green}</span> /{' '}
      <span className="text-yellow-600">{yellow}</span> /{' '}
      <span className="text-red-600">{red}</span>
    </span>
  )
}

export function ColorBar({ green, yellow, red }: { green: number; yellow: number; red: number }) {
  const total = green + yellow + red
  if (total === 0) return null
  const gPct = (green / total) * 100
  const yPct = (yellow / total) * 100
  const rPct = (red / total) * 100
  return (
    <div className="flex h-4 w-full overflow-hidden rounded-full bg-muted">
      {gPct > 0 && <div className="bg-green-500 transition-all" style={{ width: `${gPct}%` }} />}
      {yPct > 0 && <div className="bg-yellow-500 transition-all" style={{ width: `${yPct}%` }} />}
      {rPct > 0 && <div className="bg-red-500 transition-all" style={{ width: `${rPct}%` }} />}
    </div>
  )
}

export function KpiCard({
  title,
  value,
  subtitle,
  variant = 'default',
}: {
  title: string
  value: string
  subtitle?: string
  variant?: 'default' | 'destructive'
}) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-sm text-muted-foreground">{title}</p>
      <p className={`text-2xl font-bold tabular-nums ${variant === 'destructive' ? 'text-red-600' : ''}`}>{value}</p>
      {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
    </div>
  )
}
