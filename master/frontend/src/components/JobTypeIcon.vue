<script setup lang="ts">
import dockerIcon from '../assets/icons/docker.svg'
import scriptIcon from '../assets/icons/script.svg'

defineProps<{
  containerName?: string | null
}>()
</script>

<template>
  <img
    v-if="containerName"
    :src="dockerIcon"
    alt="Docker"
    title="Docker"
    class="type-icon type-icon--docker"
  />
  <img
    v-else
    :src="scriptIcon"
    alt="Script"
    title="Script"
    class="type-icon type-icon--script"
  />
</template>

<style scoped>
.type-icon {
  width: 18px;
  height: 18px;
  display: block;
}

@media (prefers-color-scheme: dark) {
  .type-icon--script {
    filter: invert(1) brightness(2);
  }
}
</style>
