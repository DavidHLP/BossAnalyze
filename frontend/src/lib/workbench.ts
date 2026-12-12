import type { ResumeRecord } from '@/api/resume/resume'
import { resumeStamp, resumeTime } from './resumes.ts'

export function recentResume(rows: ResumeRecord[], userId?: number) {
  // The list endpoint is session-scoped. Some session profiles omit the numeric ID.
  const latest = rows
    .filter(row => userId == null || row.userId === userId)
    .sort((a, b) => resumeStamp(b.updatedAt ?? b.createdAt) - resumeStamp(a.updatedAt ?? a.createdAt))[0]
  if (!latest) return null
  return { id: latest.id, title: latest.title, time: resumeTime(latest.updatedAt ?? latest.createdAt) }
}
