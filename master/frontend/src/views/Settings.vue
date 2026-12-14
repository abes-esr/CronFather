<script setup lang="ts">
const sections = [
  {to: '/settings/applications', label: 'Applications'},
  {to: '/settings/agents', label: 'Agents'},
  {to: '/settings/jobs', label: 'Jobs'},
]
</script>

<template>
  <div class="settings">
  <aside class="menu">
    <h1>Paramètres</h1>
    <RouterLink
      v-for="section in sections"
      :key="section.to"
      :to="section.to"
      class="menu-link"
    >
      {{ section.label }}
    </RouterLink>
    <RouterLink to="/" class="menu-link back">Retour</RouterLink>
  </aside>
  <section class="content">
    <RouterView/>
  </section>
  </div>
</template>

<style scoped>
.settings {
  display: flex;
  flex: 1;
  min-height: 0;
  width: 100%;
}

.menu {
  display: flex;
  width: 240px;
  flex-shrink: 0;
  flex-direction: column;
  gap: 8px;
  padding: 24px 16px;
  border-right: 1px solid var(--border);
}

h1 {
  font-size: 22px;
  margin: 0 0 8px;
}

.menu-link {
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  text-decoration: none;
  color: var(--text);
}

.menu-link:hover,
.menu-link.router-link-exact-active {
  color: var(--text-h);
  border-color: var(--accent-border);
  background: var(--accent-bg);
}

.back {
  margin-top: auto;
}

.content {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
</style>
