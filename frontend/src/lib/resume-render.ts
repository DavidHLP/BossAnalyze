import { RESUME_COMPACT_CLASS, RESUME_PAGE_HEIGHT, RESUME_PAGE_PADDING, RESUME_PAGE_WIDTH } from './resume-doc-style.ts'

const pageHeightMm = Number.parseInt(RESUME_PAGE_HEIGHT)
const [pagePaddingYMm] = RESUME_PAGE_PADDING.split(' ').map(value => Number.parseInt(value))

export const resumePageWidth = RESUME_PAGE_WIDTH
export const resumePageHeight = RESUME_PAGE_HEIGHT
export const resumePageMargin = RESUME_PAGE_PADDING
export const resumePageContentHeightPx = (pageHeightMm - pagePaddingYMm! * 2) * 96 / 25.4
export const resumeCompactClass = RESUME_COMPACT_CLASS
export const resumeFontSizePt = 11
export const resumeLineHeight = 1.5
export const resumeCompactFontSizePt = 10
export const resumeCompactLineHeight = 1.35

export function isResumeImageDataUrl(value: string | undefined): value is string {
  return typeof value === 'string' && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
}

export async function resumeImageDataUrl(blob: Blob): Promise<string> {
  const bitmap = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = Math.min(bitmap.width, 600)
    canvas.height = Math.max(1, Math.round(bitmap.height * canvas.width / bitmap.width))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('图片编码失败')
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const url = canvas.toDataURL(blob.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9)
    if (!isResumeImageDataUrl(url)) throw new Error('图片编码失败')
    return url
  } finally {
    bitmap.close()
  }
}
