<script setup lang="ts">
// Les journaux : actions d'administration (chaînées par empreinte), activité des utilisateurs et connexions des comptes
const route = useRoute()
</script>

<template>
  <nav class="seg" aria-label="Audit views">
    <NuxtLink to="/admin/audit" :class="{ on: route.path === '/admin/audit' }">Administration actions</NuxtLink>
    <NuxtLink to="/admin/activity" :class="{ on: route.path === '/admin/activity' }">User activity</NuxtLink>
    <NuxtLink to="/admin/sessions" :class="{ on: route.path === '/admin/sessions' }">Sign-ins and sessions</NuxtLink>
  </nav>
</template>

<style scoped>
.seg { display: inline-flex; align-self: flex-start; padding: 3px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg); }
.seg a { padding: 6px 12px; border-radius: 4px; color: var(--muted); font-size: 12.5px; font-weight: 500; }
.seg a:hover { color: var(--text); }
.seg a.on { background: var(--card-hover); color: var(--text); box-shadow: inset 0 0 0 1px var(--border-strong); }
</style>
