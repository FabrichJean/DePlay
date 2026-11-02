#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { copyFile, mkdir, readFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
const repoRoot = resolve(process.cwd())
const androidRoot = join(repoRoot, 'android')
const releaseDir = join(repoRoot, 'storage/app-releases')
const statusKey = 'androidBuildStatus'
const logPath = '/tmp/deplay-android-build.log'
const cliArgs = new Map()
for (let i = 2; i < process.argv.length; i++) {
  const value = process.argv[i]
  if (value === '--manual') {
    cliArgs.set('manual', true)
    continue
  }
  if ((value === '--version' || value === '--version-name') && i + 1 < process.argv.length) {
    cliArgs.set('versionName', process.argv[++i])
    continue
  }
  if (value.startsWith('--version=')) {
    cliArgs.set('versionName', value.slice('--version='.length))
    continue
  }
  if (value === '--version-code' && i + 1 < process.argv.length) {
    cliArgs.set('versionCode', process.argv[++i])
    continue
  }
}
const sdkCandidates = [
  process.env.ANDROID_HOME,
  process.env.ANDROID_SDK_ROOT,
  process.env.ANDROID_SDK,
  '/opt/android-sdk',
  '/opt/android-sdk-linux',
  '/opt/Android/Sdk',
  '/usr/local/android-sdk',
  '/usr/local/share/android-sdk',
  '/root/Android/Sdk',
  `${process.env.HOME || ''}/Android/Sdk`,
  `${process.env.HOME || ''}/Library/Android/sdk`,
  '/Users/Shared/Android/Sdk',
].filter(Boolean)
const defaultStatus = {
  status: 'idle',
  phase: 'idle',
  progress: 0,
  message: 'No Android release build is running.',
  versionName: '',
  versionCode: 0,
  startedAt: null,
  updatedAt: null,
  releaseId: null,
  sha256: null,
  pid: null,
  logs: [],
}

function readLogs() {
  try {
    const text = readFileSync(logPath, 'utf8')
    return text.split(/\r?\n/).map((line) => line.trimEnd()).filter((line) => line.length > 0).slice(-80)
  } catch {
    return []
  }
}

async function updateStatus(patch = {}) {
  const row = await prisma.platformSetting.findUnique({ where: { key: statusKey } })
  const current = row ? JSON.parse(row.value || '{}') : {}
  const next = {
    ...defaultStatus,
    ...current,
    ...patch,
    logs: patch.logs ?? readLogs(),
    updatedAt: new Date().toISOString(),
  }
  await prisma.platformSetting.upsert({
    where: { key: statusKey },
    create: { key: statusKey, value: JSON.stringify(next), updatedBy: 'system' },
    update: { value: JSON.stringify(next), updatedBy: 'system' },
  })
  return next
}

function resolveAndroidSdk() {
  const seen = new Set()
  for (const candidate of sdkCandidates) {
    if (!candidate || seen.has(candidate)) continue
    seen.add(candidate)
    const markers = ['platform-tools', 'build-tools', 'cmdline-tools', 'platforms']
    if (markers.every((marker) => existsSync(join(candidate, marker)))) {
      return candidate
    }
  }

  const fallback = sdkCandidates.find((candidate) => candidate && existsSync(candidate))
  if (fallback) return fallback

  throw new Error(
    'Android SDK not found. Set ANDROID_HOME/ANDROID_SDK_ROOT or install the SDK under one of: ' +
      sdkCandidates.filter(Boolean).join(', ') +
      '.',
  )
}

function parseVersionInfo(text) {
  // build.gradle : « versionName 'x' » en dur, ou valeur par défaut d'une variable d'environnement (envVersionName ?: 'x')
  const versionName = text.match(/versionName\s+'([^']+)'/)?.[1] ?? text.match(/envVersionName\s*\?:\s*'([^']+)'/)?.[1] ?? '0.0.0'
  const versionCode = Number(text.match(/versionCode\s+(\d+)/)?.[1] ?? text.match(/Integer\.parseInt\(envVersionCode\)\s*:\s*(\d+)/)?.[1] ?? '0')
  return { versionName, versionCode }
}

function resolveVersionOverrides() {
  const versionName = cliArgs.get('versionName') || process.env.DEPLOY_VERSION_NAME || process.env.DEPPLAY_VERSION_NAME || undefined
  const versionCode = cliArgs.get('versionCode') || process.env.DEPLOY_VERSION_CODE || process.env.DEPPLAY_VERSION_CODE || undefined
  return {
    versionName,
    versionCode: versionCode ? Number(versionCode) : undefined,
  }
}

async function findApk() {
  const releaseOutput = join(androidRoot, 'app/build/outputs/apk/release')
  const entries = await readdir(releaseOutput, { withFileTypes: true })
  const apk = entries.find((entry) => entry.isFile() && entry.name.endsWith('.apk'))
  if (!apk) throw new Error(`No APK was produced in ${releaseOutput}.`)
  return join(releaseOutput, apk.name)
}

async function publishRelease(versionName, versionCode, apkPath, source) {
  const bytes = await readFile(apkPath)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const fileName = `deplay-${versionName.replace(/[^A-Za-z0-9._-]/g, '_')}.apk`
  const existing = await prisma.appRelease.findFirst({
    where: { platform: 'android', OR: [{ sha256 }, { versionName }] },
    select: { id: true, versionName: true, sha256: true },
  })

  await mkdir(releaseDir, { recursive: true })
  const storedName = `${randomBytes(16).toString('hex')}.apk`
  const targetPath = join(releaseDir, storedName)
  await copyFile(apkPath, targetPath)

  let release
  if (existing) {
    release = await prisma.appRelease.update({
      where: { id: existing.id },
      data: {
        platform: 'android',
        versionName,
        versionCode,
        file: storedName,
        fileName,
        bytes: bytes.length,
        sha256,
        notes: `Built automatically by the VPS (${source}).`,
        uploadedBy: 'android-builder',
        published: true,
        publishedAt: new Date(),
      },
    })
  } else {
    release = await prisma.appRelease.create({
      data: {
        platform: 'android',
        versionName,
        versionCode,
        file: storedName,
        fileName,
        bytes: bytes.length,
        sha256,
        notes: `Built automatically by the VPS (${source}).`,
        uploadedBy: 'android-builder',
        published: true,
        publishedAt: new Date(),
      },
    })
  }

  await prisma.$transaction([
    prisma.appRelease.updateMany({ where: { platform: 'android', published: true, id: { not: release.id } }, data: { published: false } }),
    prisma.appRelease.update({ where: { id: release.id }, data: { published: true, publishedAt: new Date() } }),
  ])

  return { releaseId: release.id, sha256 }
}

async function run() {
  writeFileSync(logPath, '')

  const sdkDir = resolveAndroidSdk()
  const localPropertiesPath = join(androidRoot, 'local.properties')
  writeFileSync(localPropertiesPath, `sdk.dir=${sdkDir}\n`, 'utf8')

  const buildGradle = await readFile(join(androidRoot, 'app/build.gradle'), 'utf8')
  const baseVersion = parseVersionInfo(buildGradle)
  const overrides = resolveVersionOverrides()
  const versionName = overrides.versionName || baseVersion.versionName
  const versionCode = overrides.versionCode ?? baseVersion.versionCode
  const startedAt = new Date().toISOString()

  const appendLog = (text) => {
    if (!text) return
    appendFileSync(logPath, `${text}\n`)
  }

  await updateStatus({
    status: 'running',
    phase: 'checking',
    progress: 10,
    message: 'Starting the Android release build...',
    versionName,
    versionCode,
    startedAt,
    pid: process.pid,
    logs: [`[${new Date(startedAt).toISOString()}] Starting Android release build for ${versionName} (${versionCode}).`],
  })

  const child = spawn('/bin/bash', ['./gradlew', 'assembleRelease'], {
    cwd: androidRoot,
    env: {
      ...process.env,
      ANDROID_HOME: sdkDir,
      ANDROID_SDK_ROOT: sdkDir,
      ANDROID_SDK: sdkDir,
      DEPLOY_VERSION_NAME: versionName,
      DEPLOY_VERSION_CODE: String(versionCode),
      DEPLAY_VERSION_NAME: versionName,
      DEPLAY_VERSION_CODE: String(versionCode),
      PATH: `${sdkDir}/platform-tools:${sdkDir}/cmdline-tools/latest/bin:${process.env.PATH || ''}`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  let output = ''
  child.stdout.on('data', (chunk) => {
    const text = chunk.toString('utf8')
    output += text
    appendLog(text)
  })

  child.stderr.on('data', (chunk) => {
    const text = chunk.toString('utf8')
    output += text
    appendLog(text)
  })

  const exitCode = await new Promise((resolve) => child.once('exit', resolve))
  if (exitCode !== 0) {
    throw new Error(`Gradle assembly failed with exit code ${exitCode}.\n${output.slice(-2000)}`)
  }

  await updateStatus({
    status: 'running',
    phase: 'publishing',
    progress: 80,
    message: 'Uploading the signed APK to the release store...',
    logs: readLogs(),
  })

  const apkPath = await findApk()
  // Sans android/keystore.properties, Gradle sort « app-release-unsigned.apk » : Android refuse de l'installer. On ne la publie jamais.
  if (/unsigned/i.test(apkPath)) {
    throw new Error('The APK is not signed (no android/keystore.properties on this machine). Build it locally with the signing key and upload it from Administration → Android.')
  }
  const { releaseId, sha256 } = await publishRelease(versionName, versionCode, apkPath, process.argv.includes('--manual') ? 'manual build' : 'automatic deploy')

  appendLog(`Android release ${versionName} ready (${sha256})`)
  await updateStatus({
    status: 'success',
    phase: 'ready',
    progress: 100,
    message: `Android ${versionName} is built and published.`,
    versionName,
    versionCode,
    releaseId,
    sha256,
    pid: null,
    logs: readLogs(),
  })

  console.log(`Android release ${versionName} ready (${sha256})`)
}

try {
  await run()
  await prisma.$disconnect()
  process.exit(0)
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  appendFileSync(logPath, `${message}\n`)
  await updateStatus({
    status: 'failed',
    phase: 'idle',
    progress: 100,
    message: `Android release build failed: ${message}`,
    pid: null,
    logs: readLogs(),
  }).catch(() => {})
  console.error(message)
  await prisma.$disconnect()
  process.exit(1)
}
