// Lists literal strings passed to __() in the frontend and _() in Python that have no Uzbek or
// Russian translation in flowtask/locale/*.po. Exits with 1 when something is missing.
//
//   cd apps/flowtask/frontend && yarn i18n:check
//
// Strings built at run time (`__(cfg.title)`) cannot be found this way: keep their source text in
// the .po files by hand.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

const here = path.dirname(new URL(import.meta.url).pathname)
const frontend = path.resolve(here, '..')
const app = path.resolve(frontend, '..')
const LANGS = ['uz', 'ru']

function walk(dir, keep, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '__tests__' || name === 'tests' || name.startsWith('.')) continue
    const p = path.join(dir, name)
    if (statSync(p).isDirectory()) walk(p, keep, out)
    else if (keep(p)) out.push(p)
  }
  return out
}

function unescape(s) {
  return s.replace(/\\(['"\\])/g, '$1').replace(/\\n/g, '\n')
}

const used = new Map() // source string -> first file that uses it
function collect(files, pattern) {
  for (const file of files) {
    for (const m of readFileSync(file, 'utf8').matchAll(pattern)) {
      const text = unescape(m[2])
      if (text.trim() && !used.has(text)) used.set(text, path.relative(app, file))
    }
  }
}
collect(walk(path.join(frontend, 'src'), (p) => /\.(vue|ts)$/.test(p)), /\b__\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)
collect(walk(path.join(app, 'flowtask'), (p) => p.endsWith('.py') && !p.includes('/public/')), /\b_\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)
// count(n, 'one', 'many'): both forms are translated.
const frontFiles = walk(path.join(frontend, 'src'), (p) => /\.(vue|ts)$/.test(p))
collect(frontFiles, /\bcount\([^,()]*(?:\([^()]*\))?[^,()]*,\s*(['"])((?:\\.|(?!\1).)*)\1/g)
collect(frontFiles, /\bcount\([^,()]*(?:\([^()]*\))?[^,()]*,\s*(?:'(?:\\.|[^'])*'|"(?:\\.|[^"])*"),\s*(['"])((?:\\.|(?!\1).)*)\1/g)

// Strings that reach __() through a variable, so the patterns above cannot see them. Keep this
// list in step with the arrays they come from.
const RUNTIME = {
  'frontend/src/components/layout/ProjectDialog.vue': ['Indigo', 'Blue', 'Cyan', 'Green', 'Yellow', 'Orange', 'Red', 'Pink', 'Purple', 'Gray'],
  'frontend/src/lib/projectIcons.ts': ['Folder', 'Globe', 'Server', 'Database', 'Code', 'Phone', 'Truck', 'Box', 'Shopping cart', 'Factory', 'Building', 'Briefcase', 'Chart', 'People', 'Life buoy', 'Wrench'],
  'frontend/src/components/task/TaskDetail.vue': ['Make personal', 'Show to the team', 'Make a subtask of…', 'Remove from parent'],
  'frontend/src/lib/typeIcons.ts': ['Clipboard', 'Bug', 'Sparkles', 'Magic wand', 'Life buoy', 'Flask', 'Person', 'Flag', 'Lightning', 'Circle'],
  'frontend/src/components/layout/ShortcutHelp.vue': [
    'General', 'Create task', 'Command palette', 'Search', 'Show shortcuts', 'Close dialog or panel',
    'Task list', 'Next task', 'Previous task', 'Open task', 'Select task', 'Select a range',
    'Forms', 'Submit', 'Board', 'Move a board card', 'Reorder a board card',
    'Calendar', 'Move a task by a day', 'Move a task by a week',
  ],
}
for (const [file, list] of Object.entries(RUNTIME)) {
  const source = readFileSync(path.join(app, file), 'utf8')
  for (const text of list) {
    if (!source.includes(`'${text}'`)) console.log(`stale runtime string ${JSON.stringify(text)} is no longer in ${file}`)
    if (!used.has(text)) used.set(text, file)
  }
}

function translated(lang) {
  const out = new Set()
  const lines = readFileSync(path.join(app, 'flowtask', 'locale', `${lang}.po`), 'utf8').split('\n')
  let key = null
  let field = null
  let id = ''
  let str = ''
  const flush = () => {
    if (id && str) out.add(id)
    id = ''
    str = ''
  }
  for (const line of lines) {
    const head = line.match(/^(msgid|msgstr) "(.*)"$/)
    const more = line.match(/^"(.*)"$/)
    if (head) {
      if (head[1] === 'msgid') flush()
      field = head[1]
      key = JSON.parse(`"${head[2]}"`)
      if (field === 'msgid') id = key
      else str = key
    } else if (more && field) {
      const part = JSON.parse(`"${more[1]}"`)
      if (field === 'msgid') id += part
      else str += part
    } else if (!line.trim()) {
      field = null
    }
  }
  flush()
  return out
}

let missing = 0
for (const lang of LANGS) {
  const have = translated(lang)
  const gaps = [...used].filter(([text]) => !have.has(text))
  missing += gaps.length
  console.log(`${lang}: ${used.size - gaps.length} of ${used.size} strings translated`)
  for (const [text, file] of gaps) console.log(`  missing  ${JSON.stringify(text)}  (${file})`)
}
process.exit(missing ? 1 : 0)
