<script setup lang="ts">
import type { Project } from '~/types/project'

type Role = 'viewer' | 'developer'
interface Member { userId: string, name: string, email: string, imageUrl: string, role: Role, createdAt: string }
interface Invite { id: string, role: Role, expiresAt: string, createdAt: string }
interface Team {
  role: 'owner' | Role
  max: number
  owner: { name: string, email: string, imageUrl: string }
  members: Member[]
  invites: Invite[]
}

// Équipe d'un projet : le propriétaire ajoute des comptes (par e-mail, ou avec un lien à usage unique) et choisit leurs droits
const props = defineProps<{ project: Project }>()
const key = `team:${props.project.id}`
const base = `/api/projects/${props.project.id}/team`
const { data, refresh } = await useFetch<Team>(base, { key })

const isOwner = computed(() => data.value?.role === 'owner')
const full = computed(() => (data.value ? data.value.members.length + data.value.invites.length >= data.value.max : false))

const ROLE_HELP: Record<Role, string> = {
  viewer: 'Can see the project, its versions, logs and uptime.',
  developer: 'Can also deploy, roll back, use the shell and edit files.',
}

const email = ref('')
const emailRole = ref<Role>('developer')
const inviteRole = ref<Role>('developer')
const busy = ref(false)
const failure = ref('')
const fieldError = ref('')
const created = ref<{ url: string, expiresAt: string, role: Role } | null>(null)
const copied = ref(false)
const toRemove = ref<Member | null>(null)
const leaving = ref(false)

function messageOf(error: unknown, fallback: string): string {
  return (error as { data?: { statusMessage?: string } }).data?.statusMessage ?? fallback
}

async function addByEmail() {
  failure.value = ''
  fieldError.value = ''
  busy.value = true
  try {
    await $fetch(`${base}/members`, { method: 'POST', body: { email: email.value, role: emailRole.value } })
    email.value = ''
    await refresh()
  } catch (error) {
    const errors = (error as { data?: { data?: { errors?: { email?: string } } } }).data?.data?.errors
    if (errors?.email) fieldError.value = errors.email
    else failure.value = messageOf(error, 'Could not add this account.')
  } finally {
    busy.value = false
  }
}

async function createInvite() {
  failure.value = ''
  busy.value = true
  try {
    created.value = await $fetch<{ url: string, expiresAt: string, role: Role }>(`${base}/invites`, { method: 'POST', body: { role: inviteRole.value } })
    copied.value = false
    await refresh()
  } catch (error) {
    failure.value = messageOf(error, 'Could not create the link.')
  } finally {
    busy.value = false
  }
}

async function copyLink() {
  if (!created.value) return
  try {
    await navigator.clipboard.writeText(created.value.url)
    copied.value = true
  } catch { /* le lien reste sélectionnable */ }
}

async function revoke(invite: Invite) {
  failure.value = ''
  try {
    await $fetch(`${base}/invites/${invite.id}`, { method: 'DELETE' })
    created.value = null
    await refresh()
  } catch (error) {
    failure.value = messageOf(error, 'Could not cancel the invitation.')
  }
}

async function changeRole(member: Member, role: Role) {
  failure.value = ''
  try {
    await $fetch(`${base}/members/${member.userId}`, { method: 'PUT', body: { role } })
  } catch (error) {
    failure.value = messageOf(error, 'Could not change the role.')
  }
  await refresh()
}

async function remove() {
  const member = toRemove.value
  if (!member) return
  failure.value = ''
  try {
    await $fetch(`${base}/members/${member.userId}`, { method: 'DELETE' })
    toRemove.value = null
    await refresh()
  } catch (error) {
    failure.value = messageOf(error, 'Could not remove this member.')
    toRemove.value = null
  }
}

async function leave() {
  leaving.value = true
  try {
    const me = (await $fetch<{ userId: string }>('/api/cli/whoami')).userId
    await $fetch(`${base}/members/${me}`, { method: 'DELETE' })
    await refreshNuxtData('projects')
    await navigateTo('/websites')
  } catch (error) {
    failure.value = messageOf(error, 'Could not leave the project.')
  } finally {
    leaving.value = false
  }
}

const initials = (name: string) => name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()
</script>

<template>
  <div class="pp-body">
    <div class="pp-head">
      <div>
        <h3>{{ $t('Team') }}</h3>
        <p class="pp-muted">{{ $t('Give other people access to this project only. They see it in their own list; your quotas apply to it, and their other projects stay separate.') }}</p>
      </div>
    </div>

    <p v-if="failure" class="pp-note bad" role="alert">{{ failure }}</p>

    <ul v-if="data" class="people">
      <li class="person">
        <img v-if="data.owner.imageUrl" :src="data.owner.imageUrl" alt="" class="av">
        <span v-else class="av">{{ initials(data.owner.name) }}</span>
        <div class="pp-grow">
          <p class="pp-title">{{ data.owner.name }}</p>
          <p class="pp-sub">{{ data.owner.email }}</p>
        </div>
        <span class="pp-chip accent">{{ $t('Owner') }}</span>
      </li>

      <li v-for="member in data.members" :key="member.userId" class="person">
        <img v-if="member.imageUrl" :src="member.imageUrl" alt="" class="av">
        <span v-else class="av">{{ initials(member.name) }}</span>
        <div class="pp-grow">
          <p class="pp-title">{{ member.name }}</p>
          <p class="pp-sub">{{ member.email }}</p>
        </div>
        <select v-if="isOwner" class="pp-select role" :value="member.role" :aria-label="$t('Role of {0}', [member.name])" @change="changeRole(member, ($event.target as HTMLSelectElement).value as Role)">
          <option value="viewer">{{ $t('Viewer') }}</option>
          <option value="developer">{{ $t('Developer') }}</option>
        </select>
        <span v-else class="pp-chip">{{ $t(member.role === 'developer' ? 'Developer' : 'Viewer') }}</span>
        <button v-if="isOwner" type="button" class="btn btn-small btn-danger" @click="toRemove = member">{{ $t('Remove') }}</button>
      </li>
    </ul>

    <template v-if="isOwner">
      <p v-if="full" class="pp-note warn">{{ $t('The team is full ({0} members and invitations at most). Remove someone or cancel an invitation to add more.', [data?.max ?? 0]) }}</p>

      <div v-else class="adders">
        <form class="add" @submit.prevent="addByEmail">
          <h4>{{ $t('Add by e-mail') }}</h4>
          <p class="pp-sub">{{ $t('For someone who already has a Deplay account.') }}</p>
          <div class="pp-field">
            <label for="team-email">{{ $t('E-mail') }}</label>
            <input id="team-email" v-model="email" type="email" class="pp-input" placeholder="name@example.com" maxlength="254" autocomplete="off">
            <span v-if="fieldError" class="pp-err">{{ $t(fieldError) }}</span>
          </div>
          <div class="pp-field">
            <label for="team-role-a">{{ $t('Role') }}</label>
            <select id="team-role-a" v-model="emailRole" class="pp-select">
              <option value="developer">{{ $t('Developer') }}</option>
              <option value="viewer">{{ $t('Viewer') }}</option>
            </select>
            <span class="pp-sub">{{ $t(ROLE_HELP[emailRole]) }}</span>
          </div>
          <button type="submit" class="btn btn-primary" :disabled="busy || !email.trim()">{{ $t('Add to the team') }}</button>
        </form>

        <form class="add" @submit.prevent="createInvite">
          <h4>{{ $t('Invitation link') }}</h4>
          <p class="pp-sub">{{ $t('One link, one person. It works for someone who has no account yet: they sign up, then join. Valid for 7 days.') }}</p>
          <div class="pp-field">
            <label for="team-role-i">{{ $t('Role') }}</label>
            <select id="team-role-i" v-model="inviteRole" class="pp-select">
              <option value="developer">{{ $t('Developer') }}</option>
              <option value="viewer">{{ $t('Viewer') }}</option>
            </select>
            <span class="pp-sub">{{ $t(ROLE_HELP[inviteRole]) }}</span>
          </div>
          <button type="submit" class="btn" :disabled="busy">{{ $t('Create a link') }}</button>
        </form>
      </div>

      <div v-if="created" class="pp-note accent link-box" role="status">
        <p class="pp-title">{{ $t('Send this link. It is shown only once.') }}</p>
        <div class="link-row">
          <input class="pp-input mono" :value="created.url" readonly aria-label="Invitation link" @focus="($event.target as HTMLInputElement).select()">
          <button type="button" class="btn btn-small" @click="copyLink">{{ $t(copied ? 'Copied' : 'Copy') }}</button>
        </div>
      </div>

      <template v-if="data?.invites.length">
        <h4 class="sub">{{ $t('Pending invitations') }}</h4>
        <ul class="people">
          <li v-for="invite in data.invites" :key="invite.id" class="person">
            <span class="av"><AppIcon name="clock" :size="14" /></span>
            <div class="pp-grow">
              <p class="pp-title">{{ $t(invite.role === 'developer' ? 'Developer link' : 'Viewer link') }}</p>
              <p class="pp-sub">{{ $t('Expires {0}', [adminDate(invite.expiresAt)]) }}</p>
            </div>
            <button type="button" class="btn btn-small btn-danger" @click="revoke(invite)">{{ $t('Cancel') }}</button>
          </li>
        </ul>
      </template>
    </template>

    <div v-else-if="data" class="pp-actions">
      <button type="button" class="btn btn-small btn-danger" :disabled="leaving" @click="leave">{{ $t(leaving ? 'Leaving…' : 'Leave this project') }}</button>
    </div>

    <ConfirmDialog
      :open="!!toRemove"
      :title="$t('Remove this member?')"
      :message="toRemove ? `${toRemove.name} loses access to ${project.name} right away. Their own projects are not affected.` : ''"
      :confirm-label="$t('Remove')"
      danger
      @confirm="remove"
      @cancel="toRemove = null"
    />
  </div>
</template>

<style scoped>
.people {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
}

.person {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  border-top: 1px solid var(--border);
}

.person:first-child {
  border-top: 0;
}

.av {
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 12px;
  font-weight: 600;
  object-fit: cover;
}

.role {
  width: auto;
  min-width: 120px;
}

.adders {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 16px;
}

.add {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.add .pp-field {
  width: 100%;
}

.add h4,
.sub {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}

.link-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.link-row {
  display: flex;
  gap: 8px;
}

.link-row .pp-input {
  flex: 1;
}
</style>
