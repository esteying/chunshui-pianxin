// Run from the project root after build.py, with public/ served at localhost:3000.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const offline='https://offline-reader.test/';
const key='springwater.reader.v1';
const state=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const click=(p,s)=>p.locator(s).click();
const mark=p=>click(p,'#nav [data-do=marks]');
async function settle(p){await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(done,175)))))}
async function load(p,content){
  await p.setInputFiles('#loadProgress',{name:'progress.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(content))});
  await settle(p);
}
async function test(b){
  const ctx=await b.newContext({viewport:{width:1300,height:880},acceptDownloads:true});
  const p=await ctx.newPage();
  const errors=[];
  ctx.on('weberror',e=>errors.push(e.error().message));
  ctx.setDefaultTimeout(4500);
  await p.goto('http://127.0.0.1:3000/#12');
  await p.evaluate(()=>scrollTo(0,2080));
  await settle(p);
  const loc=(await state(p)).last;
  assert(loc.p>4&&loc.anchor);
  await mark(p);
  await click(p,'[data-do=togglemark]');
  await mark(p);
  const download=p.waitForEvent('download');
  await click(p,'[data-do=export]');
  const raw=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));
  assert.equal(raw.last.id,loc.id);
  assert.equal(raw.marks[0].p,loc.p);
  assert.equal(raw.marks[0].anchor,loc.anchor);
  assert(raw.marks[0].before&&raw.marks[0].after);
  assert.equal(raw.book,key);
  await p.close();
  const f=await ctx.newPage();
  await f.setViewportSize({width:375,height:810});
  await ctx.setOffline(true);
  // Feed the single-file build to a new browser origin with the network disabled.
  await f.route(offline,r=>r.fulfill({path:'public/index.html',contentType:'text/html; charset=UTF-8'}));
  const network=[];
  f.on('request',r=>{if(/^https?:/.test(r.url())&&!r.isNavigationRequest())network.push(r.url())});
  await f.goto(offline+'#1');
  await mark(f);await click(f,'[data-do=togglemark]');
  await mark(f);
  await load(f,{book:'different',marks:[]});
  assert.match(await f.locator('#ioMessage').innerText(),/无法读取/);
  assert.equal((await state(f)).marks.length,1);
  // A revision moved the target paragraph. The saved excerpt should resolve it.
  raw.last.p-=3;raw.marks[0].p-=3;
  raw.marks[0].anchor='旧版本的一处异文。';
  await load(f,raw);
  const imported=await state(f);
  assert.equal(imported.last.id,loc.id);assert.equal(imported.last.p,loc.p);
  assert.equal(imported.marks.length,2);
  assert.equal(imported.marks[0].p,loc.p);
  assert.equal(imported.marks[0].anchor,loc.anchor);
  await mark(f);await load(f,raw);
  assert.equal((await state(f)).marks.length,2);
  await f.reload();await settle(f);
  assert.equal((await state(f)).last.p,loc.p);
  await f.setViewportSize({width:798,height:335});await settle(f);
  await mark(f);
  await click(f,'#panel [data-id="1"]');await settle(f);
  assert.match(await f.title(),/一炷香/);
  assert.equal(network.length,0);
  assert.deepEqual(errors,[]);
  console.log('Verified desktop export, mobile offline merge/resume, invalid input, moved paragraph, landscape view and zero external requests');
}
(async()=>{
  const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  try{await test(b)}finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)});
