<script setup lang="ts">
defineProps<{ reason: string }>()
const clerk = useClerk()
async function signOut() {
  await clerk.value?.signOut({ redirectUrl: '/sign-in' })
}
</script>

<template>
  <section class="suspended card" role="alert">
    <AppIcon name="lock" :size="22" />
    <h1>{{ $t('This account is suspended') }}</h1>
    <p v-if="reason" class="reason">{{ reason }}</p>
    <p class="muted">{{ $t('Your projects are offline and the API is closed for this account. Contact the platform administrator if you think this is a mistake.') }}</p>
    <button type="button" class="btn" @click="signOut">{{ $t('Sign out') }}</button>
  </section>
</template>

<style scoped>
.suspended {
  max-width: 520px;
  margin: 60px auto 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  color: var(--danger);
}

h1 {
  font-size: 22px;
  color: var(--text);
}

.reason {
  padding: 10px 12px;
  border: 1px solid rgba(248, 113, 113, 0.3);
  border-radius: var(--radius-sm);
  background: rgba(248, 113, 113, 0.07);
  color: var(--text);
}

.muted {
  color: var(--muted);
}
</style>
