import {
  readResumeHeadingEntries, readResumeProfile,
  type ResumeSourceEdit, type ResumeSourceLine,
} from './resume-form-markdown.ts'

const BASIC_KEYS = new Map<string, keyof ResumeBasics>([
  ['姓名', 'name'], ['名字', 'name'], ['name', 'name'],
  ['电话', 'phone'], ['手机', 'phone'], ['手机号', 'phone'], ['联系电话', 'phone'], ['phone', 'phone'],
  ['tel', 'phone'], ['telephone', 'phone'], ['mobile', 'phone'],
  ['邮箱', 'email'], ['电子邮箱', 'email'], ['email', 'email'], ['e-mail', 'email'],
  ['城市', 'city'], ['所在城市', 'city'], ['现居', 'city'], ['现居地', 'city'], ['所在地', 'city'],
  ['location', 'city'], ['city', 'city'],
  ['求职意向', 'objective'], ['意向岗位', 'objective'], ['目标岗位', 'objective'], ['期望职位', 'objective'],
  ['objective', 'objective'], ['job objective', 'objective'], ['target position', 'objective'],
])

const SECTION_LABELS: Record<ResumeFormSection, Set<string>> = {
  basics: new Set([
    '个人信息', '基本信息', '联系方式', '个人资料', 'personal information', 'personal details', 'contact',
    'contact information',
  ]),
  education: new Set([
    '教育经历', '教育背景', '教育', 'education', 'educational background', 'academic background',
  ]),
  work: new Set([
    '工作经历', '工作经验', '实习经历', '工作履历', '职业经历', 'work experience', 'professional experience',
    'experience', 'employment', 'employment history', 'work history',
  ]),
}

const HEADING = /^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/
const FENCE = /^ {0,3}(`{3,}|~{3,})/
const BULLET = /^\s*[-*+]\s+(.*)$/

export type ResumeFormSection = 'basics' | 'education' | 'work'

export interface ResumeBasics {
  name: string
  phone: string
  email: string
  city: string
  objective: string
}

export interface ResumeEducationEntry {
  period: string
  school: string
  major: string
  degree: string
  details: string
}

export interface ResumeWorkEntry {
  period: string
  company: string
  role: string
  details: string
}

export interface ResumeFormValues {
  basics: ResumeBasics
  education: ResumeEducationEntry[]
  work: ResumeWorkEntry[]
}

interface SectionSlot {
  kind: ResumeFormSection
  edits: (values: ResumeFormValues) => ResumeSourceEdit[]
}

const sourceEntryIndex = Symbol('resume form entry index')
type IndexedEntry = (ResumeEducationEntry | ResumeWorkEntry) & { [sourceEntryIndex]?: number }

function formEntry<T extends IndexedEntry>(entry: T, index: number): T {
  // Keep each surviving row attached to its original Markdown after other rows are removed.
  return Object.defineProperty({ ...entry }, sourceEntryIndex, { value: index })
}

export interface ResumeFormDocument {
  source: string
  eol: string
  values: ResumeFormValues
  duplicateSections: ResumeFormSection[]
  readonlyEmail: boolean
  slots: SectionSlot[]
}

export function emptyResumeBasics(): ResumeBasics {
  return { name: '', phone: '', email: '', city: '', objective: '' }
}

export function resumeFormValues(doc: ResumeFormDocument): ResumeFormValues {
  return {
    basics: { ...doc.values.basics },
    education: doc.values.education.map(formEntry),
    work: doc.values.work.map(formEntry),
  }
}

export function resumeFormSectionKind(label: string): ResumeFormSection | null {
  const normalized = label.trim().toLowerCase().replace(/\s+/g, ' ')
  for (const kind of ['basics', 'education', 'work'] as const) {
    if (SECTION_LABELS[kind].has(normalized)) return kind
  }
  return null
}

function parseBasics(body: ResumeSourceLine[]) {
  const data = emptyResumeBasics()
  const owned: ResumeSourceLine[] = []
  const seen = new Set<keyof ResumeBasics>()
  for (const line of body) {
    const bullet = line.text.trim().replace(/^[-*+]\s+/, '')
    const match = /^(.*?)[：:]\s*(.*)$/.exec(bullet)
    const rawKey = match?.[1].trim().replace(/^(\*\*|__)(.*)\1$/, '$2').trim() ?? ''
    const field = BASIC_KEYS.get(rawKey.toLowerCase())
    if (match && field && !seen.has(field)) {
      seen.add(field)
      data[field] = match[2].trim()
      owned.push(line)
    }
  }
  return { data, owned }
}

function parseEducation(body: ResumeSourceLine[]) {
  const data: ResumeEducationEntry[] = []
  const owned: ResumeSourceLine[] = []
  let current: ResumeEducationEntry | null = null
  for (const line of body) {
    const bullet = BULLET.exec(line.text)
    if (!bullet) continue
    const content = bullet[1].trim()
    const segments = content.split('｜')
    if (segments.length === 4) {
      current = {
        period: segments[0].trim(),
        school: segments[1].trim(),
        major: segments[2].trim(),
        degree: segments[3].trim(),
        details: '',
      }
      data.push(current)
    } else if (current) {
      current.details = current.details ? current.details + '\n' + content : content
    } else {
      continue
    }
    owned.push(line)
  }
  return { data, owned }
}

function parseWork(body: ResumeSourceLine[]) {
  const data: ResumeWorkEntry[] = []
  const owned: ResumeSourceLine[] = []
  let current: ResumeWorkEntry | null = null
  for (const line of body) {
    const bullet = BULLET.exec(line.text)
    if (!bullet) continue
    const content = bullet[1].trim()
    const segments = content.split('｜')
    if (segments.length === 3) {
      current = {
        period: segments[0].trim(),
        company: segments[1].trim(),
        role: segments[2].trim(),
        details: '',
      }
      data.push(current)
    } else if (current) {
      current.details = current.details ? current.details + '\n' + content : content
    } else {
      continue
    }
    owned.push(line)
  }
  return { data, owned }
}

function sourceLines(markdown: string): ResumeSourceLine[] {
  const lines: ResumeSourceLine[] = []
  let start = 0
  for (const match of markdown.matchAll(/\r\n?|\n/g)) {
    const end = match.index!
    lines.push({ text: markdown.slice(start, end), start, end })
    start = end + match[0].length
  }
  lines.push({ text: markdown.slice(start), start, end: markdown.length })
  return lines
}

export function parseResumeForm(markdown: string): ResumeFormDocument {
  const eol = /\r\n?|\n/.exec(markdown)?.[0] ?? '\n'
  const lines = sourceLines(markdown)
  const headings: { index: number; level: number; kind: ResumeFormSection | null; combinedEducation: boolean }[] = []
  const fenced = new Set<ResumeSourceLine>()
  let fence: string | null = null
  for (let index = 0; index < lines.length; index++) {
    const { text: line } = lines[index]
    const fenceMatch = FENCE.exec(line)
    if (fence || fenceMatch) fenced.add(lines[index])
    if (fence) {
      if (fenceMatch && fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length && !line.slice(fenceMatch[0].length).trim()) fence = null
      continue
    }
    if (fenceMatch) {
      fence = fenceMatch[1]
      continue
    }
    const heading = HEADING.exec(line)
    if (heading) {
      headings.push({
        index,
        level: heading[1].length,
        kind: resumeFormSectionKind(heading[2]),
        combinedEducation: heading[2].trim() === '教育背景与竞赛',
      })
    }
  }

  const values: ResumeFormValues = {
    basics: emptyResumeBasics(),
    education: [],
    work: [],
  }
  const slots: SectionSlot[] = []
  const firstContent = lines.findIndex(line => line.text.trim())
  const profileEnd = headings.find(heading => heading.index > firstContent)?.index ?? lines.length
  const profile = readResumeProfile(lines.slice(0, profileEnd), eol)
  if (profile) {
    values.basics = profile.data
    slots.push({ kind: 'basics', edits: next => profile.edits(next.basics) })
  }

  for (let position = 0; position < headings.length; position++) {
    const heading = headings[position]
    if (heading.level !== 2 || (!heading.kind && !heading.combinedEducation)) continue
    const kind = heading.kind ?? 'education'
    const end = headings[position + 1]?.index ?? lines.length
    const body = lines.slice(heading.index + 1, end).filter(line => !fenced.has(line) && line.text.trim())
    const parsed = kind === 'basics' ? parseBasics(body) : kind === 'education' ? parseEducation(body) : parseWork(body)
    if (kind !== 'basics' && (heading.combinedEducation || (Array.isArray(parsed.data) && !parsed.data.length))) {
      const groups: ResumeSourceLine[][] = []
      for (let child = position + 1; child < headings.length && headings[child].level > 2; child++) {
        if (headings[child].level !== 3) continue
        const start = headings[child].index
        let next = child + 1
        while (headings[next] && headings[next].level > 3) next++
        groups.push(lines.slice(start, headings[next]?.index ?? lines.length))
        child = next - 1
      }
      const introEnd = body.at(-1)?.end ?? lines[heading.index].end
      const entries = readResumeHeadingEntries(kind, groups, introEnd, eol)
      if (entries.data.length || heading.combinedEducation) {
        if (kind === 'education') values.education = entries.data as ResumeEducationEntry[]
        else values.work = entries.data as ResumeWorkEntry[]
        slots.push({ kind, edits: next => entries.edits(next[kind], (entry: IndexedEntry) => entry[sourceEntryIndex]) })
        continue
      }
    }

    if (kind === 'basics') values.basics = parsed.data as ResumeBasics
    else if (kind === 'education') values.education = parsed.data as ResumeEducationEntry[]
    else values.work = parsed.data as ResumeWorkEntry[]
    slots.push({ kind, edits(next) {
      const data = valuesFor(next, kind)
      if (sameValue(parsed.data, data)) return []
      const replacement = renderSlot(kind, data)
      const edits = parsed.owned.map((line, index) => ({ start: line.start, end: line.end, text: replacement[index] ?? '' }))
      if (replacement.length > parsed.owned.length) {
        const end = parsed.owned.at(-1)?.end ?? lines[heading.index].end
        edits.push({ start: end, end, text: eol + replacement.slice(parsed.owned.length).join(eol) })
      }
      return edits
    } })
  }

  const duplicateSections = (['basics', 'education', 'work'] as const)
    .filter(kind => (kind === 'basics' && profile?.duplicate) || slots.filter(slot => slot.kind === kind).length > 1)
  for (const kind of duplicateSections) {
    if (kind === 'basics') values.basics = emptyResumeBasics()
    else values[kind] = []
  }
  return { source: markdown, eol, values, duplicateSections, readonlyEmail: profile?.readonlyEmail ?? false, slots }
}

function sameValue(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right)
}

function detailLines(details: string) {
  return details.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => '- ' + line)
}

function renderBasics(data: ResumeBasics) {
  const lines: string[] = []
  const fields: [string, string][] = [
    ['姓名', data.name],
    ['电话', data.phone],
    ['邮箱', data.email],
    ['城市', data.city],
    ['求职意向', data.objective],
  ]
  for (const [label, value] of fields) {
    if (value.trim()) lines.push(`- ${label}：${value.trim()}`)
  }
  return lines
}

function renderEducation(entries: ResumeEducationEntry[]) {
  const lines: string[] = []
  for (const entry of entries) {
    const segments = [entry.period, entry.school, entry.major, entry.degree].map(value => value.trim())
    if (segments.some(Boolean)) lines.push('- ' + segments.join('｜'))
    lines.push(...detailLines(entry.details))
  }
  return lines
}

function renderWork(entries: ResumeWorkEntry[]) {
  const lines: string[] = []
  for (const entry of entries) {
    const segments = [entry.period, entry.company, entry.role].map(value => value.trim())
    if (segments.some(Boolean)) lines.push('- ' + segments.join('｜'))
    lines.push(...detailLines(entry.details))
  }
  return lines
}

function renderSlot(kind: ResumeFormSection, data: ResumeBasics | ResumeEducationEntry[] | ResumeWorkEntry[]) {
  return kind === 'basics' ? renderBasics(data as ResumeBasics)
    : kind === 'education' ? renderEducation(data as ResumeEducationEntry[])
      : renderWork(data as ResumeWorkEntry[])
}

function valuesFor(values: ResumeFormValues, kind: ResumeFormSection) {
  if (kind === 'basics') return values.basics
  return kind === 'education' ? values.education : values.work
}

function hasContent(kind: ResumeFormSection, values: ResumeFormValues) {
  if (kind === 'basics') {
    const basics = values.basics
    return Boolean(basics.name.trim() || basics.phone.trim() || basics.email.trim() ||
      basics.city.trim() || basics.objective.trim())
  }
  const entries = kind === 'education' ? values.education : values.work
  return entries.some(entry => Object.values(entry).some(value => value.trim()))
}

function newSection(kind: ResumeFormSection, values: ResumeFormValues, eol: string) {
  const heading = kind === 'basics' ? '## 个人信息' : kind === 'education' ? '## 教育经历' : '## 工作经历'
  return [heading, ...renderSlot(kind, valuesFor(values, kind))].join(eol)
}

export function renderResumeForm(doc: ResumeFormDocument, values: ResumeFormValues): string {
  const edits = doc.slots.filter(slot => !doc.duplicateSections.includes(slot.kind))
    .flatMap(slot => slot.edits(values)).sort((a, b) => a.start - b.start || a.end - b.end)
  const parts: string[] = []
  let cursor = 0
  for (const edit of edits) {
    parts.push(doc.source.slice(cursor, edit.start), edit.text)
    cursor = edit.end
  }
  parts.push(doc.source.slice(cursor))
  const present = new Set(doc.slots.map(slot => slot.kind))
  const additions = (['basics', 'education', 'work'] as const)
    .filter(kind => !present.has(kind) && !doc.duplicateSections.includes(kind))
    .filter(kind => hasContent(kind, values))
    .map(kind => newSection(kind, values, doc.eol))

  const out = parts.join('')
  if (!additions.length) return out
  const trailing = out.match(/(?:\r\n?|\n)+$/)?.[0].match(/\r\n?|\n/g)?.length ?? 0
  const separator = out ? doc.eol.repeat(Math.max(0, 2 - trailing)) : ''
  return out + separator + additions.join(doc.eol + doc.eol)
}
