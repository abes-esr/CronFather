import {createRouter, createWebHistory} from 'vue-router'
import MainLayout from './layouts/MainLayout.vue'
import Home from './views/Home.vue'
import Errors from './views/Errors.vue'
import Agents from './views/Agents.vue'
import Jobs from './views/Jobs.vue'
import Job from './views/Job.vue'
import Agent from './views/Agent.vue'
import Application from './views/Application.vue'
import Settings from './views/Settings.vue'
import SettingsApplications from './views/settings/Applications.vue'
import SettingsAgents from './views/settings/Agents.vue'
import SettingsJobs from './views/settings/Jobs.vue'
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
    {path: '/job/:id', name: 'job', component: Job},
    {path: '/agent/:id', name: 'agent', component: Agent},
    {path: '/application/:id', name: 'application', component: Application},
    {
      path: '/settings',
      component: Settings,
      children: [
        {path: '', redirect: {name: 'settings-applications'}},
        {path: 'applications', name: 'settings-applications', component: SettingsApplications},
        {path: 'agents', name: 'settings-agents', component: SettingsAgents},
        {path: 'jobs', name: 'settings-jobs', component: SettingsJobs},
      ],
    },
    {path: '/:pathMatch(.*)*', name: 'not-found', component: NotFound},
  ],
})
