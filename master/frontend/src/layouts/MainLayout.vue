<script setup lang="ts">
import logo from '../assets/icon.png'
import historyIcon from '../assets/icons/history.svg'
import errorIcon from '../assets/icons/error.svg'
import agentIcon from '../assets/icons/agent.svg'
import jobIcon from '../assets/icons/job.svg'
import settingsIcon from '../assets/icons/settings.svg'

const links = [
  {to: '/', label: 'Dernières exécutions', icon: historyIcon},
  {to: '/errors', label: 'Erreurs récentes', icon: errorIcon},
  {to: '/agents', label: 'Agents', icon: agentIcon},
  {to: '/jobs', label: 'Jobs', icon: jobIcon},
]
</script>

<template>
  <header class="brand">
    <RouterLink to="/" class="brand-link">
      <img :src="logo" alt="" class="logo"/>
      <span class="name">CronFather</span>
    </RouterLink>
    <RouterLink to="/settings" class="nav-link">
      <img :src="settingsIcon" alt="" class="nav-icon"/>
      <span>Paramètres</span>
    </RouterLink>
  </header>
  <nav class="nav">
    <RouterLink
      v-for="link in links"
      :key="link.to"
      :to="link.to"
      class="nav-link"
    >
      <img :src="link.icon" alt="" class="nav-icon"/>
      <span>{{ link.label }}</span>
    </RouterLink>
  </nav>
  <main class="page">
    <RouterView/>
  </main>
</template>

<style scoped>
.brand {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 24px 8px;
}

.brand-link {
  display: flex;
  align-items: center;
  gap: 14px;
  text-decoration: none;
  color: inherit;
}

.logo {
  width: 56px;
  height: 56px;
  object-fit: contain;
}

.name {
  font-family: 'CorleoneDue', serif;
  font-weight: 700;
  font-size: 42px;
  line-height: 1;
  letter-spacing: 0.04em;
  color: var(--text-h);
}

.nav {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 24px 16px;
  border-bottom: 1px solid var(--border);
}

.nav-link {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border: 1px solid var(--border);
  border-radius: 8px;
  text-decoration: none;
  color: var(--text);
  background: var(--bg);
}

.nav-link:hover,
.nav-link.router-link-exact-active {
  color: var(--text-h);
  border-color: var(--accent-border);
  background: var(--accent-bg);
}

.nav-icon {
  width: 18px;
  height: 18px;
}

.page {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  text-align: left;
  padding: 24px;
}

@media (prefers-color-scheme: dark) {
  .nav-icon {
    filter: invert(1) brightness(2);
  }
}
</style>
