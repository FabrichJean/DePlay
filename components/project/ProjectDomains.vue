<script setup lang="ts">
import type { Project } from '~/types/project'

interface Domain {
  id: string
  domain: string
  status: 'pending' | 'issuing' | 'active' | 'error'
  detail: string
  txtName: string
  txtValue: string
  certExpiresAt: string | null
  verifiedAt: string | null
  createdAt: string
}
interface Domains {
  available: boolean
  unavailableReason: string
  serverIps: { v4: string[], v6: string[] }
  cnameTarget: string
  max: number
  domains: Domain[]
}

const props = defineProps<{ project: Project }>()
const base = `/api/projects/${props.project.id}/domains`
const { data, refresh } = await useFetch<Domains>(base, { key: `domains:${props.project.id}` })

const input = ref('')
const busy = ref(false)
const failure = ref('')
const fieldError = ref('')
const copied = ref('')
const toRemove = ref<Domain | null>(null)

// Les domaines en cours de mise en service se rafraîchissent d'eux-mêmes
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => { if (data.value?.domains.some((item) => item.status === 'pending' || item.status === 'issuing')) refresh() }, 8000) })
onBeforeUnmount(() => { if (timer) clearInterval(timer) })

function apiError(error: unknown): string {
  const body = (error as { data?: { statusMessage?: string, data?: { errors?: Record<string, string> } } }).data
  fieldError.value = body?.data?.errors?.domain ?? ''
  return body?.statusMessage || 'Something went wrong. Please try again.'
}

async function add() {
  if (!input.value.trim() || busy.value) return
  busy.value = true
  failure.value = ''
  fieldError.value = ''
  try {
    await $fetch(base, { method: 'POST', body: { domain: input.value } })
    input.value = ''
    await refresh()
  } catch (error) {
    const text = apiError(error)
    if (!fieldError.value) failure.value = text
  } finally {
    busy.value = false
  }
}

async function check(item: Domain) {
  failure.value = ''
  try {
    await $fetch(`${base}/${item.id}/check`, { method: 'POST' })
    await refresh()
  } catch (error) {
    failure.value = apiError(error)
  }
}

async function remove() {
  if (!toRemove.value) return
  busy.value = true
  try {
    await $fetch(`${base}/${toRemove.value.id}`, { method: 'DELETE' })
    toRemove.value = null
    await refresh()
  } catch (error) {
    failure.value = apiError(error)
  } finally {
    busy.value = false
  }
}

async function copy(text: string, key: string) {
  try { await navigator.clipboard.writeText(text) } catch { return }
  copied.value = key
  setTimeout(() => { if (copied.value === key) copied.value = '' }, 1500)
}

const STATUS = {
  pending: { label: 'Waiting for DNS', css: 'warn' },
  issuing: { label: 'Setting up HTTPS', css: 'accent' },
  active: { label: 'Active', css: 'on' },
  error: { label: 'Needs attention', css: 'bad' },
} as const

// Un nom de la forme monsite.com (sans sous-domaine) ne peut pas être un CNAME : on propose l'adresse du serveur
const isApex = (domain: string) => domain.split('.').length === 2
</script>

<template>
  <div class="pp-body">
    <div class="pp-head">
      <div>
        <h3>{{ $t('Custom domains') }}</h3>
        <p class="pp-muted">{{ $t('Serve this project on your own domain, with a free HTTPS certificate that renews by itself. You prove you own the domain with a DNS record.') }}</p>
      </div>
    </div>

    <p v-if="data && !data.available" class="pp-note warn">{{ $t('Custom domains are not enabled on this server yet. The platform owner has to turn them on.') }} {{ data.unavailableReason ? `(${data.unavailableReason})` : '' }}</p>
    <p v-if="failure" class="pp-note bad" role="alert">{{ failure }}</p>

    <form v-if="data?.available && data.domains.length < data.max" class="add" @submit.prevent="add">
      <div class="pp-field grow">
        <label for="domain-input">{{ $t('Domain') }}</label>
        <input id="domain-input" v-model="input" class="pp-input mono" :placeholder="$t('monsite.com')" maxlength="253" autocomplete="off" spellcheck="false">
        <span v-if="fieldError" class="pp-err">{{ fieldError }}</span>
      </div>
      <button type="submit" class="btn btn-primary" :disabled="busy || !input.trim()">{{ $t(busy ? 'Adding…' : 'Add domain') }}</button>
    </form>

    <ul v-if="data?.domains.length" class="list">
      <li v-for="item in data.domains" :key="item.id" class="domain">
        <div class="pp-row top">
          <span class="pp-dot" :class="item.status === 'active' ? 'ok' : item.status === 'error' ? 'bad' : 'warn'" />
          <div class="pp-grow">
            <p class="pp-title"><a v-if="item.status === 'active'" :href="`https://${item.domain}`" target="_blank" rel="noopener" class="name">{{ item.domain }}</a><span v-else>{{ item.domain }}</span></p>
            <p v-if="item.status === 'active' && item.certExpiresAt" class="pp-sub">{{ $t('HTTPS certificate valid until {0}, renewed automatically.', [adminDate(item.certExpiresAt)]) }}</p>
            <p v-else-if="item.detail" class="pp-sub">{{ $t(item.detail) }}</p>
          </div>
          <span class="pp-chip" :class="STATUS[item.status].css">{{ STATUS[item.status].label }}</span>
        </div>

        <div v-if="item.status !== 'active'" class="dns">
          <p class="pp-title small">{{ $t('1. Prove you own it: add this TXT record at your DNS provider') }}</p>
          <div class="rec">
            <span class="k">{{ $t('Type') }}</span><span class="v mono">{{ $t('TXT') }}</span>
            <span class="k">{{ $t('Name') }}</span><span class="v mono">{{ item.txtName }}<button type="button" class="cp" @click="copy(item.txtName, `${item.id}n`)">{{ copied === `${item.id}n` ? 'Copied' : 'Copy' }}</button></span>
            <span class="k">{{ $t('Value') }}</span><span class="v mono">{{ item.txtValue }}<button type="button" class="cp" @click="copy(item.txtValue, `${item.id}v`)">{{ copied === `${item.id}v` ? 'Copied' : 'Copy' }}</button></span>
          </div>
          <p class="pp-title small">{{ $t('2. Point the domain to Deplay') }}</p>
          <div v-if="isApex(item.domain)" class="rec">
            <span class="k">{{ $t('Type') }}</span><span class="v mono">A</span>
            <span class="k">{{ $t('Name') }}</span><span class="v mono">@ ({{ item.domain }})</span>
            <span class="k">{{ $t('Value') }}</span><span class="v mono">{{ data.serverIps.v4.join(', ') || 'the server address' }}</span>
          </div>
          <div v-if="isApex(item.domain) && data.serverIps.v6.length" class="rec">
            <span class="k">{{ $t('Type') }}</span><span class="v mono">{{ $t('AAAA') }}</span>
            <span class="k">{{ $t('Name') }}</span><span class="v mono">@</span>
            <span class="k">{{ $t('Value') }}</span><span class="v mono">{{ data.serverIps.v6.join(', ') }}</span>
          </div>
          <div v-if="!isApex(item.domain)" class="rec">
            <span class="k">{{ $t('Type') }}</span><span class="v mono">{{ $t('CNAME') }}</span>
            <span class="k">{{ $t('Name') }}</span><span class="v mono">{{ item.domain.split('.')[0] }}</span>
            <span class="k">{{ $t('Value') }}</span><span class="v mono">{{ data.cnameTarget }}<button type="button" class="cp" @click="copy(data.cnameTarget, `${item.id}c`)">{{ copied === `${item.id}c` ? 'Copied' : 'Copy' }}</button></span>
          </div>
          <p class="pp-sub">{{ $t('If your DNS provider proxies traffic (for example the orange cloud at Cloudflare), turn the proxy off until the certificate is issued. Changes can take a few minutes to spread; this page updates by itself.') }}</p>
        </div>

        <div class="pp-actions tools">
          <button v-if="item.status !== 'active'" type="button" class="btn btn-small" @click="check(item)">{{ $t(item.status === 'error' ? 'Check again' : 'Check now') }}</button>
          <button type="button" class="btn btn-small btn-danger" @click="toRemove = item">{{ $t('Remove') }}</button>
        </div>
      </li>
    </ul>
    <p v-else-if="data?.available" class="pp-muted">{{ $t('No custom domain yet. You can add up to {0}.', [data.max]) }}</p>

    <ConfirmDialog
      :open="!!toRemove"
      :title="$t('Remove this domain?')"
      :message="toRemove ? `${toRemove.domain} stops serving this project and its certificate is deleted. Your DNS records stay as they are: remove them at your provider if you no longer need them.` : ''"
      confirm-label="Remove"
      danger
      :busy="busy"
      @confirm="remove"
      @cancel="toRemove = null"
    />
  </div>
</template>

<style scoped>
.add {
  display: flex;
  align-items: flex-end;
  gap: 10px;
}

.grow {
  flex: 1;
}

.list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.domain {
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--tint-1);
}

.top {
  padding: 0;
  border-top: 0;
}

.name {
  color: var(--text);
  text-decoration: underline;
  text-decoration-color: var(--border-strong);
  text-underline-offset: 3px;
}

.dns {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 14px;
}

.small {
  font-size: 13px;
  margin-top: 4px;
}

.rec {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr);
  gap: 4px 12px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg);
  font-size: 12.5px;
}

.k {
  color: var(--muted);
}

.v {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
  overflow-wrap: anywhere;
}

.cp {
  padding: 1px 8px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: none;
  color: var(--muted);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}

.cp:hover {
  color: var(--text);
}

.tools {
  margin-top: 12px;
}

@media (max-width: 720px) {
  .add {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
