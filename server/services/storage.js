/**
 * Private document storage.
 *
 * Documents are never publicly addressable. In local mode they live outside the
 * static bundle and are streamed only through an authenticated API route. When
 * Supabase is connected they are written to a private Storage bucket and read
 * back with the service-role key on the server (never in the browser).
 */
import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR } from '../db.js'

const BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'bidpilot-documents'

export function storageMode() {
  return process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? 'supabase'
    : 'local'
}

export function storageStatus() {
  return {
    mode: storageMode(),
    bucket: storageMode() === 'supabase' ? BUCKET : null,
    private: true,
  }
}

function localPath(storageKey) {
  const safe = storageKey.replace(/\.\./g, '').replace(/^\/+/, '')
  return path.join(DATA_DIR, 'uploads', safe)
}

export async function putObject({ workspaceId, fileId, name, buffer, mimeType }) {
  const key = `${workspaceId}/${fileId}-${String(name).replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80)}`
  if (storageMode() === 'supabase') {
    const url = `${process.env.SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/${BUCKET}/${key}`
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': mimeType || 'application/octet-stream',
        'x-upsert': 'true',
      },
      body: buffer,
    })
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      throw new Error(`Supabase storage upload failed (${res.status}): ${detail.slice(0, 200)}`)
    }
    return { storage: 'supabase', storageKey: key }
  }
  const target = localPath(key)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, buffer)
  return { storage: 'local', storageKey: key }
}

export async function getObject(storage, storageKey) {
  if (storage === 'supabase') {
    const url = `${process.env.SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/${BUCKET}/${storageKey}`
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` },
    })
    if (!res.ok) throw new Error(`Stored document could not be read (${res.status}).`)
    return Buffer.from(await res.arrayBuffer())
  }
  const target = localPath(storageKey)
  if (!fs.existsSync(target)) throw new Error('Stored document is no longer available.')
  return fs.readFileSync(target)
}

export async function deleteObject(storage, storageKey) {
  if (storage === 'supabase') {
    const url = `${process.env.SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/${BUCKET}/${storageKey}`
    await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` },
    }).catch(() => {})
    return
  }
  try {
    fs.unlinkSync(localPath(storageKey))
  } catch {
    /* already gone */
  }
}
