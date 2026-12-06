import { mkdtemp, readFile, stat, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
const params = process.argv.slice(2).filter(x=>!x.startsWith('--'));
const art = params[0] && resolve(params[0]);
const url = params[1] || pathToFileURL(resolve('dist/index.html')).href;
const legacy = process.argv.includes('--legacy');
const chrome = process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const profile = await mkdtemp(join(tmpdir(), 'cnc-visual-test-'));
const proc = spawn(chrome, [
  '--headless=new','--disable-background-networking','--no-first-run','--disable-sync',
  '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
  '--remote-debugging-port=0','--window-size=1280,820','--user-data-dir='+profile,'about:blank'
],{stdio:['ignore','ignore','ignore']});
let socket;
try {
  let port;
  for(let i=0;i<120&&!port;i++){
    try { port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]; }
    catch { await delay(150); }
  }
  if(!port) throw Error('Chrome did not start');
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket=new WebSocket(pages.find(x=>x.type==='page').webSocketDebuggerUrl);
  await new Promise((ok,bad)=>{socket.addEventListener('open',ok,{once:true});socket.addEventListener('error',bad,{once:true});});
  const pend=new Map(); let id=0; let runtimeErrors=[];
  socket.addEventListener('message',({data})=>{
    const payload=JSON.parse(data);
    if(payload.method==='Runtime.exceptionThrown') runtimeErrors.push(payload.params.exceptionDetails.exception?.description ?? payload.params.exceptionDetails.text);
    const p=pend.get(payload.id);
    if(p){pend.delete(payload.id);clearTimeout(p.timer);if(payload.error)p.bad(Error(payload.error.message));else p.ok(payload.result);}
  });
  function cmd(method,params={}){
    return new Promise((ok,bad)=>{
      const key=++id;
      const timer=setTimeout(()=>{pend.delete(key);bad(Error('Chrome command timed out: '+method));},18000);
      pend.set(key,{ok,bad,timer});
      socket.send(JSON.stringify({id:key,method,params}));
    });
  }
  const evalIn=async (expression)=>{
    const x=await cmd('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if(x.exceptionDetails)throw Error(x.exceptionDetails.exception?.description ?? x.exceptionDetails.text);
    return x.result.value;
  };
  async function snap(name) {
    const p=await cmd('Page.captureScreenshot',{format:'png',fromSurface:true});
    if (art) await writeFile(resolve(art,name+'.png'),Buffer.from(p.data,'base64'));
  }
  await cmd('Runtime.enable');
  await cmd('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await cmd('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await cmd('Page.navigate',{url});
  for(let n=0;n<90;n++){
    const state=await evalIn('window.__game ? "ready" : document.title');
    if(state==='ready')break;
    if(state==='BOOT_FAIL'||n===89)throw Error('Browser boot failed: '+state);
    await delay(150);
  }
  if (legacy) {
    await evalIn(`localStorage.setItem('cnc-ready-v1', JSON.stringify({
      v:1, cash:4321, runEarned:900, lifetime:12000, prestige:1.25, level:3, servedOnce:true,
      levels:{speed:1,carry:2}, flags:{boot:true,lathe:true,operator:true,workshop:true},
      paid:{carry:9}, workers:{operator:2}, sound:false
    })); true`);
    await cmd('Page.reload');
    for(let n=0;n<90;n++){
      if(await evalIn('window.__game?.econ.cash === 4321'))break;
      if(n===89)throw Error('existing save did not load: '+await evalIn("JSON.stringify({cash:window.__game?.econ?.cash,data:localStorage.getItem('cnc-ready-v1')})"));
      await delay(150);
    }
    const result = await evalIn(`(()=>{
      const g=window.__game;
      if(g.econ.cash!==4321 || g.econ.prestige!==1.25 || g.econ.levels.speed!==1 || g.econ.carryCap()!==6 ||
         !g.flags.boot || !g.flags.lathe || !g.flags.workshop || g.starterChoice!=='boots' ||
         g.workers.filter(w=>w.role==='operator').length!==2) throw Error('legacy save did not restore: '+JSON.stringify(g.exportState()));
      document.getElementById('btn-start').click();
      const saved=JSON.parse(localStorage.getItem('cnc-ready-v1'));
      if(saved.cash!==4321 || saved.paid.carry!==9 || saved.workers.operator!==2 || saved.sound!==false ||
         saved.level!==3 || !saved.servedOnce) throw Error('legacy progress did not persist');
      return document.querySelector('meta[name="cnc-ready-release"]').content;
    })()`);
    if(result !== '2.1.0') throw Error('unexpected release: '+result);
    console.log('PASS: 2.0 save restores and persists on 2.1.0');
  } else {
  await evalIn(`(async()=>{
    const g=window.__game;
    const el=(id)=>document.getElementById(id);
    if(innerWidth!==390 || innerHeight!==844 || !matchMedia('(pointer: coarse)').matches)throw Error('phone emulation not active');
    const mill=g.machines[0];
    const required=[mill.visual.getObjectByName('Blender · millShell'),mill.door,mill.head,mill.spindle,g.station('rack').root.getObjectByName('Blender · rack'),g.counter.root.getObjectByName('Blender · counter')];
    if(required.some(x=>!x || x.children.length<1))throw Error('missing Blender mesh');
    if(!document.querySelector('canvas')?.width)throw Error('missing 3D viewport');
    el('btn-start').click();g.paused=true;
    window.blenderTest={g,el,mill,until:(fn,name)=>{
      for(let n=0;n<450;n++){g.update(1/60);if(fn())return;}
      throw Error(name+': '+el('tip-text').textContent);
    }, walk:()=>el('tip-go').click()};
    const t=window.blenderTest;
    t.until(()=>el('tip-text').textContent.startsWith('1'),'initial guidance');
    t.walk();t.until(()=>el('tip-text').textContent.startsWith('2'),'rack');
    t.walk();t.until(()=>mill.stage()==='Cutting','cutting');
    for(let n=0;n<39;n++)g.update(1/60);
    if(mill.stage()!=='Cutting' || !mill.blankPreview.visible)throw Error('Blender stock not shown during mill cycle');
    return true;
  })()`);
  await delay(1200);
  await snap('CNC Ready - Phone Mill');
  await evalIn(`(()=>{
    const t=window.blenderTest,{g,el,mill}=t;
    t.until(()=>el('tip-text').textContent.startsWith('3'),'bracket ejection');
    if(!mill.output[0]?.mesh.name.includes('bracket'))throw Error('output is not the Blender bracket');
    t.walk();t.until(()=>el('tip-text').textContent.startsWith('4'),'tray pickup');
    t.walk();t.until(()=>el('tip-text').textContent.startsWith('5'),'order delivery');
    t.walk();t.until(()=>!el('starter-choice').hidden,'first payout');
    el('starter-choice').querySelector('[data-starter="cart"]').click();g.update(1/60);
    if(g.econ.carryCap()!==6 || !g.player.cart.visible)throw Error('stock cart failed');
    return true;
  })()`);
  if(runtimeErrors.length)throw Error(runtimeErrors.join('\n'));
  await cmd('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await cmd('Emulation.setTouchEmulationEnabled',{enabled:false});
  await cmd('Page.reload');
  for(let n=0;n<90;n++){
    if(await evalIn('Boolean(window.__game)'))break;
    if(n===89)throw Error('desktop reload did not initialize');
    await delay(150);
  }
  await evalIn(`(()=>{
    const g=window.__game; g.paused=true; document.getElementById('start-card').hidden=true;
    // Inspect the art with the same camera as first-time production, without changing a save.
    g.servedOnce=false; g.player.everPicked=true;
    const mill=g.machines[0];
    g.player.root.position.set(mill.inPad.x,0,mill.inPad.z);
    mill.input.push(g.createItem('stock'));
    for(let n=0;n<78;n++)g.update(1/60);
    if(mill.stage()!=='Cutting')throw Error('desktop mill not cutting');
    return true;
  })()`);
  await delay(1200);
  await snap('CNC Ready - Desktop Mill');
  const dist=await stat('dist/index.html');
  console.log('PASS: 390×844 touch emulation, Blender asset mounts, clamp/cut/eject, first payout, stock cart, desktop rendering; '+dist.size+' bytes');
  }
} finally {
  socket?.close();
  proc.kill('SIGTERM');
  await delay(600);
  await rm(profile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
