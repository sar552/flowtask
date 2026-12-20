import { createApp } from 'vue'
import { createPinia } from 'pinia'
import './styles/main.css'
import App from './App.vue'
import { loadBoot } from './lib/boot'
import { setMessages } from './lib/i18n'
import { connectRealtime } from './lib/realtime'

async function start() {
  const boot = await loadBoot()
  setMessages(boot.messages)
  document.documentElement.lang = boot.lang
  const { router } = await import('./router')
  const app = createApp(App)
  app.use(createPinia())
  app.use(router)
  app.config.errorHandler = (err) => {
    console.error(err)
  }
  await router.isReady()
  app.mount('#app')
  connectRealtime()
}

start().catch((e) => {
  console.error(e)
  const el = document.getElementById('app')
  if (el && !el.childElementCount) el.innerHTML = '<p style="font:14px system-ui;padding:24px;color:#71717a">FlowTask could not start. Reload the page.</p>'
})
