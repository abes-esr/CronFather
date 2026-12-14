import {createRouter, createWebHistory} from 'vue-router'
import MainLayout from './layouts/MainLayout.vue'
import Home from './views/Home.vue'
import Errors from './views/Errors.vue'
import Agents from './views/Agents.vue'
import Jobs from './views/Jobs.vue'
import Settings from './views/Settings.vue'
import NotFound from './views/NotFound.vue'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      component: MainLayout,
      children: [
        {path: '', name: 'executions', component: Home},
        {path: 'errors', name: 'errors', component: Errors},
        {path: 'agents', name: 'agents', component: Agents},
        {path: 'jobs', name: 'jobs', component: Jobs},
      ],
    },
    {path: '/settings', name: 'settings', component: Settings},
    {path: '/:pathMatch(.*)*', name: 'not-found', component: NotFound},
  ],
})
