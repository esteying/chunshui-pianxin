// Typeset the portrait cover for library thumbnails using the same art as the reader.
const { chromium }=require('playwright');
const fs=require('node:fs/promises');
const path=require('node:path');
const asset=async file=>(await fs.readFile(path.join(__dirname,file))).toString('base64');
const out=path.join(__dirname,'..','out');
(async()=>{
  await fs.mkdir(out,{recursive:true});
  const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
  <style>
  @font-face{font-family:brush;src:url(data:font/woff;base64,${await asset('title.woff')})}
  *{box-sizing:border-box}
  body{margin:0;width:1200px;height:1740px;background:#f6e7d1;color:#183b34;isolation:isolate;text-align:center;position:relative}
  img{width:100%;height:1320px;position:absolute;bottom:0;left:0;object-fit:cover;object-position:84% center;z-index:-2;mask-image:linear-gradient(180deg,transparent,#000 15%)}
  .rim{position:absolute;inset:23px;border:2px solid #8e613754;box-shadow:inset 0 0 0 5px #f4e7d2aa,inset 0 0 0 7px #8e61372e}
  .colophon{padding-top:115px;display:flex;align-items:center;justify-content:center;gap:35px;color:#883b2b;font:600 30px/1.4 "Noto Serif CJK SC";letter-spacing:.4em}
  .colophon:before,.colophon:after{content:'';display:block;height:1px;background:#9c4938aa;width:122px}
  h1{font:400 229px/1.23 brush;letter-spacing:.025em;margin:54px 0 0}
  .seal{display:block;position:absolute;top:452px;right:125px;color:#f6e7d1;background:#a63526;font:41px/1.03 brush;padding:6px;border:3px solid #f6e7d1;outline:4px solid #a63526;border-radius:6px;transform:rotate(-4deg)}
  </style><body><img alt="" src="data:image/webp;base64,${await asset('lake.webp')}">
  <div class="colophon">古风百合 · 江湖长篇</div><h1>春水偏心</h1>
  <span class="seal">回风<br>书舍</span><div class="rim"></div></body></html>`;
  const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  try{
    const p=await b.newPage({viewport:{width:1200,height:1740}});
    await p.setContent(html);await p.evaluate(()=>document.fonts.ready);
    await p.screenshot({path:path.join(out,'cover.jpg'),type:'jpeg',quality:95});
    await p.setViewportSize({width:480,height:696});
    await p.addStyleTag({content:'body{zoom:.4}'});
    await p.screenshot({path:path.join(out,'cover-proof.png')});
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)});
