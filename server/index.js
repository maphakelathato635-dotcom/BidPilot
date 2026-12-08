import express from 'express'
import cookieParser from 'cookie-parser'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { initDb, databaseMode } from './db.js'
import { attachAuth } from './auth.js'
import { errors } from './lib/util.js'
import { router as authRouter } from './routes/auth.js'
import { router as workspaceRouter } from './routes/workspace.js'
import { router as knowledgeRouter } from './routes/knowledge.js'
import { router as proposalsRouter } from './routes/proposals.js'
import { router as filesRouter } from './routes/files.js'
import { router as workRouter } from './routes/work.js'
import { aiStatus } from './services/ai.js'
import { emailStatus } from './services/email.js'
import { storageStatus } from './services/storage.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

export async function createApp() {
  await initDb()

  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1)
  app.use(express.json({ limit: '2mb' }))
  app.use(express.urlencoded({ extended: true, limit: '2mb' }))
  app.use(cookieParser())

  // Routes read req.body directly; guarantee an object even for empty requests.
  app.use((req, res, next) => {
    if (req.body === undefined || req.body === null) req.body = {}
    next()
  })

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.setHeader('X-Frame-Options', 'SAMEORIGIN')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self' data:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
    )
    if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store')
    next()
  })

  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      database: databaseMode(),
      ai: aiStatus().configured ? 'configured' : 'not_configured',
      email: emailStatus().configured ? 'configured' : 'not_configured',
      storage: storageStatus().mode,
      time: new Date().toISOString(),
    })
  })

  // Resolve the session cookie into req.auth for every API request.
  app.use('/api', attachAuth)

  app.use('/api/auth', authRouter)
  app.use('/api/workspace', workspaceRouter)
  app.use('/api/knowledge', knowledgeRouter)
  app.use('/api/proposals', proposalsRouter)
  app.use('/api/files', filesRouter)
  app.use('/api', workRouter)

  app.use('/api', (req, res) => {
    res.status(404).json({ error: { message: `Unknown endpoint ${req.method} ${req.originalUrl}` } })
  })

  // Static SPA (built client) with history fallback.
  const dist = path.join(ROOT, 'dist')
  if (fs.existsSync(dist)) {
    app.use(
      express.static(dist, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache')
          else if (/\.[0-9a-f]{8,}\.(js|css)$/.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        },
      }),
    )
    app.get(/^\/(?!api\/).*/, (req, res, next) => {
      if (req.method !== 'GET') return next()
      res.sendFile(path.join(dist, 'index.html'))
    })
  } else {
    app.get('/', (req, res) => {
      res
        .status(200)
        .type('html')
        .send(
          '<!doctype html><meta charset="utf-8"><title>BidPilot</title><body style="font-family:system-ui;padding:40px"><h1>BidPilot API is running</h1><p>The client bundle has not been built yet. Run <code>npm run build</code>.</p></body>',
        )
    })
  }

  // Central error handler: never leak stack traces or SQL to clients.
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    const status = err.status || 500
    if (status >= 500) console.error('[bidpilot]', err)
    const body = { error: { message: status >= 500 ? 'Something went wrong on our side. Please try again.' : err.message } }
    if (err.details) body.error.details = err.details
    if (err.code) body.error.code = err.code
    res.status(status).json(body)
  })

  return app
}

export { errors }

if (process.env.NODE_ENV !== 'test' && process.argv[1] && process.argv[1].endsWith('index.js')) {
  const port = Number(process.env.PORT || 3000)
  createApp()
    .then((app) => {
      app.listen(port, '0.0.0.0', () => {
        console.log(`BidPilot listening on 0.0.0.0:${port} (database: ${databaseMode()})`)
      })
    })
    .catch((err) => {
      console.error('Failed to start BidPilot', err)
      process.exit(1)
    })
}
