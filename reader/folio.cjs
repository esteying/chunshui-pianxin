// Serve public/ on port 3000. Optionally set ENGINE=webkit, BROWSER_BIN,
// READER_FILE (an already-built offline copy) or ENTIRE_BOOK=1.
const assert=require('node:assert/strict');
const name=process.env.ENGINE||'chromium';
const engine=require('playwright')[name];
const url='http://127.0.0.1:3000/';
const state=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('springwater.reader.v1')));
const count=async p=>(await p.locator('#counter').textContent()).split('/').map(Number);
const tap=(p,s)=>p.locator(s).tap();
const ready=p=>p.waitForTimeout(245);
const opts={isMobile:true,hasTouch:true,viewport:{width:390,height:844},deviceScaleFactor:2};
async function page(ctx){
  const p=await ctx.newPage();
  if(process.env.READER_FILE){
    await p.route('**/*',r=>r.request().isNavigationRequest()&&r.request().url().split('#')[0]===url?
      r.fulfill({path:process.env.READER_FILE,contentType:'text/html; charset=utf-8'}):r.abort());
  }
  p.setDefaultTimeout(4500);
  return p;
}
async function see(p,loc){
  const visible=await p.evaluate(({p,c})=>{
    const row=document.querySelector('#text').children[p];
    const r=glyph(row,c||0);
    const b=document.querySelector('#leaf').getBoundingClientRect();
    return {ok:r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1,x:r.x,y:r.y};
  },loc);
  assert(visible.ok,JSON.stringify({visible,loc,page:await count(p)}));
}
async function flow(ctx){
  const p=await page(ctx);
  await p.goto(url+'#1');
  await p.evaluate(()=>window.scrollTo(0,3109));await ready(p);
  const initial=(await state(p)).last;
  assert(initial.p>3);
  await tap(p,'#nav .swapMode');await ready(p);
  await see(p,initial);
  const here=await count(p);
  assert(here[0]>1);
  await tap(p,'#folioHead .swapMode');await ready(p);
  assert.equal((await state(p)).last.p,initial.p);
  await tap(p,'#nav [data-do=settings]');await tap(p,'[data-value=pages]');await ready(p);
  assert.deepEqual(await count(p),here);
  await p.touchscreen.tap(326,345);await ready(p);
  assert.equal((await count(p))[0],here[0]+1);
  await p.touchscreen.tap(66,450);await ready(p);
  assert.deepEqual(await count(p),here);
  if(name==='chromium'){
    const session=await ctx.newCDPSession(p);
    const event=(type,x,y)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y}]:[]});
    async function swipe(x,y,dx,dy){
      await event('touchStart',x,y);
      for(let i=1;i<=7;i++)await event('touchMove',x+dx*i/7,y+dy*i/7);
      await event('touchEnd');await ready(p);
    }
    await swipe(284,428,-192,-35);assert.equal((await count(p))[0],here[0]+1);
    await swipe(83,320,162,8);assert.deepEqual(await count(p),here);
    await swipe(240,491,9,-172);assert.deepEqual(await count(p),here);
    await swipe(183,452,22,0);assert.deepEqual(await count(p),here);
  }
  await p.touchscreen.tap(201,400);
  await tap(p,'#quick [data-do=theme]');assert.equal((await state(p)).prefs.theme,'night');
  await tap(p,'#folioHead [data-do=menu]');await tap(p,'#quick [data-do=settings]');
  await tap(p,'[data-value="lake"]');await tap(p,'[data-value="sans"]');
  await tap(p,'[data-value="2.35"]');await tap(p,'[data-do=bigger]');
  await tap(p,'[data-do=close]');await ready(p);
  assert.equal((await state(p)).prefs.theme,'lake');
  // Stop in the middle of a paragraph which wraps across pages.
  await p.keyboard.press('Home');
  let loc;
  for(let n=0;n<25;n++){
    await p.keyboard.press('ArrowRight');loc=(await state(p)).last;if(loc.c>1)break;
  }
  assert(loc.c>1);await ready(p);await see(p,loc);
  const marked=await count(p);
  await tap(p,'#pin');
  assert.equal((await state(p)).marks[0].c,loc.c);
  await p.reload();await ready(p);assert.deepEqual(await count(p),marked);await see(p,loc);
  await p.setViewportSize({width:844,height:390});await ready(p);await see(p,loc);
  await p.setViewportSize({width:375,height:667});await ready(p);await see(p,loc);
  await p.setViewportSize(opts.viewport);await ready(p);await see(p,loc);
  assert.deepEqual(await count(p),marked);
  await p.touchscreen.tap(200,400);
  await tap(p,'#quick [data-do=share]');
  assert.match(await p.inputValue('#link1'),/#1$/);
  await tap(p,'[data-do=close]');
  await tap(p,'#counter');
  await p.locator('#jump').evaluate(el=>{el.value=el.max;el.dispatchEvent(new Event('input'))});
  await tap(p,'[data-do=close]');await ready(p);
  const last=await count(p);assert.equal(last[0],last[1]);
  await tap(p,'#following');await ready(p);
  assert.equal((await state(p)).last.id,2);assert.equal((await count(p))[0],1);
  await tap(p,'[data-do=backPage]');await ready(p);
  assert.equal((await state(p)).last.id,1);assert.deepEqual(await count(p),last);
  await tap(p,'[data-do=forwardPage]');await ready(p);
  assert.equal((await state(p)).last.id,2);
  await p.goBack();await ready(p);assert.deepEqual(await count(p),last);
  await tap(p,'#counter');await tap(p,'#quick [data-do=find]');
  await p.fill('#query','一包');await tap(p,'#panel .hit >> nth=0');await ready(p);
  const match=await p.evaluate(()=>{
    const b=document.querySelector('#leaf').getBoundingClientRect();
    const r=document.querySelector('#text mark').getClientRects()[0];
    return r.left>=b.left-1&&r.right<=b.right+1;
  });
  assert(match);
  await tap(p,'#counter');await tap(p,'#quick [data-do=marks]');await tap(p,'#panel .hit');
  await ready(p);assert.deepEqual(await count(p),marked);await see(p,loc);
  assert.equal(await p.locator('#pin').getAttribute('aria-pressed'),'true');
  await tap(p,'#pin');assert.equal((await state(p)).marks.length,0);
  await tap(p,'.smallBoat');await tap(p,'#start');await ready(p);assert.deepEqual(await count(p),marked);
  await tap(p,'#counter');await tap(p,'#quick [data-do=settings]');await tap(p,'[data-value=scroll]');await ready(p);
  assert.equal((await state(p)).last.p,loc.p);
  await p.reload();await ready(p);
  assert.equal((await state(p)).prefs.mode,'scroll');
  await p.close();
  console.log(name,'Passed mode switching, gestures, themes, reflow, bookmarks, jumps, chapter boundaries, search and resume');
}


// Inspect the native line boxes for every column, including the last. Verify
// each saved lead character is on screen and its predecessor is off screen.
async function inspect(ctx){
  const p=await page(ctx);
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.goto(url+'#home');
  const books=await p.locator('#index .chlink').count();
  const sample=[1,2,16,18,49,52,63,83,99,121,141,150,151,153,books];
  const all=Array.from({length:books},(_,i)=>i+1);
  for(const [w,h,size,line,font] of [[390,844,18,1.96,'serif'],[320,540,32,2.35,'sans'],[375,735,15,1.65,'serif'],[414,892,22,1.96,'sans'],[844,359,25,2.35,'serif']]){
    const ids=w===390&&process.env.ENTIRE_BOOK?all:sample;
    await p.setViewportSize({width:w,height:h});
    await p.goto(url+'#home');
    await p.evaluate(({size,line,font})=>{
      localStorage.setItem('springwater.reader.v1',JSON.stringify({prefs:{mode:'pages',size,line,font}}));
    },{size,line,font});
    await p.reload();await p.evaluate(()=>document.fonts.ready);
    const stats=await p.evaluate(ids=>{
      const $=s=>document.querySelector(s);
      let pages=0,lines=0,overshoot=0;
      for(const id of ids){
        $('#index [data-id="'+id+'"]').click();
        const total=+$('#counter').textContent.split('/')[1];
        const frame=$('#leaf').getBoundingClientRect(),rows=Array.from($('#text').children);
        const step=frame.width+parseFloat(getComputedStyle($('#chapter')).columnGap);
        const range=document.createRange();
        const populated=new Set();
        const check=(ok,what)=>{if(!ok)throw Error('Chapter '+id+': '+what)};
        check(document.documentElement.scrollWidth<=innerWidth&&document.documentElement.scrollHeight<=innerHeight+1,'viewport overflow');
        rows.forEach((r,i)=>{
          range.selectNodeContents(r);
          for(const rect of range.getClientRects()){
            const page=Math.floor((rect.left-frame.left+4)/step);
            const x=rect.left-page*step;
            const overflow=Math.max(frame.left-x,x+rect.width-frame.right,frame.top-rect.top,rect.bottom-frame.bottom);
            overshoot=Math.max(overshoot,overflow);
            check(page>=0&&page<total&&overflow<1.5,'row '+i+' page '+page+', overflow '+overflow+' at '+x+','+rect.top+' width '+rect.width);
            populated.add(page);lines++;
          }
        });
        check(populated.size===total,'blank leaf / wrong count '+populated.size+' vs '+total);
        for(let n=0;n<total;n++){
          if(n)$('#folioFoot [data-do=forwardPage]').click();
          const a=JSON.parse(localStorage.getItem('springwater.reader.v1')).last;
          check(a.id===id,'wrong chapter');
          const c=glyph(rows[a.p],a.c);
          check(c.left>=frame.left-1&&c.right<=frame.right+1,'anchor not in view '+n+' '+a.p+' '+a.c+' at '+c.left);
          if(n){
            const prev=a.c?glyph(rows[a.p],a.c-1):glyph(rows[a.p-1],rows[a.p-1].textContent.length-1);
            check(prev.right<frame.left,'missed page start '+n+' '+a.p+' '+a.c+' at '+prev.right);
          }
          pages++;
        }
      }
      return {pages,lines,overshoot};
    },ids);
    console.log(name,w,h,size,line,ids.length,'chapters',stats);
  }
  await p.close();
}
(async()=>{
  const executablePath=process.env.BROWSER_BIN||(name==='chromium'?'/usr/bin/chromium':undefined);
  const b=await engine.launch({executablePath,args:name==='chromium'?['--no-sandbox','--disable-dev-shm-usage']:[]});
  try{
    const ctx=await b.newContext(opts),errors=[];
    ctx.on('weberror',e=>errors.push(e.error().message));
    // WebKit cancels offline navigation before Playwright can serve the
    // local response. Its request router already rejects every other URL.
    if(process.env.READER_FILE&&name==='chromium')await ctx.setOffline(true);
    if(!process.env.ONLY_LAYOUT)await flow(ctx);
    if(!process.env.ONLY_FLOW)await inspect(ctx);
    assert.deepEqual(errors,[]);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)});
