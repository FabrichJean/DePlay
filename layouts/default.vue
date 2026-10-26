<script setup lang="ts">
// Sans utilisateur connecté, la page s'affiche sans barre latérale
const { isLoaded, isSignedIn } = useAuth()
const { collapsed } = useSidebar()
const { data: platform } = usePlatform()
</script>

<template>
  <div v-if="!isLoaded" class="boot" aria-hidden="true" />

  <div v-else-if="isSignedIn" class="shell" :class="{ 'is-collapsed': collapsed }">
    <AppSidebar />

    <div class="main">
      <div class="frame">
        <AppTopbar />
        <PlatformNotice />
        <main class="content">
          <AccountSuspended v-if="platform?.suspended" :reason="platform.suspended.reason" />
          <slot v-else />
        </main>
      </div>
    </div>

    <MobileNav />
    <CommandPalette />
    <AnnouncementHost v-if="!platform?.suspended" />
  </div>

  <slot v-else />
</template>

<style scoped>
.boot {
  min-height: 100vh;
}
</style>
