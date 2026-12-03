<script setup lang="ts">
// Page de connexion / d'inscription : panneau de marque à gauche, composant Clerk à droite
defineProps<{ mode: 'sign-in' | 'sign-up' }>()

const { homeUrl: siteUrl, siteDomain, landingHost } = usePlatformUrls()

const { resolved } = usePrefs()

// Habillage du composant Clerk, aligné sur la console (filets fins, accent bleu), clair ou sombre
const appearance = computed(() => {
  const light = resolved.value === 'light'
  const card = light ? '#ffffff' : '#0b0b0d'
  const text = light ? '#17171a' : '#f2f2f2'
  const line = light ? '#cfcfd6' : '#2a2a30'
  return {
    variables: {
      colorPrimary: light ? '#2563eb' : '#3b82f6',
      colorBackground: card,
      colorText: text,
      colorTextSecondary: light ? '#5f5f69' : '#8b8b93',
      colorInputBackground: light ? '#f4f4f6' : '#050506',
      colorInputText: text,
      colorNeutral: text,
      borderRadius: '0.5rem',
      fontFamily: 'Inter, system-ui, sans-serif',
    },
    elements: {
      rootBox: { width: '100%' },
      cardBox: { width: '100%', boxShadow: 'none', border: `1px solid ${light ? '#e3e3e8' : '#1b1b1f'}`, borderRadius: '14px', background: card },
      card: { boxShadow: 'none', background: 'transparent' },
      footer: { background: 'transparent' },
      formButtonPrimary: { background: 'linear-gradient(180deg,#4b8ff8,#3b82f6)', boxShadow: '0 8px 20px -10px rgba(59,130,246,.8)', textTransform: 'none', fontWeight: 600 },
      socialButtonsBlockButton: { border: `1px solid ${line}`, background: 'transparent' },
      formFieldInput: { border: `1px solid ${line}` },
      headerTitle: { letterSpacing: '-0.02em' },
    },
  }
})
</script>

<template>
  <div class="auth">
    <aside class="brand">
      <NuxtLink :to="siteUrl" external class="brand-top">
        <svg width="26" height="26" viewBox="12 26 103 108" fill="none" aria-hidden="true"><defs><linearGradient id="dpl-auth" x1="20" y1="20" x2="115" y2="135" gradientUnits="userSpaceOnUse"><stop stop-color="#3B82F6"/><stop offset="1" stop-color="#06B6D4"/></linearGradient></defs><path d="M28 35C24.7 33.1 20.5 35.5 20.5 39.3V61.1C20.5 63.5 21.8 65.7 23.9 66.9L67.4 92.1C70.7 94 74.8 91.6 74.8 87.8V66C74.8 63.6 73.6 61.4 71.5 60.2L28 35Z" fill="url(#dpl-auth)"/><path d="M28 125C24.7 126.9 20.5 124.5 20.5 120.7V98.9C20.5 96.5 21.8 94.3 23.9 93.1L67.4 67.9C70.7 66 74.8 68.4 74.8 72.2V94C74.8 96.4 73.6 98.6 71.5 99.8L28 125Z" fill="url(#dpl-auth)" opacity="0.92"/><path d="M67.4 92.1L103.2 71.4C106.5 69.5 106.5 64.7 103.2 62.8L67.4 42.1C64.1 40.2 60 42.6 60 46.4V87.8C60 91.6 64.1 94 67.4 92.1Z" fill="url(#dpl-auth)"/></svg>
        {{ $t('Deplay') }}
      </NuxtLink>

      <div class="pitch">
        <h1>{{ $t('Ship your') }} <span>{{ $t('sites') }}</span> {{ $t('and') }} <span>{{ $t('APIs') }}</span> {{ $t('without DevOps.') }}</h1>
        <p>{{ $t('Import a repository or a folder, watch it build, get a public address.') }}</p>

        <div class="term" aria-hidden="true">
          <div class="term-bar"><i /><i /><i /><span>{{ $t('example') }}</span></div>
          <div class="term-body">
            <div><b>$</b> {{ $t('npx deplay-cli deploy') }}</div>
            <div class="mut">{{ $t('› Packing 12 files') }}</div>
            <div class="mut">{{ $t('› Following the build…') }}</div>
            <div class="ok">{{ $t('✔ Live at {0}', [`https://my-site.${siteDomain}`]) }}</div>
          </div>
        </div>

        <ul class="facts">
          <li>{{ $t('Sign in with GitHub, your repositories appear') }}</li>
          <li>{{ $t('Every build runs in an isolated container') }}</li>
          <li>{{ $t('700 MB of storage per account · no credit card') }}</li>
        </ul>
      </div>

      <NuxtLink :to="siteUrl" external class="back">{{ landingHost ? `← ${landingHost}` : $t('← Home') }}</NuxtLink>
    </aside>

    <main class="panel">
      <div class="auth-prefs"><PrefsSwitch /></div>
      <div class="clerk">
        <SignIn v-if="mode === 'sign-in'" :appearance="appearance" />
        <SignUp v-else :appearance="appearance" />
        <p class="agree">
          {{ $t('By continuing, you accept the') }}
          <NuxtLink :to="`${siteUrl}/terms`" external>{{ $t('Terms') }}</NuxtLink>{{ $t(', the') }} <NuxtLink :to="`${siteUrl}/privacy`" external>{{ $t('Privacy Policy') }}</NuxtLink>
          {{ $t('and the') }} <NuxtLink :to="`${siteUrl}/acceptable-use`" external>{{ $t('Acceptable Use Policy') }}</NuxtLink>.
        </p>
      </div>
    </main>
  </div>
</template>

<style scoped>
.panel { position: relative; }
.auth-prefs { position: absolute; top: 18px; right: 22px; }
.auth {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  min-height: 100vh;
}

.brand {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 36px 56px;
  border-right: 1px solid var(--border);
  overflow: hidden;
}

.brand::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-image: radial-gradient(rgba(59, 130, 246, 0.5) 1.2px, transparent 1.6px);
  background-size: 10px 10px;
  -webkit-mask-image: radial-gradient(ellipse 80% 60% at 20% 0%, #000, transparent 75%);
  mask-image: radial-gradient(ellipse 80% 60% at 20% 0%, #000, transparent 75%);
}

.brand > * {
  position: relative;
}

.brand-top {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.pitch {
  max-width: 520px;
}

h1 {
  font-size: clamp(34px, 4vw, 52px);
  font-weight: 500;
  letter-spacing: -0.045em;
  line-height: 1.06;
}

h1 span {
  color: var(--primary-text);
}

.pitch > p {
  margin-top: 18px;
  font-size: 16px;
  line-height: 1.6;
  color: var(--muted);
}

.term {
  margin-top: 34px;
  border: 1px solid var(--border-strong);
  border-radius: 12px;
  background: var(--card);
  overflow: hidden;
}

.term-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--border);
}

.term-bar i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #ff5f57;
}

.term-bar i:nth-child(2) { background: #febc2e; }
.term-bar i:nth-child(3) { background: #28c840; }

.term-bar span {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--subtle);
}

.term-body {
  padding: 14px 16px 16px;
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.9;
}

.term-body b { color: var(--subtle); font-weight: 400; margin-right: 6px; }
.mut { color: var(--muted); }
.ok { color: var(--ok); }

.facts {
  list-style: none;
  margin: 26px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 14px;
  color: var(--muted);
}

.facts li::before {
  content: '✓';
  margin-right: 10px;
  color: var(--primary-text);
  font-weight: 700;
}

.back {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--subtle);
  transition: color 0.15s;
}

.back:hover {
  color: var(--text);
}

.panel {
  display: grid;
  place-items: center;
  padding: 40px 24px;
  background:
    radial-gradient(600px 300px at 50% 0%, rgba(59, 130, 246, 0.08), transparent 70%),
    var(--bg);
}

.clerk {
  width: min(420px, 100%);
}

@media (max-width: 960px) {
  .auth {
    grid-template-columns: minmax(0, 1fr);
  }

  .brand {
    display: none;
  }
}

.agree {
  margin: 18px 0 0;
  max-width: 400px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.6;
  text-align: center;
}

.agree a {
  color: #c9ccd3;
  text-decoration: underline;
  text-decoration-color: var(--border-strong);
  text-underline-offset: 3px;
}
</style>
