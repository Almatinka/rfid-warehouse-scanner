// Сборка одного файла без внешних ссылок: node build.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const { rolldown } = createRequire(here('../../software/web/package.json'))('rolldown');
const b64 = (p) => readFileSync(here(p)).toString('base64');
const stl = ['body_model', 'lid_model', 'handle_model', 'cap_model', 'trigger_model', 'c_button', 'c_buzzer', 'c_led-9', 'c_led0', 'c_led9'];
const img = Object.fromEntries(readdirSync(here('assets')).filter((f) => f.endsWith('.webp')).map((f) => [f.slice(0, -5), `data:image/webp;base64,${b64('assets/' + f)}`]));
const assets = `export const STL=${JSON.stringify(Object.fromEntries(stl.map((n) => [n, b64(`../../enclosure/stl/${n}.stl`)])))};export const IMG=${JSON.stringify(img)};`;
const bundle = await rolldown({
  input: here('src/main.js'),
  plugins: [{ name: 'assets', resolveId: (id) => (id === 'virtual:assets' ? '\0assets' : null), load: (id) => (id === '\0assets' ? assets : null) }],
});
const { output } = await bundle.generate({ format: 'iife', minify: true });
const font = (f) => b64(`../../software/node_modules/@fontsource-variable/${f}`);
const css = readFileSync(here('src/deck.css'), 'utf8')
  .replace('GEIST_MONO', () => font('geist-mono/files/geist-mono-latin-wght-normal.woff2')).replace('GEIST', () => font('geist/files/geist-latin-wght-normal.woff2'));
const html = readFileSync(here('src/index.html'), 'utf8')
  .replace('/*CSS*/', () => css)
  .replace(/\{\{img:([\w-]+)\}\}/g, (_, n) => img[n])
  .replace('/*JS*/', () => output[0].code.replaceAll('</script', '<\\/script'));
writeFileSync(here('../rfid-demo.html'), html);
console.log('rfid-demo.html', (html.length / 1e6).toFixed(2), 'MB');
