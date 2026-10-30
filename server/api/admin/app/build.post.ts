import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const root = resolve(process.cwd())
  const script = resolve(root, 'deploy/android-release-build.mjs')
  const proc = spawn('node', [script, '--manual'], { cwd: root, stdio: 'inherit' })

  await new Promise<void>((resolve, reject) => {
    proc.once('exit', (code) => {
      if (code === 0) return resolve()
      reject(createError({ statusCode: 500, statusMessage: `Android release build failed with code ${code}.` }))
    })
    proc.once('error', reject)
  })

  return { ok: true }
})
