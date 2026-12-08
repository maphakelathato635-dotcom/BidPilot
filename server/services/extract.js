/**
 * Document text extraction and RFP signal detection.
 *
 * Everything produced here is a *suggestion*. The API stores nothing until a
 * human confirms each item, and every suggestion carries `needsConfirmation`.
 * When a format cannot be read automatically the caller receives
 * `status: 'manual'` and the UI falls back to manual entry.
 */
import zlib from 'node:zlib'
import JSZip from 'jszip'

export const ACCEPTED_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'txt', 'csv']

export function fileKind(filename, mimeType = '') {
  const ext = String(filename || '').toLowerCase().split('.').pop()
  if (ACCEPTED_EXTENSIONS.includes(ext)) return ext
  if (mimeType === 'application/pdf') return 'pdf'
  if (mimeType.includes('wordprocessingml')) return 'docx'
  if (mimeType.includes('spreadsheetml')) return 'xlsx'
  if (mimeType.startsWith('text/')) return 'txt'
  return null
}

function decodeXmlEntities(value) {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, d) => String.fromCharCode(Number(d)))
}

function xmlParagraphs(xml) {
  return decodeXmlEntities(
    xml
      .replace(/<w:tab[^>]*\/>/g, '\t')
      .replace(/<w:br[^>]*\/>/g, '\n')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<[^>]+>/g, ''),
  )
}

async function docxText(buffer) {
  const zip = await JSZip.loadAsync(buffer)
  const main = zip.file('word/document.xml')
  if (!main) throw new Error('This DOCX file has no readable document body.')
  const xml = await main.async('string')
  const parts = [xmlParagraphs(xml)]
  for (const name of Object.keys(zip.files)) {
    if (/^word\/(header|footer)\d*\.xml$/.test(name)) {
      parts.push(xmlParagraphs(await zip.file(name).async('string')))
    }
  }
  return parts.join('\n')
}

async function xlsxText(buffer) {
  const zip = await JSZip.loadAsync(buffer)
  const shared = []
  const sharedFile = zip.file('xl/sharedStrings.xml')
  if (sharedFile) {
    const xml = await sharedFile.async('string')
    for (const match of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      shared.push(decodeXmlEntities(match[1].replace(/<[^>]+>/g, '')))
    }
  }
  const sheetNames = Object.keys(zip.files)
    .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
    .sort()
  const lines = []
  for (const name of sheetNames) {
    const xml = await zip.file(name).async('string')
    lines.push(`# ${name.replace('xl/worksheets/', '').replace('.xml', '')}`)
    for (const rowMatch of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = []
      for (const cellMatch of rowMatch[1].matchAll(/<c[^>]*?(?:t="([^"]+)")?[^>]*>([\s\S]*?)<\/c>/g)) {
        const type = cellMatch[1]
        const body = cellMatch[2]
        const valueMatch = body.match(/<v>([\s\S]*?)<\/v>/)
        const inlineMatch = body.match(/<is>([\s\S]*?)<\/is>/)
        let value = ''
        if (type === 's' && valueMatch) value = shared[Number(valueMatch[1])] ?? ''
        else if (inlineMatch) value = decodeXmlEntities(inlineMatch[1].replace(/<[^>]+>/g, ''))
        else if (valueMatch) value = decodeXmlEntities(valueMatch[1])
        cells.push(value.trim())
      }
      const line = cells.filter((c) => c !== '').join(' | ')
      if (line) lines.push(line)
    }
  }
  return lines.join('\n')
}

function decodePdfString(raw) {
  return raw.replace(/\\([nrtbf()\\])/g, (_m, ch) => {
    const map = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' }
    return map[ch] ?? ch
  })
}

function pdfContentToText(content) {
  const chunks = []
  const textBlock = content.match(/BT[\s\S]*?ET/g) || [content]
  for (const block of textBlock) {
    for (const op of block.matchAll(/(\((?:\\.|[^\\()])*\)|<[0-9A-Fa-f\s]+>)\s*(?:Tj|TJ|'|")/g)) {
      const token = op[1]
      if (token.startsWith('<')) {
        const hex = token.slice(1, -1).replace(/\s+/g, '')
        let text = ''
        for (let i = 0; i + 1 < hex.length; i += 2) {
          const code = parseInt(hex.slice(i, i + 2), 16)
          if (code >= 32 && code < 127) text += String.fromCharCode(code)
        }
        chunks.push(text)
      } else {
        chunks.push(decodePdfString(token.slice(1, -1)))
      }
    }
    for (const arr of block.matchAll(/\[([\s\S]*?)\]\s*TJ/g)) {
      const inner = [...arr[1].matchAll(/\((?:\\.|[^\\()])*\)/g)].map((m) =>
        decodePdfString(m[0].slice(1, -1)),
      )
      if (inner.length) chunks.push(inner.join(''))
    }
    chunks.push('\n')
  }
  return chunks.join(' ').replace(/[ \t]+/g, ' ')
}

function pdfText(buffer) {
  const raw = buffer.toString('latin1')
  const collected = []
  let index = 0
  while (index < raw.length) {
    const start = raw.indexOf('stream', index)
    if (start === -1) break
    let dataStart = start + 6
    if (raw[dataStart] === '\r') dataStart += 1
    if (raw[dataStart] === '\n') dataStart += 1
    const end = raw.indexOf('endstream', dataStart)
    if (end === -1) break
    const chunk = buffer.subarray(dataStart, end)
    let decoded = null
    try {
      decoded = zlib.inflateSync(chunk).toString('latin1')
    } catch {
      try {
        decoded = zlib.inflateRawSync(chunk).toString('latin1')
      } catch {
        decoded = chunk.toString('latin1')
      }
    }
    if (/BT[\s\S]*?ET/.test(decoded)) collected.push(pdfContentToText(decoded))
    index = end + 9
  }
  return collected.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

export async function extractText(buffer, kind) {
  if (!kind) return { status: 'unsupported', text: '', method: null, warning: 'Unsupported file type.' }
  try {
    if (kind === 'txt' || kind === 'csv') {
      return { status: 'extracted', text: buffer.toString('utf8'), method: 'plain-text', warning: null }
    }
    if (kind === 'docx') {
      const text = await docxText(buffer)
      if (!text.trim()) throw new Error('No text found in document.')
      return { status: 'extracted', text, method: 'ooxml-docx', warning: null }
    }
    if (kind === 'xlsx') {
      const text = await xlsxText(buffer)
      if (!text.trim()) throw new Error('No text found in spreadsheet.')
      return { status: 'extracted', text, method: 'ooxml-xlsx', warning: null }
    }
    if (kind === 'pdf') {
      const text = pdfText(buffer)
      if (!text || text.length < 20) {
        return {
          status: 'manual',
          text: '',
          method: 'pdf-scan',
          warning:
            'This PDF appears to be scanned or uses an unsupported font encoding. Paste the text or add questions manually — nothing was imported automatically.',
        }
      }
      return { status: 'extracted', text, method: 'pdf-stream', warning: null }
    }
  } catch (err) {
    return { status: 'manual', text: '', method: kind, warning: `Could not read this file (${err.message}). Use manual entry.` }
  }
  return { status: 'manual', text: '', method: kind, warning: 'Manual entry required.' }
}

const DATE_PATTERNS = [
  /\b\d{4}-\d{2}-\d{2}\b/g,
  /\b\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\b/g,
  /\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}\b/gi,
  /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}\b/gi,
]

const QUESTION_HINTS =
  /^(?:q(?:uestion)?\s*\d+[).:-]|\d+[).]|\d+\.\d+[).]?|[a-z][).])\s+/i
const QUESTION_VERBS =
  /^(please\s+)?(describe|explain|provide|outline|detail|state|confirm|demonstrate|list|summarise|summarize|indicate|specify|give|attach|submit|how|what|why|when|who|where|which)\b/i
const MANDATORY_HINTS = /\b(must|shall|mandatory|required|requirement|minimum|not exceeding|comply with|shall not)\b/i
const INSTRUCTION_HINTS =
  /\b(submission|submit|closing date|closing time|deadline|no later than|portal|tender box|upload|email your|late submissions)\b/i
const ATTACHMENT_HINTS =
  /\b(attach|attachment|annexure|annex|appendix|schedule\s+[a-z0-9]|form\s+[a-z0-9]|certified copy|supporting document)\b/i
const EVALUATION_HINTS =
  /\b(evaluation criteria|scoring|score|weighting|weighted|points|marked out of|assessment criteria|technical evaluation)\b/i

function cleanLine(line) {
  return line
    .replace(/^\s*(?:[•▪◦·*\-–—]|\d+[).]|q\d+[).]?)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function findDates(line) {
  const found = []
  for (const pattern of DATE_PATTERNS) {
    const matches = line.match(pattern)
    if (matches) found.push(...matches)
  }
  return found
}

/**
 * Heuristic analysis of extracted text. Returns candidate questions,
 * requirements, instructions, dates, attachments and evaluation criteria.
 */
export function analyseDocument(text, { maxQuestions = 60, maxRequirements = 80 } = {}) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 2)

  const questions = []
  const requirements = []
  const instructions = []
  const attachments = []
  const evaluation = []
  const dates = []
  let section = null
  const seen = new Set()

  const push = (list, item, cap) => {
    if (list.length >= cap) return
    const text =
      typeof item === 'string'
        ? item
        : item.prompt ?? item.name ?? item.description ?? item.title ?? JSON.stringify(item)
    const key = String(text).toLowerCase().slice(0, 120)
    if (seen.has(key)) return
    seen.add(key)
    list.push(item)
  }

  for (const rawLine of lines) {
    const line = cleanLine(rawLine)
    if (!line) continue

    if (line.length < 70 && /^[A-Z0-9][A-Za-z0-9 &/().,'-]{2,68}$/.test(line) && !/[.?!]$/.test(line)) {
      if (/^(section|part|annexure|appendix)\b/i.test(line) || line === line.toUpperCase()) {
        section = line.slice(0, 120)
      }
    }

    if (line.includes('?')) {
      push(questions, { prompt: line.slice(0, 1000), section, mandatory: false }, maxQuestions)
    } else if (QUESTION_HINTS.test(rawLine) && QUESTION_VERBS.test(line)) {
      push(questions, { prompt: line.slice(0, 1000), section, mandatory: false }, maxQuestions)
    } else if (QUESTION_VERBS.test(line) && line.length > 40 && line.length < 400) {
      push(questions, { prompt: line.slice(0, 1000), section, mandatory: false }, maxQuestions)
    }

    if (MANDATORY_HINTS.test(line) && line.length > 12) {
      push(
        requirements,
        {
          name: line.slice(0, 140),
          description: line.slice(0, 1200),
          mandatory: /\b(must|shall|mandatory|required)\b/i.test(line),
          category: section,
        },
        maxRequirements,
      )
    }

    if (INSTRUCTION_HINTS.test(line) && line.length > 15) push(instructions, line.slice(0, 600), 25)
    if (ATTACHMENT_HINTS.test(line) && line.length > 8) push(attachments, line.slice(0, 300), 30)
    if (EVALUATION_HINTS.test(line) && line.length > 8) push(evaluation, line.slice(0, 400), 25)

    const lineDates = findDates(line)
    if (lineDates.length) {
      for (const d of lineDates.slice(0, 3)) {
        if (dates.length >= 25) break
        dates.push({ value: d, context: line.slice(0, 200) })
      }
    }
  }

  return {
    needsConfirmation: true,
    questions: questions.map((q) => ({ ...q, confidence: 'suggested' })),
    requirements: requirements.map((r) => ({ ...r, confidence: 'suggested' })),
    instructions,
    attachments,
    evaluation,
    dates,
    stats: {
      characters: String(text || '').length,
      lines: lines.length,
      questions: questions.length,
      requirements: requirements.length,
    },
  }
}
