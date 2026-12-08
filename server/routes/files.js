import express from 'express'
import multer from 'multer'
import { all, get, run } from '../db.js'
import { requireAuth, requireRole, requireWorkspace } from '../auth.js'
import { presentFile } from '../lib/present.js'
import { errors, nowIso, str, uid } from '../lib/util.js'
import { deleteObject, getObject, putObject } from '../services/storage.js'
import { logActivity } from '../services/events.js'

export const router = express.Router()
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } })

const MAX_BYTES = 20 * 1024 * 1024

export const ALLOWED_MIME = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/plain',
  'text/csv',
  'image/png',
  'image/jpeg',
  'image/svg+xml',
  'application/msword',
])

export function safeName(name) {
  return str(String(name || 'file').replace(/[\r\n"]/g, ''), 160, 'file')
}

/** Store a buffer as a private file owned by the workspace. */
export async function storeFile({ workspaceId, userId, buffer, name, mimeType }) {
  if (!buffer || !buffer.length) throw errors.bad('The uploaded file is empty.')
  if (buffer.length > MAX_BYTES) throw errors.bad('Files must be 20 MB or smaller.')
  const fileId = uid()
  const cleanName = safeName(name)
  const { storage, storageKey } = await putObject({
    workspaceId,
    fileId,
    name: cleanName,
    buffer,
    mimeType: mimeType || 'application/octet-stream',
  })
  await run(
    `INSERT INTO files (id, workspace_id, name, mime_type, size, storage, storage_key, uploaded_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [fileId, workspaceId, cleanName, mimeType || 'application/octet-stream', buffer.length, storage, storageKey, userId, nowIso()],
  )
  return get('SELECT * FROM files WHERE id = ?', [fileId])
}

export async function readFileRow(row) {
  return getObject(row.storage, row.storage_key)
}

router.use(requireAuth, requireWorkspace)

router.post('/', requireRole('editor'), upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw errors.bad('Choose a file to upload.')
    const mime = req.file.mimetype || 'application/octet-stream'
    if (!ALLOWED_MIME.has(mime) && !/\.(pdf|docx|xlsx|txt|csv|png|jpe?g|svg|doc)$/i.test(req.file.originalname || '')) {
      throw errors.bad('Unsupported file type. Upload PDF, DOCX, XLSX, TXT, CSV or an image.')
    }
    const row = await storeFile({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      buffer: req.file.buffer,
      name: req.file.originalname,
      mimeType: mime,
    })
    res.status(201).json({ file: presentFile(row) })
  } catch (err) {
    next(err)
  }
})

router.get('/:fileId/download', async (req, res, next) => {
  try {
    const row = await get('SELECT * FROM files WHERE id = ? AND workspace_id = ?', [
      req.params.fileId,
      req.auth.workspaceId,
    ])
    if (!row) throw errors.notFound('File not found.')
    const buffer = await readFileRow(row)
    res.setHeader('Content-Type', row.mime_type || 'application/octet-stream')
    res.setHeader('Content-Disposition', `attachment; filename="${safeName(row.name)}"`)
    res.setHeader('Cache-Control', 'private, no-store')
    res.send(buffer)
  } catch (err) {
    next(err)
  }
})

router.delete('/:fileId', requireRole('editor'), async (req, res, next) => {
  try {
    const row = await get('SELECT * FROM files WHERE id = ? AND workspace_id = ?', [
      req.params.fileId,
      req.auth.workspaceId,
    ])
    if (!row) throw errors.notFound('File not found.')
    await deleteObject(row.storage, row.storage_key)
    await run('DELETE FROM files WHERE id = ?', [row.id])
    await run('UPDATE knowledge_items SET file_id = NULL WHERE file_id = ?', [row.id])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'file.deleted',
      entityType: 'file',
      entityId: row.id,
      summary: `${req.auth.user.full_name} deleted file ${row.name}`,
    })
    res.json({ ok: true })
  } catch (err) {
    next(err)
  }
})
