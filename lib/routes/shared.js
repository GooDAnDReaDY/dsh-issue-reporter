import { noteSuppressed } from '../best-effort.js'
const warnedContexts = new WeakSet()

export function logOptionalFailure(ctx, operation) {
  ctx?.logger?.debug?.('dsh-issue-reporter: ' + operation + ' unavailable; continuing with fallback')
}

function writeJson(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(payload))
}

function warnAuthUnavailable(ctx) {
  if (!ctx || (typeof ctx !== 'object' && typeof ctx !== 'function') || warnedContexts.has(ctx)) return
  warnedContexts.add(ctx)
  ctx.logger?.warn?.('dsh-issue-reporter: DSH connection authorization service is unavailable')
}

export function getConnection(ctx) {
  try {
    if (typeof ctx?.reflect?.get === 'function') {
      const conn = ctx.reflect.get('connection')
      if (conn) return conn
    }
  } catch (err) {
    noteSuppressed('routes/shared.js', err)
  }
  try {
    if (typeof ctx?.get === 'function') {
      const conn = ctx.get('connection')
      if (conn) return conn
    }
  } catch (err) {
    noteSuppressed('routes/shared.js', err)
  }
  try {
    return ctx?.connection ?? Reflect.get(ctx || {}, 'connection')
  } catch (err) {
    noteSuppressed('routes/shared.js', err)
    return undefined
  }
}

function ownerPeer(peer) { return Boolean(peer) && peer.principal?.kind === 'owner' }
function loopbackRemote(req) {
  const remote = req?.socket?.remoteAddress || req?.connection?.remoteAddress || ''
  const address = String(remote).toLowerCase().replace(/^\[|\]$/g, '')
  return address === 'localhost' || address === 'localhost.' || address === '::1' || address.startsWith('127.') || address.startsWith('::ffff:127.')
}

export function authorizeRequest(ctx, req, res, peer = undefined) {
  if (peer !== undefined) {
    if (!ownerPeer(peer) || !loopbackRemote(req)) {
      writeJson(res, 403, { ok: false, error: 'Forbidden' })
      return false
    }
    return true
  }
  let connection
  try {
    connection = getConnection(ctx)
  } catch (err) {
    noteSuppressed('routes/shared.js', err)
    warnAuthUnavailable(ctx)
    writeJson(res, 503, { ok: false, error: 'DSH browser authentication is unavailable' })
    return false
  }

  const hasRejection = Boolean(connection && typeof connection.requestRejection === 'function')
  const hasAdmit = Boolean(connection && typeof connection.admit === 'function')
  if (!connection || (!hasRejection && !hasAdmit)) {
    warnAuthUnavailable(ctx)
    writeJson(res, 503, { ok: false, error: 'DSH browser authentication is unavailable' })
    return false
  }
  let rejection
  try {
    if (hasRejection) rejection = connection.requestRejection(req)
    else {
      const admission = connection.admit(req)
      rejection = admission && typeof admission === 'object' && 'rejection' in admission ? admission.rejection : (admission ? undefined : 401)
    }
  } catch (err) {
    noteSuppressed('routes/shared.js', err)
    warnAuthUnavailable(ctx)
    writeJson(res, 503, { ok: false, error: 'DSH browser authentication is unavailable' })
    return false
  }

  if (rejection !== undefined) {
    const status = rejection === 401 ? 401 : 403
    writeJson(res, status, {
      ok: false,
      error: status === 401 ? 'DSH browser authentication is required' : 'Trusted same-origin request required',
    })
    return false
  }

  return true
}
