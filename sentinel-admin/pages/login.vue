<script setup lang="ts">
const name = ref('')
const password = ref('')
const busy = ref(false)
const error = ref('')

async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await $fetch('/api/login', { method: 'POST', body: { name: name.value, password: password.value } })
    await navigateTo('/')
  } catch (err: any) {
    error.value = err?.data?.statusMessage || err?.statusMessage || 'Could not sign in.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;">
    <form class="card" style="width:340px;display:flex;flex-direction:column;gap:12px;" @submit.prevent="submit">
      <div class="brand" style="justify-content:center;"><span class="dot" /> Sentinel</div>
      <p class="sub" style="text-align:center;">Server security monitoring, separate from Deplay.</p>
      <div v-if="error" class="banner danger">{{ error }}</div>
      <label style="font-size:12.5px;color:var(--muted);">Your name (for the audit log)
        <input v-model="name" class="input" style="width:100%;margin-top:4px;" maxlength="60" placeholder="optional">
      </label>
      <label style="font-size:12.5px;color:var(--muted);">Password
        <input v-model="password" type="password" class="input" style="width:100%;margin-top:4px;" required autofocus>
      </label>
      <button type="submit" class="btn primary" :disabled="busy" style="justify-content:center;">{{ busy ? 'Signing in…' : 'Sign in' }}</button>
    </form>
  </div>
</template>
