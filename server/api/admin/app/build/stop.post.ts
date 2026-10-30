import { spawnSync } from 'node:child_process'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)

  const status = await getSetting<AndroidBuildStatus>('androidBuildStatus', DEFAULT_ANDROID_BUILD_STATUS)
  if (status.status !== 'running' || !status.pid) {
    return { ok: false, stopped: false, message: 'No Android build is currently running.' }
  }

  const pid = status.pid
  const script = `
    set +e
    for child in $(ps -o pid= --ppid ${pid} 2>/dev/null); do
      kill -TERM "$child" 2>/dev/null || true
    done
    kill -TERM ${pid} 2>/dev/null || true
    sleep 2
    for child in $(ps -o pid= --ppid ${pid} 2>/dev/null); do
      kill -KILL "$child" 2>/dev/null || true
    done
    kill -KILL ${pid} 2>/dev/null || true
  `

  spawnSync('bash', ['-lc', script], { stdio: 'ignore' })

  const nextLogs = [...(status.logs ?? []), `[${new Date().toISOString()}] Android build stopped by administrator.`].slice(-80)
  await setSetting('androidBuildStatus', {
    ...status,
    status: 'failed',
    phase: 'idle',
    progress: 100,
    message: 'Android build was stopped by an administrator.',
    updatedAt: new Date().toISOString(),
    pid: null,
    logs: nextLogs,
  }, 'admin')

  return { ok: true, stopped: true }
})
