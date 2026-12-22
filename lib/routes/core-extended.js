// lib/routes/core-extended.js
// Extended diagnostic routes split out of core.js (#149).

export function registerCoreExtendedRoutes(ctx, deps) {
  const { authorizeRequest, writeJson, readJson, redactText, rejectWrongMethod, services } = deps

  function isAllowedMethod(req, res, allowed) {
    const method = String(req?.method || 'GET').toUpperCase()
    if (allowed.includes(method)) return true
    res.writeHead(405, { Allow: allowed.join(', '), 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ error: 'Method Not Allowed', allowed }))
    return false
  }
ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-issue-reporter/pulse/status',
    handler: async (req, res, peer) => {
      if (rejectWrongMethod(req, res, 'GET')) return
      if (!authorizeRequest(ctx, req, res, peer)) return
      try {
        const tracker = services.statusPulseTracker
        const tracked = tracker ? tracker.listTrackedTickets() : []
        const alerts = tracker ? tracker.getAlerts() : []
        writeJson(res, 200, { ok: true, tracked, alerts })
      } catch (error) {
        writeJson(res, 500, { ok: false, error: error?.message || 'Failed to get status pulse' })
      }
    },
  }), 'dsh-issue-reporter: status pulse status')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-issue-reporter/pulse/track',
    handler: async (req, res, peer) => {
      if (rejectWrongMethod(req, res, 'POST')) return
      if (!authorizeRequest(ctx, req, res, peer)) return
      try {
        const body = await readJson(req)
        const tracker = services.statusPulseTracker
        const entry = tracker ? tracker.trackTicket(body) : null
        writeJson(res, 200, { ok: Boolean(entry), entry })
      } catch (error) {
        writeJson(res, 500, { ok: false, error: error?.message || 'Failed to track ticket' })
      }
    },
  }), 'dsh-issue-reporter: status pulse track')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-issue-reporter/pulse/check',
    handler: async (req, res, peer) => {
      if (rejectWrongMethod(req, res, 'GET')) return
      if (!authorizeRequest(ctx, req, res, peer)) return
      try {
        const tracker = services.statusPulseTracker
        const alerts = tracker ? await tracker.pollAll() : []
        writeJson(res, 200, { ok: true, alerts })
      } catch (error) {
        writeJson(res, 500, { ok: false, error: error?.message || 'Failed to poll pulse tickets' })
      }
    },
  }), 'dsh-issue-reporter: status pulse check')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-issue-reporter/fix-update/check',
    handler: async (req, res, peer) => {
      if (rejectWrongMethod(req, res, 'POST')) return
      if (!authorizeRequest(ctx, req, res, peer)) return
      try {
        const body = await readJson(req)
        const check = typeof services.detectFixAvailable === 'function'
          ? services.detectFixAvailable(body)
          : { fixAvailable: false }
        const markdown = typeof services.formatFixNotificationMarkdown === 'function'
          ? services.formatFixNotificationMarkdown({ ...body, ...check })
          : ''
        writeJson(res, 200, { ok: true, check, markdown })
      } catch (error) {
        writeJson(res, 500, { ok: false, error: error?.message || 'Failed to check fix availability' })
      }
    },
  }), 'dsh-issue-reporter: fix update check')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-issue-reporter/webhooks/dispatch',
    handler: async (req, res, peer) => {
      if (rejectWrongMethod(req, res, 'POST')) return
      if (!authorizeRequest(ctx, req, res, peer)) return
      try {
        const body = await readJson(req)
        const result = typeof services.dispatchWebhook === 'function'
          ? await services.dispatchWebhook({ ...body, redactFn: services.redactText })
          : { ok: false, error: 'dispatchWebhook not available' }
        writeJson(res, result.ok ? 200 : 400, result)
      } catch (error) {
        writeJson(res, 500, { ok: false, error: error?.message || 'Failed to dispatch webhook' })
      }
    },
  }), 'dsh-issue-reporter: webhook dispatch')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-issue-reporter/projects/placement',
    handler: async (req, res, peer) => {
      if (rejectWrongMethod(req, res, 'POST')) return
      if (!authorizeRequest(ctx, req, res, peer)) return
      try {
        const body = await readJson(req)
        const placement = typeof services.resolveProjectPlacement === 'function'
          ? services.resolveProjectPlacement(body)
          : { attached: false }
        const markdown = typeof services.formatBoardPlacementMarkdown === 'function'
          ? services.formatBoardPlacementMarkdown(placement)
          : ''
        writeJson(res, 200, { ok: true, placement, markdown })
      } catch (error) {
        writeJson(res, 500, { ok: false, error: error?.message || 'Failed to resolve project placement' })
      }
    },
  }), 'dsh-issue-reporter: project placement')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-issue-reporter/health/watchdog',
    handler: async (req, res, peer) => {
      if (!isAllowedMethod(req, res, ['GET', 'POST'])) return
      if (!authorizeRequest(ctx, req, res, peer)) return
      try {
        if (req.method === 'POST') {
          const body = await readJson(req)
          const health = typeof services.aggregatePluginHealth === 'function'
            ? services.aggregatePluginHealth(body.pluginName, body.incidents)
            : { status: 'healthy', score: 100 }
          const markdown = typeof services.formatPluginHealthMarkdown === 'function'
            ? services.formatPluginHealthMarkdown(health)
            : ''
          writeJson(res, 200, { ok: true, health, markdown })
          return
        }
        const registry = services.pluginHealthRegistry
        const reports = registry ? registry.getAllHealthReports() : []
        writeJson(res, 200, { ok: true, reports })
      } catch (error) {
        writeJson(res, 500, { ok: false, error: error?.message || 'Failed to inspect plugin health' })
      }
    },
  }), 'dsh-issue-reporter: health watchdog')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-issue-reporter/subagent/investigate',
    handler: async (req, res, peer) => {
      if (rejectWrongMethod(req, res, 'POST')) return
      if (!authorizeRequest(ctx, req, res, peer)) return
      try {
        const body = await readJson(req)
        const task = typeof services.buildSubagentInvestigationTask === 'function'
          ? services.buildSubagentInvestigationTask(body)
          : { taskId: 'task-unknown', prompt: '' }
        writeJson(res, 200, { ok: true, task })
      } catch (error) {
        writeJson(res, 500, { ok: false, error: error?.message || 'Failed to build subagent task' })
      }
    },
  }), 'dsh-issue-reporter: subagent investigate')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/dsh-issue-reporter/karma/alerts',
    handler: async (req, res, peer) => {
      if (!isAllowedMethod(req, res, ['GET', 'POST'])) return
      if (!authorizeRequest(ctx, req, res, peer)) return
      try {
        const body = req.method === 'POST' ? await readJson(req) : {}
        let snippet = body.changelogSnippet
        if (!snippet && body.changelogText && typeof services.extractChangelogFixEntry === 'function') {
          snippet = services.extractChangelogFixEntry({
            changelogText: body.changelogText,
            ticketNumber: body.ticketNumber,
            targetVersion: body.targetVersion,
          })
        }
        const celebration = typeof services.buildKarmaCelebrationPayload === 'function'
          ? services.buildKarmaCelebrationPayload({ ...body, changelogSnippet: snippet })
          : { type: 'karma_celebration' }
        const markdown = typeof services.formatKarmaCelebrationMarkdown === 'function'
          ? services.formatKarmaCelebrationMarkdown(celebration)
          : ''
        writeJson(res, 200, { ok: true, celebration, markdown })
      } catch (error) {
        writeJson(res, 500, { ok: false, error: error?.message || 'Failed to process karma alerts' })
      }
    },
  }), 'dsh-issue-reporter: karma alerts')
}
