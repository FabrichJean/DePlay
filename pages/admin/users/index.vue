<script setup lang="ts">
useHead({ title: 'Users · Administration · Deplay' })

const route = useRoute()
const filters = [
  { key: 'all', label: 'All accounts' },
  { key: 'owners', label: 'With projects' },
  { key: 'suspended', label: 'Suspended' },
  { key: 'missing', label: 'Deleted in Clerk' },
]
const filter = ref(typeof route.query.filter === 'string' && filters.some((item) => item.key === route.query.filter) ? String(route.query.filter) : 'all')
const search = ref('')
const q = ref('')
const order = ref('-created_at')
const page = ref(1)

// Recherche : on attend la fin de la frappe avant d'interroger Clerk
let typing: ReturnType<typeof setTimeout> | undefined
watch(search, (value) => {
  if (typing) clearTimeout(typing)
  typing = setTimeout(() => { q.value = value.trim(); page.value = 1 }, 350)
})
watch([filter, order], () => { page.value = 1 })

const { data, pending, error } = await useFetch<any>('/api/admin/users', { query: { q, filter, order, page }, key: 'admin-users', watch: [q, filter, order, page] })

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join('').toUpperCase() || '?'
</script>

<template>
  <div class="adm-page">
    <header class="adm-head">
      <div>
        <h2>Users</h2>
        <p class="adm-sub">Accounts live in Clerk; this page adds what they hold on the platform.</p>
      </div>
    </header>

    <div class="adm-toolbar">
      <input v-model="search" class="adm-input grow" type="search" placeholder="Search by name, e-mail or identifier" aria-label="Search users" :disabled="filter === 'missing'">
      <button v-for="item in filters" :key="item.key" type="button" class="adm-chip" :class="{ 'is-active': filter === item.key }" :aria-pressed="filter === item.key" @click="filter = item.key">{{ item.label }}</button>
      <select v-model="order" class="adm-select" aria-label="Sort" :disabled="filter !== 'all'">
        <option value="-created_at">Newest first</option>
        <option value="+created_at">Oldest first</option>
        <option value="-last_sign_in_at">Last sign-in</option>
        <option value="-last_active_at">Last active</option>
      </select>
    </div>

    <div v-if="error" class="adm-banner danger" role="alert">{{ errorText(error) }}</div>

    <div class="adm-scroll" :aria-busy="pending">
      <table class="adm-table">
        <thead>
          <tr><th>Account</th><th>Status</th><th class="num">Projects</th><th class="num">Storage</th><th class="num">Tokens</th><th>Last sign-in</th><th>Created</th></tr>
        </thead>
        <tbody>
          <tr v-for="item in data?.items ?? []" :key="item.id">
            <td>
              <NuxtLink :to="`/admin/users/${item.id}`" class="adm-link who">
                <span class="avatar">
                  <img v-if="item.user?.imageUrl" :src="item.user.imageUrl" alt="" width="28" height="28" referrerpolicy="no-referrer">
                  <template v-else>{{ initials(item.user?.name ?? '?') }}</template>
                </span>
                <span class="adm-cell">
                  <span class="main">{{ item.user?.name ?? 'Unknown account' }}</span>
                  <span class="meta">{{ item.user?.email || item.id }}</span>
                </span>
              </NuxtLink>
            </td>
            <td>
              <span class="adm-actions" style="gap: 4px">
                <AdminPill v-if="item.suspended" tone="danger" label="Suspended" />
                <AdminPill v-if="item.user?.banned" tone="danger" label="Banned" />
                <AdminPill v-if="item.user?.locked" tone="warn" label="Locked" />
                <AdminPill v-if="!item.user" tone="warn" label="Not in Clerk" />
                <AdminPill v-if="item.admin" tone="info" label="Admin" />
                <AdminPill v-if="item.restricted" tone="warn" label="Restricted" />
                <AdminPill v-if="item.customLimits" tone="muted" label="Custom limits" />
                <AdminPill v-if="item.user && !item.suspended && !item.user.banned && !item.user.locked && !item.admin && !item.restricted" tone="ok" label="Active" />
              </span>
            </td>
            <td class="num">{{ item.projects }}</td>
            <td class="num">{{ adminBytes(item.storageBytes) }}</td>
            <td class="num">{{ item.tokens }}</td>
            <td class="nowrap">{{ adminAgo(item.user?.lastSignInAt) }}</td>
            <td class="nowrap">{{ item.user ? adminDate(item.user.createdAt) : '—' }}</td>
          </tr>
          <tr v-if="data && !data.items.length"><td colspan="7" class="adm-empty">No account matches.</td></tr>
        </tbody>
      </table>
    </div>

    <AdminPager v-if="data" v-model:page="page" :page-size="data.pageSize" :total="data.total" />
  </div>
</template>

<style scoped>
.who {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.avatar {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border-radius: 50%;
  overflow: hidden;
  background: #17171c;
  border: 1px solid var(--border-strong);
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
}

.avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
