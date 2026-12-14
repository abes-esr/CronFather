import {createApp} from 'vue'
import {QueryClient, VueQueryPlugin} from '@tanstack/vue-query'
import './style.css'
import App from './App.vue'
import {router} from './router'

const queryClient = new QueryClient()

createApp(App).use(router).use(VueQueryPlugin, {queryClient}).mount('#app')
