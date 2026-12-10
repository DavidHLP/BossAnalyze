import { resumeThemeCss } from './resume-theme.ts'

export const RESUME_PAGE_WIDTH = '210mm'
export const RESUME_PAGE_HEIGHT = '297mm'
export const RESUME_PAGE_PADDING = '12mm 11mm'
export const RESUME_COMPACT_CLASS = 'resume-doc-compact'

export const RESUME_DOC_CSS = `
  .resume-page {
    box-sizing: border-box;
    width: ${RESUME_PAGE_WIDTH};
    min-height: ${RESUME_PAGE_HEIGHT};
    padding: ${RESUME_PAGE_PADDING};
    margin-inline: auto;
    background: #fff;
    color: #161616;
  }
  .resume-doc {
    font-family: "Noto Sans CJK SC", "Noto Sans CJK JP", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif;
    font-size: 10.5pt;
    line-height: 15pt;
    color: #161616;
    overflow-wrap: anywhere;
  }
  .resume-doc.${RESUME_COMPACT_CLASS} { font-size: 10pt; line-height: 1.35; }
  ${resumeThemeCss}
  ${[1, 2, 3].map(level => {
    const prefix = '--resume-h' + level
    return `.resume-doc :where(h${level}) {
      margin: var(${prefix}-before) 0 var(${prefix}-after);
      font-size: var(${prefix}-size);
      font-weight: var(${prefix}-weight);
      color: var(${prefix}-color);
      border-bottom: var(${prefix}-rule);
      padding-bottom: var(${prefix}-padding);
      break-after: avoid;
      text-wrap: wrap;
    }`
  }).join('\n')}
  .resume-doc :where(h1) { line-height: 1.33; letter-spacing: -0.025em; }
  .resume-doc :where(p, pre, ul, ol, figure, table, .resume-math-block) { margin: 0.5em 0; }
  .resume-name {
    margin: 0 0 1.5mm;
    font-size: 20pt;
    line-height: 1.2;
    font-weight: 600;
    letter-spacing: -0.02em;
  }
  .resume-doc[data-resume-theme="modern"] .resume-name {
    font-size: var(--resume-h1-size);
    font-weight: var(--resume-h1-weight);
  }
  .resume-subtitle {
    margin: 0 0 3mm;
    font-size: 11pt;
    line-height: 1.3;
    color: #444;
  }
  .resume-contact {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5mm 6mm;
    margin: 0 0 2mm;
    font-size: 9.5pt;
    line-height: 1.45;
  }
  .resume-contact-field { min-width: 0; }
  .resume-contact-label { font-weight: 600; }
  .resume-section {
    margin: 3mm 0 1.5mm;
    padding: 1mm 0 1mm 2.5mm;
    border-left: 3px solid #161616;
    background: #f2f2f2;
    font-size: 12pt;
    line-height: 1.3;
    font-weight: 600;
    break-after: avoid;
  }
  .resume-doc[data-resume-theme="modern"] .resume-section {
    font-size: var(--resume-h2-size);
    font-weight: var(--resume-h2-weight);
  }
  .resume-entry {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 4mm;
    margin: 1.5mm 0 0.5mm;
    padding: 0;
    border-bottom: 0;
    font-size: 11pt;
    line-height: 1.35;
    font-weight: 600;
  }
  .resume-entry-title { min-width: 0; }
  .resume-entry-tag {
    min-width: 0;
    max-width: 50%;
    margin-left: auto;
    text-align: right;
    font-size: 9pt;
    font-weight: 400;
    color: #666;
  }
  .resume-entry-date {
    margin-left: auto;
    font-weight: 400;
    white-space: nowrap;
  }
  .resume-doc > :first-child { margin-top: 0; }
  .resume-doc > :last-child { margin-bottom: 0; }
  .resume-doc p { orphans: 2; widows: 2; }
  .resume-doc hr { margin: 0.75em 0; border: 0; border-top: 1px solid var(--resume-rule-color); }
  .resume-doc :is(ul, ol) { margin: 0.5mm 0; padding-inline-start: 4mm; }
  .resume-doc li { margin-bottom: 0.5mm; }
  .resume-doc ul { list-style: disc; }
  .resume-doc ol { list-style: decimal; }
  .resume-doc :is(tr, li, figure, pre, .resume-math-block) { break-inside: avoid; }
  .resume-doc pre { white-space: pre-wrap; padding: 1.5mm 2mm; background: #f5f5f5; }
  .resume-doc code { font: 1em ui-monospace, monospace; }
  .resume-doc table { width: 100%; border-collapse: collapse; }
  .resume-doc thead { break-inside: avoid; }
  .resume-doc :is(th, td) { border-bottom: 0.5px solid #dcdcdc; padding: 1mm 2mm; text-align: left; vertical-align: top; }
  .resume-doc th { background: #f5f5f5; font-weight: 600; }
  .resume-doc a { color: var(--resume-link-color); text-decoration: underline; }
  .resume-doc img { display: block; max-width: 100%; max-height: 208px; width: auto; height: auto; }
  .resume-doc figcaption { opacity: 0.75; }
  .resume-doc .resume-math-block { display: block; overflow-x: auto; }
  .resume-chips { margin: 1mm 0 0.5mm; break-inside: avoid; }
  .resume-chips-label { margin-right: 1mm; font-weight: 600; }
  .resume-chip { display: inline-block; box-sizing: border-box; max-width: 100%; margin: 0 1mm 1mm 0; padding: 0.5mm 2mm; border-radius: 1mm; background: #f2f2f2; font-size: 8.5pt; line-height: 1.4; }
`
