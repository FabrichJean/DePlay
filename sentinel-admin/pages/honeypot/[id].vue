<script setup lang="ts">
const route = useRoute()
const { data, refresh } = await useFetch<any>(`/api/honeypot/sessions/${route.params.id}`, { key: `honeypot-${route.params.id}` })
useHead({ title: () => `${data.value?.ip ?? 'Session'} · Honeypot · Sentinel` })

let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => { timer = setInterval(() => { if (!document.hidden && data.value?.status === 'active') refresh() }, 5_000) })
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <div v-if="data">
    <p><NuxtLink to="/honeypot" class="adm-link">← All sessions</NuxtLink></p>
    <header style="margin-bottom:16px;">
      <h2 class="mono">{{ data.ip }}</h2>
      <p class="sub">{{ data.clientBanner || 'Unknown client' }} · started {{ fmtDate(data.startedAt) }}<template v-if="data.endedAt"> · ended {{ fmtDate(data.endedAt) }}</template> · <Pill :tone="data.status === 'active' ? 'warn' : 'muted'" :label="data.status === 'active' ? 'Still connected' : 'Ended'" /></p>
    </header>

    <section class="card" style="margin-bottom:16px;">
      <h3>Credentials tried</h3>
      <p v-if="!data.passwords.length" class="muted-text">None (disconnected before a password was sent).</p>
      <ol v-else style="margin:0;padding-left:18px;">
        <li v-for="(p, i) in data.passwords" :key="i" class="mono">{{ data.user || 'root' }} / {{ p }}<template v-if="i === data.passwords.length - 1 && data.authTries >= 2"> (accepted — the first try always fails on purpose, to look real)</template></li>
      </ol>
    </section>

    <section class="card">
      <h3>Transcript ({{ data.commands.length }} command{{ data.commands.length === 1 ? '' : 's' }})</h3>
      <p v-if="!data.commands.length" class="muted-text">Nothing typed before disconnecting.</p>
      <div v-else style="background:#05070b;border:1px solid var(--border);border-radius:8px;padding:14px;font-family:var(--font-mono);font-size:12.5px;line-height:1.7;overflow-x:auto;">
        <div>root@vps:~# <span class="muted-text">(connected)</span></div>
        <template v-for="c in data.commands" :key="c.index">
          <div style="color:#7af0c3;">root@vps:~# {{ c.command }}</div>
          <div style="color:var(--muted);white-space:pre-wrap;">{{ c.response }}</div>
        </template>
      </div>
    </section>
  </div>
</template>
