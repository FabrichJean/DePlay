<script setup lang="ts">
interface Prefs {
  emailAvailable: boolean
  accountEmail: string | null
  emailEnabled: boolean
  emailTo: string
  webhookEnabled: boolean
  webhookSet: boolean
  webhookHost: string
  events: string[]
  catalog: { key: string, label: string, hint: string, default: boolean }[]
}
interface Recent { id: string, kind: string, level: string, title: string, status: 'pending' | 'sent' | 'failed', createdAt: string, channels: { name: string, ok: boolean }[] }

const { data, refresh } = await useFetch<Prefs>('/api/notifications/prefs', { key: 'notification-prefs' })
const { data: recent, refresh: refreshRecent } = await useFetch<{ notifications: Recent[] }>('/api/notifications/recent', { key: 'notification-recent' })

const failure = ref('')
const saved = ref('')
const busy = ref('')
const webhookInput = ref('')
const webhookError = ref('')
const tested = ref<Record<string, string>>({})

function message(error: unknown): string {
  return (error as { data?: { statusMessage?: string } }).data?.statusMessage || 'Something went wrong. Please try again.'
}

async function save(body: Record<string, unknown>, label: string) {
  busy.value = label
  failure.value = ''
  webhookError.value = ''
  try {
    await $fetch('/api/notifications/prefs', { method: 'PUT', body })
    await refresh()
    saved.value = label
    setTimeout(() => { if (saved.value === label) saved.value = '' }, 1800)
  } catch (error) {
    const text = message(error)
    if ('webhookUrl' in body && body.webhookUrl) webhookError.value = text
    else failure.value = text
  } finally {
    busy.value = ''
  }
}

const toggleEvent = (key: string) => {
  const current = new Set(data.value?.events ?? [])
  if (current.has(key)) current.delete(key)
  else current.add(key)
  return save({ events: [...current] }, 'events')
}

async function saveWebhook() {
  const url = webhookInput.value.trim()
  if (!url) return
  await save({ webhookUrl: url, webhookEnabled: true }, 'webhook')
  if (!webhookError.value) webhookInput.value = ''
}

async function test(channel: 'email' | 'webhook') {
  busy.value = `test-${channel}`
  tested.value = { ...tested.value, [channel]: '' }
  try {
    await $fetch('/api/notifications/test', { method: 'POST', body: { channel } })
    tested.value = { ...tested.value, [channel]: 'ok' }
    await refreshRecent()
  } catch (error) {
    tested.value = { ...tested.value, [channel]: message(error) }
  } finally {
    busy.value = ''
  }
}
</script>

<template>
  <div class="body">
    <p v-if="failure" class="pp-note bad" role="alert">{{ failure }}</p>

    <section class="panel">
      <div class="panel-head">
        <div>
          <h3>{{ $t('E-mail') }}</h3>
          <p class="pp-muted">{{ $t('Sent to the primary address of your account') }}{{ data?.accountEmail ? ': ' : '.' }}<strong v-if="data?.accountEmail">{{ data.accountEmail }}</strong></p>
        </div>
        <button
          type="button"
          class="pp-switch"
          role="switch"
          :aria-checked="data?.emailEnabled ?? false"
          :aria-label="$t('E-mail notifications')"
          :disabled="!data?.emailAvailable || busy === 'email'"
          @click="save({ emailEnabled: !data?.emailEnabled }, 'email')"
        />
      </div>
      <p v-if="data && !data.emailAvailable" class="pp-note warn">{{ $t('E-mail delivery is not set up on this server yet. The platform owner has to configure an SMTP server. You can use a webhook in the meantime.') }}</p>
      <div v-else class="pp-actions">
        <button type="button" class="btn btn-small" :disabled="busy === 'test-email' || !data?.emailEnabled" @click="test('email')">{{ $t(busy === 'test-email' ? 'Sending…' : 'Send a test') }}</button>
        <span v-if="tested.email === 'ok'" class="pp-chip on">{{ $t('Sent: check your inbox') }}</span>
        <span v-else-if="tested.email" class="pp-err">{{ tested.email }}</span>
        <span v-if="saved === 'email'" class="pp-chip on">{{ $t('Saved') }}</span>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div>
          <h3>{{ $t('Webhook') }}</h3>
          <p class="pp-muted">{{ $t('Slack, Discord or any service that accepts a JSON POST. Create an incoming webhook there and paste its address (https only).') }}</p>
        </div>
        <button
          type="button"
          class="pp-switch"
          role="switch"
          :aria-checked="data?.webhookEnabled ?? false"
          :aria-label="$t('Webhook notifications')"
          :disabled="!data?.webhookSet || busy === 'webhook'"
          @click="save({ webhookEnabled: !data?.webhookEnabled }, 'webhook')"
        />
      </div>
      <p v-if="data?.webhookSet" class="pp-sub">{{ $t('Saved:') }} <span class="mono">{{ $t('https://{0}/…', [data.webhookHost]) }}</span> {{ $t('(the full address stays hidden)') }}</p>
      <form class="hook" @submit.prevent="saveWebhook">
        <input v-model="webhookInput" class="pp-input mono" type="url" maxlength="500" :placeholder="data?.webhookSet ? 'Paste a new address to replace it' : 'https://hooks.slack.com/services/…'" :aria-label="$t('Webhook address')">
        <button type="submit" class="btn btn-small" :disabled="!webhookInput.trim() || busy === 'webhook'">{{ $t(busy === 'webhook' ? 'Checking…' : data?.webhookSet ? 'Replace' : 'Save') }}</button>
        <button v-if="data?.webhookSet" type="button" class="btn btn-small" :disabled="busy === 'test-webhook' || !data?.webhookEnabled" @click="test('webhook')">{{ $t(busy === 'test-webhook' ? 'Sending…' : 'Send a test') }}</button>
        <button v-if="data?.webhookSet" type="button" class="btn btn-small btn-danger" @click="save({ webhookUrl: '' }, 'webhook')">{{ $t('Remove') }}</button>
      </form>
      <p v-if="webhookError" class="pp-err">{{ webhookError }}</p>
      <div class="pp-actions">
        <span v-if="tested.webhook === 'ok'" class="pp-chip on">{{ $t('Delivered') }}</span>
        <span v-else-if="tested.webhook" class="pp-err">{{ tested.webhook }}</span>
        <span v-if="saved === 'webhook'" class="pp-chip on">{{ $t('Saved') }}</span>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h3>{{ $t('What to be told about') }}</h3>
        <span v-if="saved === 'events'" class="pp-chip on">{{ $t('Saved') }}</span>
      </div>
      <ul class="pp-list">
        <li v-for="item in data?.catalog ?? []" :key="item.key" class="pp-row">
          <div class="pp-grow">
            <p class="pp-title">{{ $t(item.label) }}</p>
            <p class="pp-sub">{{ $t(item.hint) }}</p>
          </div>
          <button type="button" class="pp-switch" role="switch" :aria-checked="data?.events.includes(item.key) ?? false" :aria-label="item.label" :disabled="busy === 'events'" @click="toggleEvent(item.key)" />
        </li>
      </ul>
    </section>

    <section v-if="recent?.notifications.length" class="panel">
      <h3>{{ $t('Recent notifications') }}</h3>
      <ul class="pp-list">
        <li v-for="item in recent.notifications" :key="item.id" class="pp-row">
          <span class="pp-dot" :class="item.status === 'sent' ? 'ok' : item.status === 'failed' ? 'bad' : 'run'" :title="item.status" />
          <div class="pp-grow">
            <p class="pp-title">{{ $t(item.title) }}</p>
            <p class="pp-sub">{{ adminAgo(item.createdAt) }} · {{ item.status === 'pending' ? 'sending…' : item.channels.length ? item.channels.map((channel) => `${channel.name} ${channel.ok ? 'sent' : 'failed'}`).join(', ') : item.status }}</p>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px 22px;
  background: linear-gradient(180deg, var(--card-top) 0%, var(--card) 100%);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: inset 0 1px 0 var(--tint-1);
}

.panel h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.hook {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.hook .pp-input {
  flex: 1 1 260px;
}
</style>
