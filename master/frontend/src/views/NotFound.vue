<script setup lang="ts">
import logo from '../assets/icon.png'
</script>

<template>
  <section id="center">
    <RouterLink to="/">
      <img :src="logo" alt="CronFather" class="logo"/>
    </RouterLink>
    <p class="message">404 - No Cron Found</p>
  </section>
</template>

<style scoped>
.logo {
  width: 280px;
  height: auto;
}

.message {
  font-family: 'CorleoneRegular', serif;
  font-size: 42px;
  line-height: 1.1;
  color: var(--text-h);
  text-align: center;
}

@media (max-width: 1024px) {
  .logo {
    width: 180px;
  }

  .message {
    font-size: 28px;
  }
}
</style>
