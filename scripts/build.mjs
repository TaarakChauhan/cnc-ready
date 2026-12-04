import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const text = (name) => readFile(new URL('../' + name, import.meta.url), 'utf8');
const built = await build({
  entryPoints: ['src/main.js'],
  bundle: true, minify: true, write: false, format: 'iife',
  target: ['chrome109', 'safari16'], legalComments: 'inline', logLevel: 'info'
});
const [page, style, threeLicense] = await Promise.all([
  text('src/page.html'), text('src/ui/game.css'), text('node_modules/three/LICENSE')
]);
const js = built.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const pageOut = page
  .replace('<!-- GAME_STYLE -->', () => '<style>\n' + style + '</style>')
  .replace('<!-- GAME_SCRIPT -->', () => '<script>\n' + js + '\n</script>')
  .replace('<!DOCTYPE html>', () => '<!DOCTYPE html>\n<!-- Third-party: Three.js\n' + threeLicense + '\n-->');
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', pageOut);
console.log('Built dist/index.html (' + Buffer.byteLength(pageOut) + ' bytes, self-contained)');
