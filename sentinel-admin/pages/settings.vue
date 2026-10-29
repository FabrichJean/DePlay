<script setup lang="ts">
useHead({ title: 'Settings · Sentinel' })
const { data, refresh } = await useFetch<any>('/api/ignore-rules', { key: 'ignore-rules' })
const { run, busy, error } = useAction()
const kind = ref('')
const subject = ref('')

async function add() {
  if (!kind.value.trim()) return
  if (await run('/api/ignore-rules', { method: 'POST', body: { kind: kind.value.trim(), subject: subject.value.trim() } })) {
    kind.value = ''
    subject.value = ''
    await refresh()
  }
}
async function remove(id: string) {
  if (await run(`/api/ignore-rules/${id}`, { method: 'DELETE' })) await refresh()
}
</script>

<template>
  <div>
    <header style="margin-bottom:16px;">
      <h2>Settings</h2>
      <p class="sub">Detection kinds that are expected and should never alert again, for a given subject or for everyone.</p>
    </header>

    <section class="card" style="margin-bottom:16px;">
      <h3>Add a rule</h3>
      <div v-if="error" class="banner danger">{{ error }}</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;">
        <label style="font-size:12px;color:var(--muted);">Kind<br><input v-model="kind" class="input" placeholder="e.g. web.probe" maxlength="60"></label>
        <label style="font-size:12px;color:var(--muted);">Subject (optional: blank = everyone)<br><input v-model="subject" class="input" placeholder="e.g. 1.2.3.4" maxlength="200"></label>
        <button type="button" class="btn primary" :disabled="busy || !kind.trim()" @click="add">Add rule</button>
      </div>
    </section>

    <section class="card">
      <h3>Active rules</h3>
      <table class="table">
        <thead><tr><th>Kind</th><th>Subject</th><th>Added by</th><th>When</th><th /></tr></thead>
        <tbody>
          <tr v-for="rule in data?.items ?? []" :key="rule.id">
            <td class="mono">{{ rule.kind }}</td>
            <td class="mono">{{ rule.subject || 'any' }}</td>
            <td>{{ rule.createdBy }}</td>
            <td>{{ fmtDate(rule.createdAt) }}</td>
            <td><button type="button" class="btn" :disabled="busy" @click="remove(rule.id)">Remove</button></td>
          </tr>
          <tr v-if="!data?.items?.length"><td colspan="5" class="muted-text">No ignore rule.</td></tr>
        </tbody>
      </table>
    </section>
  </div>
</template>
