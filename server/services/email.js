/**
 * Email delivery architecture.
 *
 * BidPilot never pretends an email was sent. When no provider is configured the
 * message is recorded and reported back as `delivered: false` with a reason, so
 * the UI can fall back to in-app notifications and secure links.
 *
 * Supported providers (set in environment):
 *   RESEND_API_KEY            -> Resend HTTP API
 *   SMTP_URL / MAIL_WEBHOOK   -> generic transactional webhook
 */
import { nowIso } from '../lib/util.js'

export function emailStatus() {
  if (process.env.RESEND_API_KEY) {
    return { configured: true, provider: 'resend', from: process.env.MAIL_FROM || 'BidPilot <onboarding@resend.dev>' }
  }
  if (process.env.MAIL_WEBHOOK_URL) {
    return { configured: true, provider: 'webhook', from: process.env.MAIL_FROM || 'no-reply@bidpilot.app' }
  }
  return { configured: false, provider: null, from: null }
}

export async function sendEmail({ to, subject, text, html }) {
  const status = emailStatus()
  if (!status.configured) {
    return { delivered: false, reason: 'email_provider_not_configured', queuedAt: nowIso() }
  }
  try {
    if (status.provider === 'resend') {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from: status.from, to: [to], subject, text, html: html || undefined }),
      })
      if (!res.ok) {
        const body = await res.text().catch(() => '')
        return { delivered: false, reason: `provider_error_${res.status}`, detail: body.slice(0, 300) }
      }
      return { delivered: true, provider: status.provider }
    }
    const res = await fetch(process.env.MAIL_WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.MAIL_WEBHOOK_TOKEN
          ? { Authorization: `Bearer ${process.env.MAIL_WEBHOOK_TOKEN}` }
          : {}),
      },
      body: JSON.stringify({ to, subject, text, html }),
    })
    if (!res.ok) return { delivered: false, reason: `provider_error_${res.status}` }
    return { delivered: true, provider: 'webhook' }
  } catch (err) {
    return { delivered: false, reason: 'provider_unreachable', detail: err.message }
  }
}
