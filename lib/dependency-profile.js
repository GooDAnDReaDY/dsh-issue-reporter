import { existsSync, readFileSync, readdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { noteSuppressed } from './best-effort.js'

export function resolveDshProfile() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  const name = process.env.DSH_PROFILE || 'web'
  return { name, dir: process.env.DSH_PROFILE_DIR || path.join(home, 'profiles', name) }
}

function readJson(p) { try { return JSON.parse(readFileSync(p, 'utf8')) } catch (err) { noteSuppressed('dependency-profile.js', err); return null } }
function list(d) { try { return readdirSync(d, { withFileTypes: true }) } catch (err) { noteSuppressed('dependency-profile.js', err); return [] } }

export function collectProfilePackages(profileDir) {
  if (!profileDir) return []
  const seen = new Set()
  const out = []
  const add = (dir) => {
    const pj = path.join(dir, 'package.json')
    if (!existsSync(pj)) return
    const p = readJson(pj)
    if (!p || !p.name) return
    const key = path.resolve(dir)
    if (seen.has(key)) return
    seen.add(key)
    out.push({ name: p.name, version: p.version || '', path: key })
  }
  const scan = (dir) => {
    for (const e of list(dir)) {
      if (e.name.startsWith('.')) continue
      if (e.name.startsWith('@')) { for (const s of list(path.join(dir, e.name))) add(path.join(dir, e.name, s.name)) }
      else add(path.join(dir, e.name))
    }
  }
  const nm = path.join(profileDir, 'node_modules')
  if (!existsSync(nm)) return out
  scan(nm)
  for (const pe of list(path.join(nm, '.pnpm'))) {
    if (pe.isDirectory()) scan(path.join(nm, '.pnpm', pe.name, 'node_modules'))
  }
  return out
}
