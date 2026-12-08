/**
 * Document generation for PDF and DOCX.
 *
 * Both formats are rendered from a single neutral document model so the
 * exported files keep consistent, readable formatting. BidPilot never submits a
 * proposal anywhere — exports are files the user downloads and sends themselves.
 */
import PDFDocument from 'pdfkit'
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  Table,
  TableRow,
  TableCell,
  WidthType,
  AlignmentType,
  BorderStyle,
} from 'docx'

const INK = '#101c2e'
const MUTED = '#5b6b80'
const ACCENT = '#0f9d6f'

function ascii(value) {
  return String(value ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00a0/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\u024F]/g, '')
}

/* ------------------------------------------------------------------ PDF ---- */

function renderPdf(model) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 54, info: { Title: ascii(model.title) } })
      const chunks = []
      doc.on('data', (c) => chunks.push(c))
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.on('error', reject)

      doc.fillColor(INK).font('Helvetica-Bold').fontSize(20).text(ascii(model.title))
      if (model.subtitle) {
        doc.moveDown(0.3).font('Helvetica').fontSize(11).fillColor(MUTED).text(ascii(model.subtitle))
      }
      if (model.brand) {
        doc.fontSize(8.5).fillColor(ACCENT).text(ascii(model.brand))
      }
      if (model.meta?.length) {
        doc.moveDown(0.8)
        for (const [label, value] of model.meta) {
          doc
            .font('Helvetica-Bold')
            .fontSize(9.5)
            .fillColor(INK)
            .text(`${ascii(label)}: `, { continued: true })
            .font('Helvetica')
            .fillColor(MUTED)
            .text(ascii(value ?? '-'))
        }
      }
      doc.moveDown(1)
      doc
        .moveTo(54, doc.y)
        .lineTo(doc.page.width - 54, doc.y)
        .strokeColor('#dfe5ee')
        .stroke()
      doc.moveDown(1)

      for (const section of model.sections || []) {
        doc.font('Helvetica-Bold').fontSize(12.5).fillColor(INK).text(ascii(section.heading))
        doc.moveDown(0.35)
        if (section.note) {
          doc.font('Helvetica-Oblique').fontSize(8.8).fillColor(MUTED).text(ascii(section.note))
          doc.moveDown(0.3)
        }
        for (const para of section.paragraphs || []) {
          doc.font('Helvetica').fontSize(10).fillColor('#25313f').text(ascii(para), { align: 'left' })
          doc.moveDown(0.45)
        }
        if (section.table) {
          const { headers, rows, widths } = section.table
          const totalWidth = doc.page.width - 108
          const cols = widths || headers.map(() => totalWidth / headers.length)
          const drawRow = (cells, bold) => {
            const startY = doc.y
            const heights = cells.map((cell, i) => {
              doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.6)
              return doc.heightOfString(ascii(cell), { width: cols[i] - 10 })
            })
            const rowHeight = Math.max(16, ...heights) + 6
            if (startY + rowHeight > doc.page.height - 60) {
              doc.addPage()
            }
            let x = 54
            const y = doc.y
            cells.forEach((cell, i) => {
              doc
                .font(bold ? 'Helvetica-Bold' : 'Helvetica')
                .fontSize(8.6)
                .fillColor(bold ? INK : '#25313f')
                .text(ascii(cell), x + 5, y + 3, { width: cols[i] - 10 })
              x += cols[i]
            })
            doc
              .moveTo(54, y + rowHeight)
              .lineTo(54 + totalWidth, y + rowHeight)
              .strokeColor('#e6ebf3')
              .stroke()
            doc.y = y + rowHeight + 2
          }
          drawRow(headers, true)
          for (const row of rows) drawRow(row, false)
        }
        doc.moveDown(0.9)
      }

      if (model.footer) {
        doc.moveDown(1)
        doc.font('Helvetica-Oblique').fontSize(8).fillColor(MUTED).text(ascii(model.footer))
      }
      doc.end()
    } catch (err) {
      reject(err)
    }
  })
}

/* ----------------------------------------------------------------- DOCX ---- */

async function renderDocx(model) {
  const children = []
  children.push(new Paragraph({ text: model.title, heading: HeadingLevel.HEADING_1 }))
  if (model.subtitle) {
    children.push(new Paragraph({ children: [new TextRun({ text: model.subtitle, color: '5b6b80' })] }))
  }
  if (model.brand) {
    children.push(
      new Paragraph({ children: [new TextRun({ text: model.brand, color: '0f9d6f', size: 18 })] }),
    )
  }
  if (model.meta?.length) {
    for (const [label, value] of model.meta) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `${label}: `, bold: true }),
            new TextRun({ text: String(value ?? '-') }),
          ],
          spacing: { after: 40 },
        }),
      )
    }
  }

  for (const section of model.sections || []) {
    children.push(
      new Paragraph({ text: section.heading, heading: HeadingLevel.HEADING_2, spacing: { before: 260 } }),
    )
    if (section.note) {
      children.push(
        new Paragraph({ children: [new TextRun({ text: section.note, italics: true, color: '5b6b80', size: 18 })] }),
      )
    }
    for (const para of section.paragraphs || []) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: para, size: 21 })],
          spacing: { after: 120 },
        }),
      )
    }
    if (section.table) {
      const { headers, rows } = section.table
      const border = { style: BorderStyle.SINGLE, size: 2, color: 'dfe5ee' }
      const tableRows = [
        new TableRow({
          tableHeader: true,
          children: headers.map(
            (h) =>
              new TableCell({
                borders: { top: border, bottom: border, left: border, right: border },
                children: [new Paragraph({ children: [new TextRun({ text: String(h), bold: true, size: 18 })] })],
              }),
          ),
        }),
        ...rows.map(
          (row) =>
            new TableRow({
              children: row.map(
                (cell) =>
                  new TableCell({
                    borders: { top: border, bottom: border, left: border, right: border },
                    children: [new Paragraph({ children: [new TextRun({ text: String(cell ?? ''), size: 18 })] })],
                  }),
              ),
            }),
        ),
      ]
      children.push(new Table({ rows: tableRows, width: { size: 100, type: WidthType.PERCENTAGE } }))
      children.push(new Paragraph({ text: '', spacing: { after: 160 } }))
    }
  }

  if (model.footer) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        children: [new TextRun({ text: model.footer, italics: true, size: 16, color: '5b6b80' })],
        spacing: { before: 260 },
      }),
    )
  }

  const doc = new Document({ sections: [{ properties: {}, children }] })
  return Packer.toBuffer(doc)
}

export async function renderDocument(model, format) {
  if (format === 'docx') {
    return {
      buffer: await renderDocx(model),
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      extension: 'docx',
    }
  }
  return { buffer: await renderPdf(model), mime: 'application/pdf', extension: 'pdf' }
}

/* ---------------------------------------------------------------- models --- */

const STATUS_LABELS = {
  draft: 'Draft',
  analysing: 'Analysing',
  in_progress: 'In progress',
  internal_review: 'Internal review',
  ready_for_submission: 'Ready for submission',
  submitted: 'Submitted',
  won: 'Won',
  lost: 'Lost',
  not_started: 'Not started',
  completed: 'Completed',
  needs_review: 'Needs review',
  not_applicable: 'Not applicable',
  missing: 'No answer yet',
  suggested: 'Suggested draft',
  approved: 'Approved',
}

export function label(value) {
  return STATUS_LABELS[value] || String(value ?? '').replace(/_/g, ' ')
}

function formatMoney(value, currency) {
  if (value === null || value === undefined || value === '') return '-'
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD', maximumFractionDigits: 0 }).format(Number(value))
  } catch {
    return `${currency || ''} ${Number(value).toLocaleString('en-US')}`
  }
}

function formatDate(value) {
  if (!value) return '-'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  return d.toISOString().slice(0, 10)
}

export function proposalResponseModel({ workspace, proposal, questions, stats, generatedBy }) {
  const answered = questions.filter((q) => q.answer_status === 'approved')
  return {
    title: proposal.title,
    subtitle: `${proposal.client_organisation}${proposal.reference ? ` · ${proposal.reference}` : ''}`,
    brand: workspace?.name ? `${workspace.name} · prepared with BidPilot` : 'Prepared with BidPilot',
    meta: [
      ['Status', label(proposal.status)],
      ['Submission deadline', formatDate(proposal.deadline)],
      ['Estimated value', formatMoney(proposal.estimated_value, proposal.currency)],
      ['Completion', `${stats.completion}%`],
      ['Approved answers', `${answered.length} of ${questions.length}`],
      ['Generated', `${formatDate(new Date().toISOString())}${generatedBy ? ` by ${generatedBy}` : ''}`],
    ],
    sections: [
      {
        heading: 'Proposal response',
        note: 'Only answers marked approved by a reviewer are included as confirmed responses. Suggested drafts are listed separately and are not part of the submission text.',
        paragraphs: proposal.opportunity_description ? [proposal.opportunity_description] : [],
      },
      ...questions
        .filter((q) => q.answer_status === 'approved')
        .map((q, index) => ({
          heading: `${index + 1}. ${q.prompt}`.slice(0, 180),
          note: q.section ? `Section: ${q.section}` : undefined,
          paragraphs: [q.answer || ''],
        })),
      {
        heading: 'Answers still requiring review',
        note: 'These items are not ready for submission.',
        table: {
          headers: ['Question', 'State'],
          rows: questions
            .filter((q) => q.answer_status !== 'approved')
            .slice(0, 80)
            .map((q) => [String(q.prompt).slice(0, 150), label(q.answer_status)]),
        },
      },
    ],
    footer:
      'This document was generated from BidPilot. BidPilot does not submit proposals to any procurement portal — check every answer before you submit.',
  }
}

export function checklistModel({ workspace, proposal, requirements }) {
  return {
    title: 'Requirement compliance checklist',
    subtitle: `${proposal.title} — ${proposal.client_organisation}`,
    brand: workspace?.name || 'BidPilot',
    meta: [
      ['Reference', proposal.reference || '-'],
      ['Deadline', formatDate(proposal.deadline)],
      ['Requirements', String(requirements.length)],
      ['Unresolved mandatory', String(requirements.filter((r) => r.mandatory && !['completed', 'not_applicable'].includes(r.status)).length)],
    ],
    sections: [
      {
        heading: 'Requirements',
        table: {
          headers: ['Requirement', 'Mandatory', 'Status', 'Owner', 'Evidence'],
          widths: [200, 55, 75, 75, 70],
          rows: requirements.map((r) => [
            String(r.name).slice(0, 120),
            r.mandatory ? 'Yes' : 'No',
            label(r.status),
            r.responsible_name || '-',
            r.evidence_file_id ? 'Attached' : '-',
          ]),
        },
      },
    ],
    footer: 'Generated by BidPilot. Statuses reflect the compliance matrix at the time of export.',
  }
}

export function capabilityModel({ workspace, items }) {
  const byCategory = new Map()
  for (const item of items) {
    if (!byCategory.has(item.category)) byCategory.set(item.category, [])
    byCategory.get(item.category).push(item)
  }
  return {
    title: 'Company capability statement',
    subtitle: workspace?.name || '',
    brand: 'Prepared with BidPilot',
    meta: [
      ['Approved knowledge items', String(items.length)],
      ['Country', workspace?.country || '-'],
      ['Website', workspace?.website || '-'],
      ['Generated', formatDate(new Date().toISOString())],
    ],
    sections: [...byCategory.entries()].map(([category, entries]) => ({
      heading: category,
      paragraphs: entries.flatMap((e) => [
        `${e.title}${e.review_status === 'approved' ? '' : ` (${label(e.review_status)})`}`,
        String(e.content || '').slice(0, 2500),
      ]),
    })),
    footer:
      'Generated from the company knowledge library. Items not marked approved are labelled and must be verified before external use.',
  }
}

export function reviewReportModel({ workspace, proposal, questions, requirements, stats }) {
  const unresolvedMandatory = requirements.filter(
    (r) => r.mandatory && !['completed', 'not_applicable'].includes(r.status),
  )
  return {
    title: 'Internal review report',
    subtitle: `${proposal.title} — ${proposal.client_organisation}`,
    brand: workspace?.name || 'BidPilot',
    meta: [
      ['Status', label(proposal.status)],
      ['Completion', `${stats.completion}%`],
      ['Questions', `${stats.approvedQuestions} approved / ${stats.totalQuestions} total`],
      ['Requirements', `${stats.completedRequirements} completed / ${stats.totalRequirements} total`],
      ['Unresolved mandatory', String(unresolvedMandatory.length)],
      ['Deadline', formatDate(proposal.deadline)],
    ],
    sections: [
      {
        heading: 'Blocking items',
        note: 'Mandatory requirements that are not completed or marked not applicable.',
        table: {
          headers: ['Requirement', 'Status', 'Owner'],
          widths: [300, 90, 100],
          rows: unresolvedMandatory.length
            ? unresolvedMandatory.map((r) => [String(r.name).slice(0, 150), label(r.status), r.responsible_name || '-'])
            : [['No blocking mandatory requirements', '-', '-']],
        },
      },
      {
        heading: 'Answers awaiting approval',
        table: {
          headers: ['Question', 'State', 'Assignee'],
          widths: [290, 90, 110],
          rows: questions
            .filter((q) => q.answer_status !== 'approved')
            .slice(0, 100)
            .map((q) => [String(q.prompt).slice(0, 140), label(q.answer_status), q.assignee_name || '-']),
        },
      },
    ],
    footer: 'Internal document — not for submission to the client.',
  }
}
