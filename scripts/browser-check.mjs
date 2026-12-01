// Optional real-browser QA. Run the dev server first; requires Chrome and Node 22+.
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
const profile=await mkdtemp(tmpdir()+'/chiikawa-mobile-');
const chrome = process.env.CHROME_BIN || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const preview = process.env.PREVIEW_URL || 'http://127.0.0.1:4173/';
const browser=spawn(chrome,['--headless=new','--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
let errors='';browser.on('error', error => { errors = error.message; });browser.stderr.on('data',data=>{errors=(errors+data).slice(-2000);});
let ws;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
try {
 let port,path;
 for(let i=0;i<50;i++){try{[port,path]=(await readFile(profile+'/DevToolsActivePort','utf8')).trim().split('\n');break;}catch{}await delay(200);}
 if(!port)throw new Error('Headless preview did not start within 10 seconds. '+errors);
 ws=new WebSocket(`ws://127.0.0.1:${port}${path}`);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let id=0;const pending=new Map(),exceptions=[];
 ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.id){const job=pending.get(msg.id);pending.delete(msg.id);msg.error?job.reject(new Error(JSON.stringify(msg.error))):job.resolve(msg.result);}if(msg.method==='Runtime.exceptionThrown')exceptions.push(msg.params.exceptionDetails.text+': '+msg.params.exceptionDetails.exception?.description);};
 const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});ws.send(JSON.stringify({id:key,method,params,sessionId}));});
 const {targetId}=await send('Target.createTarget',{url:'about:blank'});
 const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
 const cmd=(method,params={})=>send(method,params,sessionId);
 const evaluate=async expression=>{const result=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));return result.result.value;};
 await cmd('Runtime.enable');await cmd('Page.enable');
 await cmd('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
 const viewport=async(width,height)=>{await cmd('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:2,mobile:true});await delay(200);};
 await viewport(375,812);await cmd('Page.navigate',{url:preview});await delay(1500);
 if(await evaluate('document.title')!=='zenzen wakanai')throw new Error('Title did not load: '+await evaluate('JSON.stringify({title:document.title,url:location.href,text:document.body.innerText.slice(0,300)})'));
 if(!(await evaluate('document.querySelector("#canvas-error").hidden')))throw new Error('Artwork failed to load');
 for(const [width,height] of [[320,568],[375,812],[390,844],[844,390]]){
  await viewport(width,height);
  const layout=await evaluate(`(()=>{const els=[...document.querySelectorAll('.corner-controls .icon-button,.bottom-controls .icon-button')].filter(el=>el.getClientRects().length);return els.map(el=>({id:el.id||el.dataset.tool,...Object.fromEntries(['left','right','top','bottom','width','height'].map(k=>[k,el.getBoundingClientRect()[k]]))}));})()`);
  for(const rect of layout)if(rect.left<0||rect.right>width+.5||rect.top<0||rect.bottom>height+.5||rect.width<43||rect.height<43)throw new Error('Touch target outside viewport or too small: '+JSON.stringify({width,height,rect}));
  for(const picker of ['character','scene','settings','language']){
   await evaluate(`document.querySelector('#${picker}-button').click()`);
   const r=await evaluate(`(()=>{const r=document.querySelector('#${picker}-picker').getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom}})()`);
   if(r.left<-.5||r.right>width+.5||r.top<-.5||r.bottom>height+.5)throw new Error('Picker outside viewport: '+JSON.stringify({width,height,picker,r}));
   await evaluate(`document.querySelector('#${picker}-button').click()`);
  }
  console.log('Layout and pickers fit:',width,height);
 }
 await viewport(375,812);await evaluate(`document.querySelector('#reset-button').click()`);
 // Capture input events to verify genuine touch, not synthetic mouse handlers.
 await evaluate(`window.touchChecks={moves:0,cancel:0,id:null};const c=document.querySelector('#play-canvas');c.addEventListener('pointerdown',e=>{window.touchChecks.id=e.pointerId});c.addEventListener('pointermove',e=>{if(e.pointerType==='touch')window.touchChecks.moves++});c.addEventListener('pointercancel',()=>window.touchChecks.cancel++);`);
 const size=Math.min(320,375*.57,812*.44),centerX=375/2,centerY=Math.min(812*.79,812-100)-size*.48;
 const touch=async(type,x,y)=>cmd('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'||type==='touchCancel'?[]:[{x,y,id:1,radiusX:5,radiusY:5,force:1}]});
 await touch('touchStart',centerX+40,centerY);
 for(let i=1;i<=240;i++){
  const a=i/240*Math.PI*10;
  await touch('touchMove',centerX+40*Math.cos(a),centerY+40*Math.sin(a));await delay(12);
 }
 const combo=await evaluate(`Number(document.querySelector('#combo-count').textContent)`);
 if(combo<3)throw new Error('Touch spin did not produce a combo: '+combo);
 const beforeResize=await evaluate('window.touchChecks.cancel');
 if(!(await evaluate('document.querySelector("#play-canvas").hasPointerCapture(window.touchChecks.id)')))throw new Error('Touch grip lost before resize');
 await viewport(375,760);
 await touch('touchMove',centerX+35,centerY+10);
 const afterResize=await evaluate('window.touchChecks.cancel');
 if(!(await evaluate('document.querySelector("#play-canvas").hasPointerCapture(window.touchChecks.id)')))throw new Error('Touch grip lost during height resize');
 if(afterResize!==beforeResize)throw new Error('Height resize cancelled touch');
 const snapshot=await cmd('Page.captureScreenshot',{format:'png'});if (process.env.QA_SCREENSHOT) await writeFile(process.env.QA_SCREENSHOT,Buffer.from(snapshot.data,'base64'));
 if(await evaluate('document.querySelector("#combo-message") !== null'))throw new Error('Effect caption is still present');
 await touch('touchEnd');
 if(!(await evaluate('document.querySelector("#spin-combo").hidden && document.querySelector("#combo-count").textContent === "0"')))throw new Error('Release did not reset the combo immediately');
 console.log('Real mobile-emulated touch spin:' ,{combo,...await evaluate('window.touchChecks')});
 for(const language of ['zh-Hant','zh-Hans','en']){
  await evaluate(`document.querySelector('[data-language="${language}"]').click()`);
  const title=await evaluate('document.title');if(title!==(language==='en'?'zenzen wakanai':'尖尖哇嘎奈'))throw new Error('Wrong translated title');
 }
 if(exceptions.length)throw new Error('Browser exceptions: '+exceptions.join('\n'));
 console.log('Titles switch correctly; no browser exceptions.');
 await delay(6000);
 if(!(await evaluate('document.querySelector("#spin-combo").hidden')))throw new Error('Combo did not clear after settling');
 if(await evaluate('document.querySelector("#combo-count").textContent') !== '0')throw new Error('Coasting rebuilt the combo');
 console.log('Release resets the combo immediately; coasting does not rebuild it; no effect captions.');
} finally {if(ws)ws.close();browser.kill('SIGTERM');await delay(300);browser.kill('SIGKILL');await rm(profile,{recursive:true,force:true}).catch(()=>{});}
