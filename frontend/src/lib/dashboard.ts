export interface CountRow {
  label: string
  count: number
  detail?: string
}

export function internalNetwork(label: string) {
  return /^(局域网|内网|内部网络|本地网络|私有网络|LAN|Local Network|Private Network)$/i.test(label.trim())
}

export function knownRegion(label: string) {
  return !internalNetwork(label) && !/^(未知.*|未定位|未识别|其他|unknown|n\/a|null|-+|—|)$/i.test(label.trim())
}

export interface DashboardSnapshot {
  generatedAt: string
  visits: number
  visitors: number
  hours: CountRow[]
  pages: CountRow[]
  browsers: CountRow[]
  countries: CountRow[]
  otherSources: CountRow[]
  missingInternalBreakdown: boolean
  methods: CountRow[]
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function count(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error('Invalid dashboard count')
  }
  return value
}

function distribution(
  value: unknown,
  row: (label: string, item: Record<string, unknown>) => CountRow =
    (label, item) => ({ label, count: count(item.count) }),
): CountRow[] {
  if (!object(value)) throw new Error('Invalid dashboard distribution')
  return Object.entries(value)
    .map(([label, item]) => {
      if (!object(item)) throw new Error('Invalid dashboard distribution item')
      return row(label, item)
    })
    .sort((a, b) => b.count - a.count)
}

export function httpMethodDistribution(value: unknown) {
  return distribution(object(value) ? value.methodStats ?? {} : {}, (label, item) => {
    const detail = [
      typeof item.description === 'string' ? item.description.trim() : '',
      typeof item.isSafe === 'boolean' ? (item.isSafe ? '安全方法' : '非安全方法') : '',
      typeof item.isIdempotent === 'boolean' ? (item.isIdempotent ? '幂等' : '非幂等') : '',
    ].filter(Boolean).join(' · ')
    return { label, count: count(item.count), ...(detail ? { detail } : {}) }
  })
}

function validCalendarDate(value: string) {
  const day = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(day.getTime()) && day.toISOString().split('T')[0] === value
}

export function parseSnapshotTime(value: unknown) {
  // Hutool's cached LocalDateTime is returned as epoch milliseconds by the gateway.
  const generatedAt =
    typeof value === 'number' && Number.isSafeInteger(value) && Number.isFinite(new Date(value).getTime())
      ? new Date(value).toISOString()
      : value
  const date = typeof generatedAt === 'string'
    ? /^(?:\d{4}|[+-]\d{6})-\d{2}-\d{2}(?=[T\s]|$)/i.exec(generatedAt.trim())?.[0]
    : undefined
  if (typeof generatedAt !== 'string' || !date || !validCalendarDate(date) || !Number.isFinite(Date.parse(generatedAt))) {
    throw new Error('Invalid snapshot time')
  }
  return generatedAt
}

export function dashboardSnapshot(value: unknown): DashboardSnapshot | null {
  if (value === null) return null
  if (!object(value) || !object(value.overview)) throw new Error('Invalid dashboard response')
  const visits = count(value.overview.totalVisits)
  const visitors = count(value.overview.uniqueVisitors)
  const generatedAt = parseSnapshotTime(value.generatedAt)
  if (
    !object(value.heatMapData) ||
    !object(value.topPages) ||
    !Array.isArray(value.topPages.pages) ||
    !object(value.deviceStats)
  )
    throw new Error('Invalid dashboard snapshot')

  const hours = distribution(value.heatMapData.hourHeatmap).sort((a, b) =>
    a.label.localeCompare(b.label),
  )
  if (hours.some(({ label }) =>
    !/^\d{4}-\d{2}-\d{2} (?:[01]\d|2[0-3])$/.test(label) || !validCalendarDate(label.slice(0, 10)),
  )) {
    throw new Error('Invalid dashboard hour')
  }
  const pages = value.topPages.pages
    .map((item) => {
      if (!object(item) || typeof item.path !== 'string' || !item.path) {
        throw new Error('Invalid dashboard page')
      }
      return { label: item.path, count: count(item.visits) }
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 10)

  const sources = distribution(
    object(value.geoStats) ? value.geoStats.countryStats ?? {} : {},
    (label, item) => ({ label, count: count(item.visits) }),
  )
  return {
    generatedAt,
    visits,
    visitors,
    hours,
    pages,
    browsers: distribution(value.deviceStats.browsers ?? {}),
    countries: sources.filter(row => knownRegion(row.label)),
    otherSources: sources.filter(row => !knownRegion(row.label)),
    missingInternalBreakdown: visits > 0 && !sources.some(row => internalNetwork(row.label)),
    methods: httpMethodDistribution(value.httpMethodStatistics),
  }
}

export function snapshotTime(value: string) {
  const text = value.trim()
  // A zone-less LocalDateTime is server wall time; do not invent its timezone.
  if (!/(?:Z|[+-]\d{2}:?\d{2}|GMT|UTC)$/i.test(text)) {
    const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)/.exec(text)
    return match
      ? `${Number(match[1])}年${Number(match[2])}月${Number(match[3])}日 ${match[4]}（服务端时间）`
      : text
  }
  const stamp = new Date(text)
  if (!Number.isFinite(stamp.getTime())) return text
  const [date, time] = stamp.toISOString().split('T')
  const [year, month, day] = date!.split('-').map(Number)
  return `${year}年${month}月${day}日 ${time!.slice(0, 8)}（协调世界时）`
}

export function peakVisits(hours: CountRow[]) {
  return hours.length ? hours.reduce((peak, hour) => Math.max(peak, hour.count), 0) : null
}

export function compareVisitWindows(hours: CountRow[]) {
  const buckets = hours.slice(-48)
  if (buckets.length < 48) return null
  const hour = 3_600_000
  const toTime = (label: string) => Date.parse(label.replace(' ', 'T') + ':00:00Z')
  const start = toTime(buckets[0]!.label)
  if (!Number.isFinite(start) || buckets.some((row, index) => toTime(row.label) !== start + index * hour)) return null

  const previous = buckets.slice(0, 24)
  const current = buckets.slice(24)
  const total = (rows: CountRow[]) => rows.reduce((sum, row) => sum + row.count, 0)
  return { previous, current, previousTotal: total(previous), currentTotal: total(current) }
}

export function visitShare(count: number, total: number | null | undefined) {
  return total ? (count / total) * 100 : null
}

export function formatPercentage(percentage: number | null) {
  return percentage === null ? '—' : `${percentage.toFixed(1)}%`
}

export const snapshotScope = '统计配置日志目录中可解析的受保护 API 请求。非近 24 小时实时监控，无响应耗时或状态码。'
