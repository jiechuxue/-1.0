import { readFileSync } from 'node:fs'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'

const file = 'src/views/order/index.vue'
const source = readFileSync(file, 'utf-8')
const { descriptor, errors } = parse(source, { filename: file })
const res = { parseErrors: errors.map((e) => e.message), script: 'no', template: 'no' }

const scriptPart = descriptor.script || descriptor.scriptSetup
if (scriptPart) {
  try { compileScript(descriptor, { id: 'x' }); res.script = 'OK' }
  catch (e) { res.script = 'ERR: ' + e.message }
}
if (descriptor.template) {
  try {
    const t = compileTemplate({ source: descriptor.template.content, filename: file, id: 'x' })
    res.template = t.errors.length ? 'ERR: ' + t.errors.map((e) => e.message || e).join(' | ') : 'OK'
  } catch (e) { res.template = 'ERR: ' + e.message }
}
console.log(JSON.stringify(res, null, 2))