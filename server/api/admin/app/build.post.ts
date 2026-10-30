import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const root = resolve(process.cwd())
  const script = resolve(root, 'deploy/android-release-build.mjs')
  const proc = spawn('node', [script, '--manual'], {
    cwd: root,
    detached: true,
    stdio: 'ignore',
  })
  proc.unref()

  return { ok: true, pid: proc.pid }
})
