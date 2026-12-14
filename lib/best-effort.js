export function noteSuppressed(label, err) {
  if (typeof console === 'undefined' || typeof console.debug !== 'function') return
  console.debug(`[dsh-issue-reporter] suppressed (${label}):`, err?.message || err)
}
