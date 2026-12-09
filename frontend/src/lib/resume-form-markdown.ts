import type { ResumeBasics, ResumeEducationEntry, ResumeWorkEntry } from './resume-form.ts'
import { resumeContactPattern, resumeEntryDatePattern, resumeMarkerPattern } from './resume-layout.ts'

export interface ResumeSourceLine {
  text: string
  start: number
  end: number
  endWithEol: number
}

export interface ResumeSourceEdit {
  start: number
  end: number
  text: string
}

interface Field {
  start: number
  end: number
  value: string
  format?: (value: string) => string
}

function readField(line: ResumeSourceLine, from: number, raw = line.text.slice(from)): Field {
  const start = line.start + from + raw.length - raw.trimStart().length
  const value = raw.trim()
  return { start, end: start + value.length, value }
}

function editField(edits: ResumeSourceEdit[], field: Field, value: string) {
  const text = value.trim()
  if (field.value !== text) {
    edits.push({ start: field.start, end: field.end, text: field.format?.(text) ?? text })
  }
}

const PROFILE_HEADING = /^ {0,3}#(?:[ \t]+|$)/
const CONTACT_FIELDS = { 城市: 'city', 电话: 'phone', 邮箱: 'email' } as const
const CONTACT_LINE = /^[\p{L}\p{N}][\p{L}\p{N} /_-]*\s*[:：]/u
const MAILTO = /^\[([^\]]*)\]\((mailto:)([^()\s]*)\)$/i
const CITY_SUFFIX = /\s*\/\s*\d+\s*岁\s*$/

const BASIC_FIELDS = [
  ['name', '姓名', '名字', 'name'],
  ['phone', '电话', '手机', '手机号', '联系电话', 'phone', 'tel', 'telephone', 'mobile'],
  ['email', '邮箱', '电子邮箱', 'email', 'e-mail'],
  ['city', '城市', '所在城市', '现居', '现居地', '所在地', 'location', 'city'],
  ['objective', '求职意向', '意向岗位', '目标岗位', '期望职位', 'objective', 'job objective', 'target position'],
] as const
const BASIC_KEYS = new Map<string, keyof ResumeBasics>(
  BASIC_FIELDS.flatMap(([key, ...labels]) => labels.map(label => [label, key] as const)),
)
const BASIC_LINE = /^ {0,3}(?:[-*+][ \t]+)?([^：:]+)[：:][ \t]*/

export function emptyResumeBasics(): ResumeBasics {
  return { name: '', phone: '', email: '', city: '', objective: '' }
}

export function renderBasics(data: ResumeBasics) {
  return BASIC_FIELDS.filter(([key]) => data[key].trim()).map(([key, label]) => `- ${label}：${data[key].trim()}`)
}

function readEmail(field: Field) {
  const mailto = MAILTO.exec(field.value)
  if (mailto && mailto[1] === mailto[3]) {
    field.value = mailto[1]
    field.format = value => `[${value}](${mailto[2]}${value})`
    return false
  }
  return /[<>\[\]`]/.test(field.value)
}

export function readResumeBasics(lines: ResumeSourceLine[], headingEnd: number, eol: string) {
  const data = emptyResumeBasics()
  const fields = new Map<keyof ResumeBasics, { line: ResumeSourceLine; field: Field }>()
  let readonlyEmail = false
  for (const line of lines) {
    if (/^(?: {4}|\t)/.test(line.text)) continue
    const match = BASIC_LINE.exec(line.text)
    if (!match) continue
    const key = BASIC_KEYS.get(match[1].trim().replace(/^(\*\*|__)(.*)\1$/, '$2').trim().toLowerCase())
    if (!key || fields.has(key)) continue
    const field = readField(line, match[0].length)
    if (key === 'email') readonlyEmail = readEmail(field)
    if (key !== 'email' || !readonlyEmail) data[key] = field.value
    fields.set(key, { line, field })
  }
  return {
    data,
    readonlyEmail,
    edits(values: ResumeBasics) {
      const edits: ResumeSourceEdit[] = []
      const added = emptyResumeBasics()
      let end = headingEnd
      for (const [key, { line, field }] of fields) {
        if (key === 'email' && readonlyEmail) {
          end = line.end
        } else if (field.value && !values[key].trim()) {
          edits.push({ start: line.start, end: line.endWithEol, text: '' })
        } else {
          editField(edits, field, values[key])
          end = line.end
        }
      }
      for (const [key] of BASIC_FIELDS) {
        if (!fields.has(key)) added[key] = values[key]
      }
      const addition = renderBasics(added)
      if (addition.length) edits.push({ start: end, end, text: eol + addition.join(eol) })
      return edits
    },
  }
}

function headingText(line: ResumeSourceLine, from: number) {
  return line.text.replace(/[ \t]+#+[ \t]*$/, '').slice(from)
}

export function readResumeProfile(lines: ResumeSourceLine[], eol: string) {
  const content = lines.filter(line => line.text.trim())
  const [title, subtitle, firstContact] = content
  const titlePrefix = PROFILE_HEADING.exec(title?.text ?? '')
  const subtitlePrefix = resumeMarkerPattern.exec(subtitle?.text ?? '')
  if (!title || !titlePrefix || !subtitle || !subtitlePrefix || !firstContact || !resumeContactPattern.test(firstContact.text)) return null

  type ContactKey = typeof CONTACT_FIELDS[keyof typeof CONTACT_FIELDS]
  const contacts = new Map<ContactKey, Field>()
  let contactEnd = firstContact.end
  let readonlyEmail = false
  let duplicate = false
  for (const line of content.slice(2)) {
    if (!CONTACT_LINE.test(line.text)) break
    contactEnd = line.end
    const match = resumeContactPattern.exec(line.text)
    if (!match || !(match[1] in CONTACT_FIELDS)) continue
    const key = CONTACT_FIELDS[match[1] as keyof typeof CONTACT_FIELDS]
    if (contacts.has(key)) duplicate = true
    const from = match[0].length
    const field = key === 'city' ? readField(line, from, line.text.slice(from).replace(CITY_SUFFIX, '')) : readField(line, from)
    if (key === 'email') readonlyEmail = readEmail(field) || readonlyEmail
    contacts.set(key, field)
  }
  if (contacts.size < 2) return null

  const name = readField(title, titlePrefix[0].length, headingText(title, titlePrefix[0].length))
  const objective = readField(subtitle, subtitlePrefix[0].length)
  const data: ResumeBasics = {
    name: name.value, objective: objective.value, city: contacts.get('city')?.value ?? '',
    phone: contacts.get('phone')?.value ?? '', email: readonlyEmail ? '' : contacts.get('email')?.value ?? '',
  }
  return {
    data,
    duplicate,
    readonlyEmail,
    edits(values: ResumeBasics) {
      const edits: ResumeSourceEdit[] = []
      const addedContacts: string[] = []
      editField(edits, name, values.name)
      editField(edits, objective, values.objective)
      for (const label of Object.keys(CONTACT_FIELDS) as (keyof typeof CONTACT_FIELDS)[]) {
        const key = CONTACT_FIELDS[label]
        if (key === 'email' && readonlyEmail) continue
        const field = contacts.get(key)
        if (field) editField(edits, field, values[key])
        else if (values[key].trim()) addedContacts.push(`${eol}${label}: ${values[key].trim()}`)
      }
      if (addedContacts.length) edits.push({ start: contactEnd, end: contactEnd, text: addedContacts.join('') })
      return edits
    },
  }
}

const ENTRY_HEADING = /^ {0,3}###[ \t]+/
const ENTRY_BULLET = /^[-*+][ \t]+/
const DEGREE_SUFFIX = /[（(]GPA\b.*[）)]$/i
const ROLE_SUFFIX = /[（(][^（）()]*\s·\s[^（）()]*[）)]$/
const PERIOD_LABEL = '时间：'

type Entry = ResumeEducationEntry | ResumeWorkEntry
type EntryKind = 'education' | 'work'

interface SourceEntry<T extends Entry> {
  data: T
  end: number
  edits: (entry: T | undefined) => ResumeSourceEdit[]
}

export function renderWork(entries: ResumeWorkEntry[]) {
  return entries.flatMap(entry => {
    const segments = [entry.period, entry.company, entry.role].map(value => value.trim())
    const details = entry.details.split(/\r\n?|\n/).map(text => text.trim()).filter(Boolean).map(text => '- ' + text)
    return segments.some(Boolean) ? ['- ' + segments.join('｜'), ...details] : details
  })
}

function periodText(value: string) {
  return !value || resumeEntryDatePattern.test(value) ? value : PERIOD_LABEL + value
}

function newEntry(kind: EntryKind, entry: Entry, eol: string) {
  const fields = kind === 'education' && 'school' in entry ? [entry.school, entry.major, entry.degree]
    : 'company' in entry ? [entry.company, entry.role] : []
  const details = entry.details.split(/\r?\n/).map(text => text.trim()).filter(Boolean)
  return [`### ${fields.map(value => value.trim()).join('｜')}`, '', `// ${periodText(entry.period.trim())}`,
    ...(details.length ? ['', ...details.map(text => '- ' + text)] : [])].join(eol)
}

function detailEdits(lines: ResumeSourceLine[], fields: Field[], details: string, eol: string, end: number, prefix: string) {
  const edits: ResumeSourceEdit[] = []
  const values = details.split(/\r\n?|\n/).map(text => text.trim()).filter(Boolean)
  let first = 0
  let oldEnd = fields.length
  let newEnd = values.length
  while (first < oldEnd && first < newEnd && fields[first].value === values[first]) first++
  while (first < oldEnd && first < newEnd && fields[oldEnd - 1].value === values[newEnd - 1]) {
    oldEnd--
    newEnd--
  }
  for (let index = first; index < oldEnd; index++) {
    if (index < newEnd) editField(edits, fields[index], values[index])
    else edits.push({ start: lines[index].start, end: lines[index].end, text: '' })
  }
  if (newEnd > oldEnd) {
    const extra = values.slice(oldEnd, newEnd).map(value => '- ' + value).join(eol)
    const nextLine = lines[oldEnd]
    if (nextLine) edits.push({ start: nextLine.start, end: nextLine.start, text: extra + eol })
    else edits.push({ start: end, end, text: prefix + extra })
  }
  return edits
}

function readEntry(kind: EntryKind, lines: ResumeSourceLine[], eol: string) {
  const [heading, ...body] = lines
  const prefix = ENTRY_HEADING.exec(heading.text)
  if (!prefix) return null
  const segments = headingText(heading, prefix[0].length).split('｜')
  if (kind === 'work' ? segments.length !== 2 : segments.length < 3) return null
  let columnStart = prefix[0].length
  const fields = segments.map((segment, index) => {
    const suffix = kind === 'work' && index === 1 ? ROLE_SUFFIX : kind === 'education' && index === 2 ? DEGREE_SUFFIX : null
    const raw = suffix ? segment.trimEnd().replace(suffix, '') : segment
    const field = readField(heading, columnStart, raw)
    columnStart += segment.length + 1
    return field
  })
  const content = body.filter(line => line.text.trim())
  const [periodLine, ...detailLines] = content
  if (!periodLine) return null
  const marker = resumeMarkerPattern.exec(periodLine.text)
  if (!marker) return null
  const period = readField(periodLine, marker[0].length)
  if (period.value.startsWith(PERIOD_LABEL)) {
    period.value = period.value.slice(PERIOD_LABEL.length)
  } else if (period.value && !resumeEntryDatePattern.test(period.value)) {
    return null
  }
  period.format = periodText
  const detailFields: Field[] = []
  for (const line of detailLines) {
    const bullet = ENTRY_BULLET.exec(line.text)
    if (!bullet) return null
    detailFields.push(readField(line, bullet[0].length))
  }

  const details = detailFields.map(field => field.value).join('\n')
  const end = content.at(-1)!.end
  const data: Entry = kind === 'education'
    ? { period: period.value, school: fields[0].value, major: fields[1].value, degree: fields[2].value, details }
    : { period: period.value, company: fields[0].value, role: fields[1].value, details }
  return {
    data,
    end,
    edits(entry: Entry | undefined): ResumeSourceEdit[] {
      if (!entry) return [{ start: heading.start, end, text: '' }]
      const edits: ResumeSourceEdit[] = []
      editField(edits, period, entry.period)
      if ('school' in entry) {
        editField(edits, fields[0], entry.school)
        editField(edits, fields[1], entry.major)
        editField(edits, fields[2], entry.degree)
      } else {
        editField(edits, fields[0], entry.company)
        editField(edits, fields[1], entry.role)
      }
      if (entry.details !== details) {
        edits.push(...detailEdits(detailLines, detailFields, entry.details, eol, end, detailLines.length ? eol : eol + eol))
      }
      return edits
    },
  }
}

function sourceEntries<T extends Entry>(entries: SourceEntry<T>[], introEnd: number, append: (entries: T[]) => string) {
  const end = entries.at(-1)?.end ?? introEnd
  return {
    data: entries.map(entry => entry.data),
    edits(values: T[], entryIndex: (entry: T) => number | undefined) {
      const indexed = values.map(entryIndex)
      const positional = values.length === entries.length && indexed.every(index => index === undefined)
      const edits = entries.flatMap((entry, index) => entry.edits(values[positional ? index : indexed.indexOf(index)]))
      if (!positional) {
        const additions = values.filter((entry, index) => indexed[index] === undefined && Object.values(entry).some(value => value.trim()))
        if (additions.length) {
          edits.push({ start: end, end, text: append(additions) })
        }
      }
      return edits
    },
  }
}

export function readResumeHeadingEntries(kind: EntryKind, groups: ResumeSourceLine[][], introEnd: number, eol: string) {
  const entries = groups.map(lines => readEntry(kind, lines, eol)).filter(entry => entry !== null)
  const separator = eol + eol
  return sourceEntries(entries, introEnd, additions => separator + additions.map(entry => newEntry(kind, entry, eol)).join(separator))
}

export function readResumeWorkEntries(lines: ResumeSourceLine[], headingEnd: number, eol: string) {
  const groups: { header: ResumeSourceLine; columns: Field[]; lines: ResumeSourceLine[]; details: Field[] }[] = []
  for (const line of lines) {
    const prefix = /^\s*[-*+]\s+/.exec(line.text)
    if (!prefix) continue
    let from = prefix[0].length
    const segments = line.text.slice(from).split('｜')
    if (segments.length === 3) {
      const columns = segments.map(segment => {
        const field = readField(line, from, segment)
        from += segment.length + 1
        return field
      })
      groups.push({ header: line, columns, lines: [], details: [] })
    } else {
      const group = groups.at(-1)
      group?.lines.push(line)
      group?.details.push(readField(line, from))
    }
  }
  const entries = groups.map(({ header, columns: [period, company, role], lines, details }) => {
    const end = lines.at(-1)?.end ?? header.end
    const data = { period: period.value, company: company.value, role: role.value, details: details.map(field => field.value).join('\n') }
    return {
      data,
      end,
      edits(entry: ResumeWorkEntry | undefined): ResumeSourceEdit[] {
        if (!entry) return [header, ...lines].map(line => ({ start: line.start, end: line.end, text: '' }))
        const edits: ResumeSourceEdit[] = []
        editField(edits, period, entry.period)
        editField(edits, company, entry.company)
        editField(edits, role, entry.role)
        if (entry.details !== data.details) edits.push(...detailEdits(lines, details, entry.details, eol, end, eol))
        return edits
      },
    }
  })
  return sourceEntries(entries, headingEnd, additions => eol + renderWork(additions).join(eol))
}
