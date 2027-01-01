const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const errors=[];
  for(const width of [1300,390]){
    let p=await b.newPage({viewport:{width,height:830}});
    p.setDefaultTimeout(4000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto('http://127.0.0.1:3000/');
    const act=async s=>p.locator(s).click();
    const state=async()=>p.evaluate(()=>JSON.parse(localStorage.getItem('springwater.reader.v1')));
    const next=async()=>p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(ok,140)))));
    const n=await p.locator('#index .chlink').count();
    const shareUrl=await p.locator('link[rel="canonical"]').getAttribute('href');
    await act('#nav [data-do=share]');
    assert.equal(await p.inputValue('#link0'),shareUrl);
    assert.equal(await p.inputValue('#link1'),shareUrl+'#1');
    await act('[data-do=close]');
    await act('#start');
    assert.match(await p.locator('#text').innerText(),/游春山头一回/);
    await p.evaluate(()=>window.scrollTo(0,2876));await next();
    const here=(await state()).last;
    assert(here.p>1);
    await act('#nav [data-do=marks]');await act('[data-do=togglemark]');
    assert.equal((await state()).marks[0].p,here.p);
    await act('[data-do=settings]');await act('[data-do=bigger]');await act('[data-value="2.35"]');await act('[data-value="sans"]');await act('[data-do=close]');
    await next();assert.equal(here.p,(await state()).last.p);
    await p.reload();await next();
    assert.equal((await state()).last.p,here.p);
    await act('#nav [data-do=find]');await p.fill('#query','鸡汤');await act('#panel .hit >> nth=0');
    assert(await p.locator('#text mark').count()>=1);
    await act('#nav [data-do=marks]');await act('#panel .hit');await next();
    assert.equal((await state()).last.p,here.p);
    await act('#nav [data-do=theme]');assert.equal((await state()).prefs.theme,'night');
    await act('#nav [data-do=toc]');await act('#panel [data-id="2"]');
    assert.match(await p.title(),/菩萨的手/);
    await p.keyboard.press('ArrowRight');assert.match(await p.title(),/好个面善/);
    await p.goBack();await next();assert.match(await p.title(),/菩萨的手/);
    await act('#brand');await act('#start');await next();
    assert.equal((await state()).last.id,2);
    await act('[data-do=prev]');assert.match(await p.title(),/一炷香/);
    await act('#brand');await act('#order');assert.equal(await p.locator('#index .chlink').first().getAttribute('data-id'),String(n));
    if(n>15){
      await act('#nav [data-do=toc]');await p.selectOption('#tools select',{value:'-1'});await act('#panel [data-id="'+n+'"]');
      assert.equal((await state()).last.id,n);
      await act('#shareChapter');
      assert.equal(await p.inputValue('#link'+n),shareUrl+'#'+n);
      assert.equal(await p.inputValue('#link0'),shareUrl);
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
        writeText:async text=>{window.copied=text}
      }}));
      await act('[data-copy="'+n+'"]');
      assert.equal(await p.evaluate(()=>window.copied),shareUrl+'#'+n);
      await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}));
      await act('[data-copy="0"]');
      assert.match(await p.locator('#copyMessage').innerText(),/选中/);
      await act('[data-do=close]');
      await act('#nav [data-do=marks]');await act('#panel [data-del]');assert.equal((await state()).marks.length,0);
    }
    console.log('reader verified',width,n,'chapters');await p.close();
  }
  const p=await b.newPage();
  await p.goto('http://127.0.0.1:3000/');
  for(const w of [320,360,375,390,410,430,540,600,620,625,720,755,890,980,1040,1250,1536]){
    await p.setViewportSize({width:w,height:780});
    const width=await p.evaluate(()=>document.documentElement.scrollWidth);
    assert.equal(width,w);
  }
  assert.deepEqual(errors,[]);console.log('all widths OK');await b.close()
})().catch(e=>{console.error(e);process.exit(1)});
