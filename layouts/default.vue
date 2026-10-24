<script setup lang="ts">
// Sans utilisateur connecté, la page s'affiche sans barre latérale
const { isLoaded, isSignedIn } = useAuth()
const { collapsed } = useSidebar()
</script>

<template>
  <div v-if="!isLoaded" class="boot" aria-hidden="true" />

  <div v-else-if="isSignedIn" class="shell" :class="{ 'is-collapsed': collapsed }">
    <AppSidebar />

    <div class="main">
      <div class="frame">
        <AppTopbar />
        <main class="content">
          <slot />
        </main>
      </div>
    </div>

    <CommandPalette />
  </div>

  <slot v-else />
</template>

<style scoped>
.boot {
  min-height: 100vh;
}
</style>
