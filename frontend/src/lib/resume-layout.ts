import type { PreviewBlock, ResumeInline } from './resumes.ts'

export interface ResumeContactField {
  label: string
  value: ResumeInline[]
}

export type ResumeLayoutNode =
  | { kind: 'name'; inline: ResumeInline[] }
  | { kind: 'subtitle'; inline: ResumeInline[] }
  | { kind: 'contact'; fields: ResumeContactField[] }
  | { kind: 'section'; inline: ResumeInline[] }
  | { kind: 'entry'; inline: ResumeInline[]; date: ResumeInline[] | null; tag: ResumeInline[] | null }
  | { kind: 'chips'; label: string; items: ResumeInline[][] }
  | { kind: 'block'; block: PreviewBlock }

export const resumeContactPattern = /^(城市|电话|邮箱|微信|GitHub|博客)\s*[:：]\s*/
const chipsPattern = /^(技术栈)\s*[:：]\s*/
export const resumeMarkerPattern = /^\/\/[ \t]*/
// Accept the resume "YYYY.MM - YYYY.MM" range or the open-ended "YYYY.MM - 至今".
export const resumeEntryDatePattern = /^(?:(?:19|20)\d{2}\.\d{1,2}\s*[-–—~至]\s*(?:(?:19|20)\d{2}\.\d{1,2}|至今|今)|至今)$/

function inlineText(tokens: readonly ResumeInline[]): string {
  return tokens.map(token => token.kind === 'math' ? token.raw : token.text).join('')
}

function inlinePrefix(tokens: ResumeInline[], pattern: RegExp) {
  const [first, ...rest] = tokens
  if (first?.kind !== 'text') return null
  const match = pattern.exec(first.text)
  if (!match) return null
  const text = first.text.slice(match[0].length)
  const value: ResumeInline[] = text ? [{ kind: 'text', text }, ...rest] : rest
  return { match, value }
}

function marker(inline: ResumeInline[]): ResumeInline[] | null {
  const value = inlinePrefix(inline, resumeMarkerPattern)?.value
  return value?.length ? value : null
}

function contactField(inline: ResumeInline[]): ResumeContactField | null {
  const prefix = inlinePrefix(inline, resumeContactPattern)
  return prefix ? { label: prefix.match[1]!, value: prefix.value } : null
}

function trimInline(tokens: ResumeInline[]): ResumeInline[] {
  const trimmed = [...tokens]
  const first = trimmed[0]
  if (first?.kind === 'text') {
    const text = first.text.trimStart()
    if (text) trimmed[0] = { kind: 'text', text }
    else trimmed.shift()
  }
  const last = trimmed[trimmed.length - 1]
  if (last?.kind === 'text') {
    const text = last.text.trimEnd()
    if (text) trimmed[trimmed.length - 1] = { kind: 'text', text }
    else trimmed.pop()
  }
  return trimmed
}

function splitInline(tokens: ResumeInline[], separator: string): ResumeInline[][] {
  const groups: ResumeInline[][] = [[]]
  for (const token of tokens) {
    if (token.kind !== 'text') {
      groups[groups.length - 1]!.push(token)
      continue
    }
    token.text.split(separator).forEach((part, index) => {
      if (index) groups.push([])
      if (part) groups[groups.length - 1]!.push({ kind: 'text', text: part })
    })
  }
  return groups.map(trimInline).filter(group => group.length > 0)
}

function chipsLine(inline: ResumeInline[]): ResumeLayoutNode | null {
  const prefix = inlinePrefix(inline, chipsPattern)
  if (!prefix) return null
  const items = splitInline(prefix.value, '、')
  return items.length ? { kind: 'chips', label: prefix.match[1]!, items } : null
}

export function resumeLayout(blocks: readonly PreviewBlock[]): ResumeLayoutNode[] {
  const nodes: ResumeLayoutNode[] = []
  let named = false
  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index]!
    if (block.kind === 'heading' && block.level === 1 && !named) {
      named = true
      nodes.push({ kind: 'name', inline: block.inline })
      const next = blocks[index + 1]
      if (next?.kind === 'text') {
        const subtitle = marker(next.inline)
        if (subtitle) {
          nodes.push({ kind: 'subtitle', inline: subtitle })
          index++
        }
      }
      continue
    }
    if (block.kind === 'heading' && block.level === 2) {
      nodes.push({ kind: 'section', inline: block.inline })
      continue
    }
    if (block.kind === 'heading' && block.level === 3) {
      const entry: { kind: 'entry'; inline: ResumeInline[]; date: ResumeInline[] | null; tag: ResumeInline[] | null } =
        { kind: 'entry', inline: block.inline, date: null, tag: null }
      const next = blocks[index + 1]
      if (next?.kind === 'text') {
        const following = marker(next.inline)
        if (following) {
          if (resumeEntryDatePattern.test(inlineText(following).trim())) {
            entry.date = following
          } else {
            entry.tag = following
          }
          index++
        }
      }
      nodes.push(entry)
      continue
    }
    if (block.kind === 'text') {
      const field = contactField(block.inline)
      if (field) {
        const fields = [field]
        while (index + 1 < blocks.length) {
          const next = blocks[index + 1]!
          if (next.kind !== 'text') break
          const nextField = contactField(next.inline)
          if (!nextField) break
          fields.push(nextField)
          index++
        }
        nodes.push({ kind: 'contact', fields })
        continue
      }
      const chips = chipsLine(block.inline)
      if (chips) {
        nodes.push(chips)
        continue
      }
    }
    nodes.push({ kind: 'block', block })
  }
  return nodes
}
