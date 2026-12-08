import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { SCHEMA } from './sql/schema.js'

const require = createRequire(import.meta.url)

export const DATA_DIR = process.env.BIDPILOT_DATA_DIR
  ? path.resolve(process.env.BIDPILOT_DATA_DIR)
  : path.resolve(process.cwd(), 'data')

const DB_FILE = path.join(DATA_DIR, 'bidpilot.db')

let mode = 'sqlite'
let sqlite = null
let pool = null
let saveTimer = null

/** 'postgres' when SUPABASE_DB_URL is configured, otherwise 'sqlite'. */
export function databaseMode() {
  return mode
}

function normalise(params = []) {
  return params.map((v) => {
    if (v === undefined) return null
    if (typeof v === 'boolean') return v ? 1 : 0
    return v
  })
}

/** Convert `?` placeholders to Postgres `$n` placeholders. */
function toPg(sql) {
  let i = 0
  return sql.replace(/\?/g, () => `$${++i}`)
}

function persistNow() {
  if (mode !== 'sqlite' || !sqlite) return
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    const tmp = `${DB_FILE}.tmp`
    fs.writeFileSync(tmp, Buffer.from(sqlite.export()))
    fs.renameSync(tmp, DB_FILE)
  } catch (err) {
    console.error('[bidpilot] could not persist embedded database:', err.message)
  }
}

function markDirty() {
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = null
    persistNow()
  }, 200)
  if (typeof saveTimer.unref === 'function') saveTimer.unref()
}

export async function initDb() {
  if (process.env.SUPABASE_DB_URL) {
    const pgMod = await import('pg')
    const PgPool = pgMod.default?.Pool ?? pgMod.Pool
    pool = new PgPool({
      connectionString: process.env.SUPABASE_DB_URL,
      max: 5,
      ssl: /sslmode=require|supabase\.(co|com|net)/i.test(process.env.SUPABASE_DB_URL)
        ? { rejectUnauthorized: false }
        : undefined,
    })
    await pool.query(SCHEMA)
    mode = 'postgres'
    return mode
  }

  const initSqlJs = require('sql.js')
  const SQL = await initSqlJs({ locateFile: (file) => require.resolve(`sql.js/dist/${file}`) })
  fs.mkdirSync(DATA_DIR, { recursive: true })
  sqlite = fs.existsSync(DB_FILE)
    ? new SQL.Database(fs.readFileSync(DB_FILE))
    : new SQL.Database()
  sqlite.run(SCHEMA)
  persistNow()
  mode = 'sqlite'
  return mode
}

export async function all(sql, params = []) {
  if (mode === 'postgres') {
    const res = await pool.query(toPg(sql), normalise(params))
    return res.rows
  }
  const stmt = sqlite.prepare(sql)
  try {
    stmt.bind(normalise(params))
    const rows = []
    while (stmt.step()) rows.push(stmt.getAsObject())
    return rows
  } finally {
    stmt.free()
  }
}

export async function get(sql, params = []) {
  const rows = await all(sql, params)
  return rows[0] ?? null
}

export async function run(sql, params = []) {
  if (mode === 'postgres') {
    const res = await pool.query(toPg(sql), normalise(params))
    return { changes: res.rowCount ?? 0 }
  }
  sqlite.run(sql, normalise(params))
  const changes = sqlite.getRowsModified()
  markDirty()
  return { changes }
}

export function flush() {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  persistNow()
}

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    flush()
    process.exit(0)
  })
}
