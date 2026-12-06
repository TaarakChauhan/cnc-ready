import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
const chrome = process.env.CHROME_PATH || (process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const root = await mkdtemp(join(tmpdir(), 'cnc-browser-'));
const game = new URL('../dist/index.html', import.meta.url);
const snapshot = await readFile(game, 'utf8');
const interactive = join(root, 'interactive.html');
const snippet = [
  '<script>requestAnimationFrame(() => { try {',
  "const game = window.__game; if (!game || !game.paused) throw Error('start state');",
  "document.getElementById('btn-start').click(); if(game.paused) throw Error('start button');",
  "window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyP'}));",
  "const board = document.getElementById('line-sheet');",
  "if(board.hidden || !board.textContent.includes('CNC Mill')) throw Error('production board');",
  "const bounds=board.getBoundingClientRect();",
  "if(bounds.left < -1 || bounds.right > innerWidth+1 || bounds.height < 50) throw Error('narrow board layout');",
  "window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'})); if(!board.hidden) throw Error('escape');",
  "const save=JSON.parse(localStorage.getItem('cnc-ready-v1')); if(!save || save.v!==1) throw Error('save');",
  "document.title='INTERACTIVE_OK';",
  "} catch(e) { document.title='INTERACTIVE_FAIL: '+e.message; } });</script>"
].join('');
await writeFile(interactive, snapshot.replace('</body>', snippet + '</body>'));

try {
  for (const [label, size, target, expected] of [
    ['Desktop full shift', '1280,800', process.argv[2] ? new URL('?test=1', process.argv[2]).href : game.href+'?test=1', 'TEST_OK'],
    ['Narrow start, board, and save', '500,820', pathToFileURL(interactive).href, 'INTERACTIVE_OK']
  ]) {
    const { stdout } = await run(chrome, [
      '--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking',
      '--disable-sync','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
      '--virtual-time-budget=3500','--window-size='+size,'--user-data-dir='+join(root,label.split(' ')[0]),
      '--dump-dom',target
    ], { timeout: 45000, maxBuffer: 12*1024*1024 });
    const title = stdout.match(/<title>([^<]*)<\/title>/)?.[1];
    if(title !== expected) {
      const detail = stdout.match(/<pre id="(?:test-result|boot-error)"[^>]*>([\s\S]*?)<\/pre>/)?.[1] || '';
      throw Error(label+': '+title+' '+detail);
    }
    console.log(label+': '+title);
  }
} finally {
  await rm(root,{recursive:true,force:true});
}

const checked = await run(process.execPath, ['scripts/visual-check.mjs'], { timeout: 90000 });
console.log(checked.stdout.trim());
