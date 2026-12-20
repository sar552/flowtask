// Copies the built index.html into the app's www folder, where Frappe serves it at /flowtask.
import { copyFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
copyFileSync(resolve(here, '../../flowtask/public/frontend/index.html'), resolve(here, '../../flowtask/www/flowtask.html'))
console.log('copied index.html -> flowtask/www/flowtask.html')
