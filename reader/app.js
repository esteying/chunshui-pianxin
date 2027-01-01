'use strict';
(()=>{
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const $root=document.documentElement, drawer=$('#drawer'), panel=$('#panel'), tools=$('#tools');
const data=JSON.parse($('#novel').textContent), chapters=data.chapters, vols=data.volumes;
const key='springwater.reader.v1', defaults={size:innerWidth<680?18:20,theme:'rice',font:'serif',line:1.96,width:740,day:'rice',mode:'scroll'};
let here=0, rows=[], noteTimer, queued=false, locked=false, reversed=false, panelKind='', searchTerm='', oldHash, resizeTimer;
const nchap=n=>Number.isInteger(n)&&n>=1&&n<=chapters.length;
const excerpt=(ch,p)=>ch.body[p]?.slice(0,38);
function position(ch,p){
  return {id:ch.id,p,anchor:excerpt(ch,p),before:excerpt(ch,p-1),after:excerpt(ch,p+1)};
}
// Keep the closest matching paragraph when an updated edition has moved the text.
function savedPlace(raw){
  if(!nchap(raw?.id)||!Number.isInteger(raw.p)||raw.p<0)return null;
  const ch=chapters[raw.id-1];
  let p=Math.min(raw.p,ch.body.length-1);
  if(typeof raw.anchor==='string'&&raw.anchor&&
     (excerpt(ch,p)!==raw.anchor||(raw.before&&excerpt(ch,p-1)!==raw.before)||(raw.after&&excerpt(ch,p+1)!==raw.after))){
    let best=0,dist=Infinity;
    for(let i=0;i<ch.body.length;i++){
      const matched=excerpt(ch,i)===raw.anchor;
      // A very short quote can recur. Use the two surrounding lines as a tie-breaker.
      const neighbors=Number(!!raw.before&&excerpt(ch,i-1)===raw.before)+Number(!!raw.after&&excerpt(ch,i+1)===raw.after);
      const score=(matched?(raw.anchor.length>=9?4:1.5):0)+neighbors;
      const delta=Math.abs(i-raw.p);
      if((matched||neighbors===2||(neighbors===1&&delta<=15))&&(score>best||(score===best&&delta<dist))){
        p=i;dist=delta;best=score;
      }
    }
  }
  const c=Number.isInteger(raw.c)?Math.min(ch.body[p].length-1,Math.max(0,raw.c)):0;
  const f=Number.isFinite(raw.f)?Math.max(0,Math.min(.99,raw.f)):undefined;
  return {...position(ch,p),c,f,top:raw.top===true,bottom:raw.bottom===true};
}
const mergeMarks=marks=>{
  const seen=new Set();
  return marks.map(savedPlace).filter(b=>{
    if(!b)return false;
    const k=b.id+'-'+b.p+'-'+b.c;
    if(seen.has(k))return false;
    seen.add(k);return true;
  });
};
let memory=false;
const pref={...defaults},state={last:null,marks:[],prefs:pref};
try {
  const saved=JSON.parse(localStorage.getItem(key));
  if(saved){
    state.last=savedPlace(saved.last);
    if(Array.isArray(saved.marks))state.marks=mergeMarks(saved.marks);
    const ok={mode:['scroll','pages'],day:['white','rice','lake'],theme:['white','rice','lake','night'],font:['serif','sans'],line:[1.65,1.96,2.35],width:[614,740,900]};
    const p=saved.prefs||{};
    for(const k in ok)if(ok[k].includes(p[k]))pref[k]=p[k];
    if(Number.isInteger(p.size)&&p.size>=15&&p.size<=32)pref.size=p.size;
  }
  localStorage.setItem(key,JSON.stringify(state));
}catch(e){memory=true}
const escape=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const icon=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>';
const btn=(cmd,txt,ico,kind='',label=true)=>'<button type="button" class="'+kind+'" data-do="'+cmd+'" aria-label="'+txt+'" title="'+txt+'">'+(ico?icon(ico):'')+(label?'<span>'+txt+'</span>':'')+'</button>';
const current=()=>chapters[here-1];
const paged=()=>!!here&&pref.mode==='pages';
const folio=new Folio(()=>paged()&&!drawer.open,turnPage,()=>open('menu'));
const save=()=>{try{localStorage.setItem(key,JSON.stringify(state))}catch(e){memory=true}};
function silence(){clearTimeout(noteTimer);$('#notice').style.opacity=0}
function toast(t,ms=1900){silence();$('#notice').textContent=t;$('#notice').style.opacity=1;noteTimer=setTimeout(silence,ms)}
function apply(){
  const root=$root.style;
  $root.dataset.theme=pref.theme;
  root.setProperty('--size',pref.size+'px');root.setProperty('--line',pref.line);
  root.setProperty('--measure',pref.width+'px');root.setProperty('--reading','var(--'+pref.font+')');
  $('meta[name=theme-color]').content=getComputedStyle($root).getPropertyValue('--bg').trim();
}
function bar(){
  const dark=pref.theme==='night';
  $root.toggleAttribute('data-folio',paged());
  $('#running').innerHTML=here?current().label+'<span>　'+escape(current().title)+'</span>':'';
  $('#running').setAttribute('aria-label',here?$('#running').textContent+'，打开目录':'目录');
  $('#running').hidden=!here;
  $('#nav').innerHTML=(here?'<button type="button" class="swapMode" data-do="mode" aria-label="切换到左右翻页" title="切换到左右翻页">'+icon('book')+'<span>翻页</span></button>':'')+
    btn('toc','目录','toc')+btn('marks','书签','bookmark')+btn('find','搜索','search')+
    (here?btn('settings','排版','gear'):btn('share','分享','share'))+btn('theme',dark?'日间模式':'夜间模式',dark?'sun':'moon','daynight',false);
}
const chan=(id,s,last)=>'<button class="chlink'+(last===id?' active" aria-current="location':'')+'" data-id="'+id+'"><small>'+chapters[id-1].label+'</small>'+escape(s)+(last===id?'<i>在读</i>':'')+'</button>';
function volTitle(v){return '<h3>'+icon('flower')+'<span>'+v.label+'</span>'+v.name+'</h3>'}
function directory(list=false,only=null){
  const sorted=reversed&&!list?[...chapters].reverse():chapters;
  let out='',prev=null;
  sorted.forEach(c=>{
    if(only!==null&&c.v!==only)return;
    if(prev!==c.v){
      if(prev!==null)out+='</div></section>';
      out+='<section class="volume">'+(only===null?volTitle(vols[c.v]):'')+'<div class="'+(list?'links':'tocgrid')+'">';
      prev=c.v;
    }
    out+=chan(c.id,c.title,here||state.last?.id);
  });
  return out+'</div></section>';
}
function front(){
  here=0;rows=[];folio.reset();delete $root.dataset.reader;bar();
  $('#home').hidden=false;$('#reading').hidden=true;document.title=data.title+' · 回风书舍';
  $('#start').innerHTML=(state.last?'继续阅读':'开始阅读')+icon('next');
  const ch=chapters[state.last?.id-1];
  $('#last').textContent=ch?'读至 '+ch.label+' · '+ch.title:'';
  $('#stats').innerHTML='<span class="stamp">'+(data.complete?'完结':'连载')+'</span>'+chapters.length+' 章　'+(data.words/10000).toFixed(1)+' 万字';
  $('#order').innerHTML=icon('sort')+'<span class="orderTxt">'+(reversed?'倒序':'正序')+'</span>';
  $('#order').classList.toggle('desc',reversed);$('#order').setAttribute('aria-label',reversed?'切换为正序':'切换为倒序');
  $('#index').innerHTML=directory();
}
function showChapter(id){
  here=id;$root.dataset.reader='true';bar();
  $('#home').hidden=true;$('#reading').hidden=false;
  const ch=current(),v=vols[ch.v],end=id===chapters.length;
  document.title=ch.label+' '+ch.title+' · '+data.title;
  $('#chHead').innerHTML='<p>'+v.label+'　'+v.name+'　·　'+ch.label+'</p><h2>'+escape(ch.title)+'</h2><small>'+ch.words.toLocaleString('zh-CN')+' 字　/　约 '+Math.ceil(ch.words/480)+' 分钟</small>';
  $('#text').innerHTML=ch.body.map((p,i)=>'<p data-p="'+i+'"'+(p==='＊'?' class="break" role="separator"':'')+'>'+escape(p)+'</p>').join('');
  rows=[...$('#text').children];markRows();
  const cNext=chapters[id];
  $('#ending').innerHTML=end?(data.complete?'全书完':'连载中'):cNext.v!==ch.v?(cNext.id===data.after?'正文完':v.label+'完'):icon('flower');
  $('#folioTitle').textContent=ch.label+'　'+ch.title;
  $('#colophon').innerHTML=$('#ending').innerHTML;
  $('#following').textContent=cNext?'下一章　'+cNext.title:'全书完 · 回到书页';
  $('#bottom').innerHTML=(id>1?btn('prev','上一章','prev'):btn('home','卷首','prev'))+btn('toc','目录','toc')+(end?btn('home','回到书页','book'):'<button data-do="next">下一章'+icon('next')+'</button>');
  $('#tailnote').textContent=cNext?'下一章　'+cNext.title:(data.complete?'《'+data.title+'》　完结':'下次打开，可接着读更新的章节。');
}
const y0=()=>$('#header').offsetHeight+14;
const maxScroll=()=>Math.max(0,document.documentElement.scrollHeight-innerHeight);
function place(){
  if(!here)return null;
  if(paged()){
    const a=folio.anchor;
    return a?{...position(current(),a.p),c:a.c,top:!!a.top}:null;
  }
  const y=y0();
  let l=0,r=rows.length-1;
  while(l<r){const m=(l+r)>>1;if(rows[m].getBoundingClientRect().bottom<y)l=m+1;else r=m}
  const rect=rows[l].getBoundingClientRect();
  const c=rect.top<y?firstOffset(rows[l],r=>r.bottom>y):0;
  return {...position(current(),l),c,f:Math.min(.99,Math.max(0,(y-rect.top)/rect.height)),top:scrollY<12,bottom:scrollY>=maxScroll()-4};
}
function restore(loc){
  if(paged()){
    scrollTo(0,0);folio.layout(rows,loc);return;
  }
  if(folio.count)folio.reset();
  if(!loc||loc.top||!rows[loc.p])return scrollTo(0,0);
  if(loc.bottom)return scrollTo(0,maxScroll());
  const rect=rows[loc.p].getBoundingClientRect();
  const line=loc.c&&!Number.isFinite(loc.f)?glyph(rows[loc.p],loc.c).top:rect.top+rect.height*(loc.f||0);
  scrollBy(0,line-y0());
}
function progress(){
  if(!here)return;
  if(paged()){
    const {index,count,last}=folio;
    $('#counter').textContent=(index+1)+' / '+count;
    $('#counter').setAttribute('aria-label','本章第 '+(index+1)+' 页，共 '+count+' 页。打开阅读菜单');
    $('#pageTrack b').style.transform='scaleX('+((index+1)/count)+')';
    $('#pageTrack').hidden=last;$('#following').hidden=!last;
    const pin=$('#pin'),pinned=markIndex()!==-1;
    pin.setAttribute('aria-pressed',pinned);
    pin.title=pinned?'移除本页书签':'在本页加书签';
    pin.setAttribute('aria-label',pin.title);
    return;
  }
  $('#meter').style.transform='scaleX('+Math.min(1,Math.max(0,scrollY/Math.max(1,maxScroll())))+')';
  $('#gotoTop').hidden=scrollY<innerHeight;
}
function turnPage(delta){
  if(!paged()||drawer.open||!folio.count)return;
  silence();
  if(folio.resized)restore(place());
  const next=folio.index+delta;
  if(next>=0&&next<folio.count){
    folio.show(next);progress();remember();
  }else if(nchap(here+delta)){
    route(here+delta,delta<0?{id:here-1,p:0,bottom:true}:null);
  }else{
    const a=folio.anchor;folio.show(folio.index);folio.anchor=a;
    toast(delta<0?'已经是第一页了':'全书完　·　谢谢你读到这里');
  }
}
let saveTimer;
function remember(defer=false){
  if(!here||locked||drawer.open)return;
  state.last=place();
  if(defer===true){
    if(!saveTimer)saveTimer=setTimeout(()=>{saveTimer=0;save()},100);
  }else{clearTimeout(saveTimer);saveTimer=0;save()}
}
addEventListener('scroll',()=>{
  if(queued||!here||locked||drawer.open||paged())return;
  queued=true;requestAnimationFrame(()=>{queued=false;if(!paged()){progress();remember(true)}});
},{passive:true});
addEventListener('pagehide',remember);
document.addEventListener('visibilitychange',()=>{if(document.hidden)remember()});
function resized(){
  clearTimeout(resizeTimer);
  if(!here||locked)return;
  const loc=state.last;
  resizeTimer=setTimeout(()=>{
    if(here!==loc?.id||(!paged()&&drawer.open))return;
    restore(paged()?place():loc);progress();remember();
    if(drawer.open&&panelKind==='menu')pageMenu();
  },90);
}
addEventListener('resize',resized);
if('ResizeObserver'in window)new ResizeObserver(()=>{if(paged()&&folio.resized)resized()}).observe($('#leaf'));
document.fonts?.addEventListener('loadingdone',()=>{if(paged())resized()});
function markRows(){
  const marked=new Set(state.marks.filter(m=>m.id===here).map(m=>m.p));
  rows.forEach((p,i)=>p.classList.toggle('flagged',marked.has(i)));
}
function emphasize(p,term){
  if(!term)return escape(p);
  return p.split(term).map(escape).join('<mark>'+escape(term)+'</mark>');
}
function display(id,loc,term){
  if(drawer.open)drawer.close();
  silence();clearTimeout(resizeTimer);locked=true;
  if(nchap(id)){
    showChapter(id);
    if(term&&rows[loc.p]){
      const s=rows[loc.p].textContent;
      rows[loc.p].innerHTML=emphasize(s,term);
      loc.c=Math.max(0,s.indexOf(term));
    }
    restore(loc);progress();
  }else{
    front();scrollTo(0,loc?.y||0);
  }
  locked=false;remember();
}
function route(id,loc=null,term=null){
  if(drawer.open)drawer.close();
  remember();
  const hash=id?'#'+id:'#home';
  try{
    history.replaceState(here?place():{y:scrollY},'',location.href);
    if(id!==here)history.pushState(loc,'',hash);
    else history.replaceState(loc,'',hash);
  }catch(e){}
  oldHash=hash;display(id,loc,term);
}
function fromUrl(initial=false){
  oldHash=location.hash;
  const id=Number(location.hash.slice(1));
  const loc=initial&&state.last?.id===id?state.last:(nchap(id)?savedPlace(history.state):history.state);
  display(id,nchap(id)&&loc?.id!==id?null:loc);
}
if('scrollRestoration'in history)history.scrollRestoration='manual';
addEventListener('popstate',()=>fromUrl());
addEventListener('hashchange',()=>{if(location.hash!==oldHash)fromUrl()});
function pageMenu(){
  const {index,count}=folio;
  const prev=here>1?btn('prev','上一章'):btn('home','回书页');
  const next=here<chapters.length?btn('next','下一章'):btn('home','回书页');
  panel.innerHTML='<div class="menuLine"><span>本章进度</span><output for="jump" id="jumpLabel"></output></div>'+
    '<div id="skip">'+prev+'<input type="range" aria-label="跳转到本章页码" id="jump" min="1" max="'+count+'" value="'+(index+1)+'">'+next+'</div>'+
    '<div id="quick">'+btn('toc','目录','toc')+btn('marks','书签','bookmark')+btn('find','搜索','search')+btn('settings','排版','gear')+
    btn('theme',pref.theme==='night'?'日间':'夜间',pref.theme==='night'?'sun':'moon')+btn('share','分享','share')+'</div>';
  const slider=$('#jump');
  const label=()=>{
    $('#jumpLabel').textContent=slider.value+' / '+count+' 页';
    slider.setAttribute('aria-valuetext',$('#jumpLabel').textContent);
  };
  label();
  slider.oninput=()=>{
    clearTimeout(resizeTimer);
    folio.show(+slider.value-1,false);progress();label();
    state.last=place();save();
  };
}
function open(kind){
  silence();
  if(!drawer.open)remember();
  panelKind=kind;drawer.dataset.kind=kind;
  $('#dialogTitle').textContent={menu:$('#folioTitle').textContent,toc:'章节目录',find:'搜索全书',marks:'我的书签',settings:'阅读排版',share:'分享《'+data.title+'》'}[kind];
  panel.replaceChildren();tools.replaceChildren();
  if(kind==='toc'){
    const nv=here?current().v:chapters[(state.last?.id||1)-1].v;
    function fill(v,auto){panel.innerHTML=directory(true,v);panel.scrollTop=0;if(auto&&panel.querySelector('.active'))panel.scrollTop=Math.max(0,panel.querySelector('.active').offsetTop-panel.offsetTop-110)}
    if(vols.length>1){
      tools.innerHTML='<select class="field" aria-label="选择分卷"><option value="-1">全部章节</option>'+vols.map((v,i)=>'<option value="'+i+'">'+v.label+'　'+v.name+'</option>').join('')+'</select>';
      tools.firstChild.value=nv;
      tools.firstChild.onchange=e=>{const v=+e.target.value;fill(v<0?null:v,false)};
    }
    fill(vols.length===1?null:nv,false);
  }else if(kind==='menu')pageMenu();
  else if(kind==='marks')bookmarks();
  else if(kind==='share')shareLinks();
  else if(kind==='find'){
    tools.innerHTML='<input class="field" id="query" maxlength="80" type="search" placeholder="输入人物、招式或原句" aria-label="搜索关键词" autocomplete="off"><div id="searchcount" role="status"></div>';
    const q=$('#query');q.value=searchTerm;q.oninput=()=>search(q.value);search(searchTerm);
  }else settings();
  if(!drawer.open)drawer.showModal();
  panel.scrollTop=0;
  if(kind==='find'){$('#query').focus();$('#query').select()}
  if(kind==='toc'&&panel.querySelector('.active'))panel.scrollTop=Math.max(0,panel.querySelector('.active').offsetTop-panel.offsetTop-110);
}
function shareLinks(){
  const base=$('link[rel="canonical"]').href;
  const entries=here?[here,0]:[0,1];
  const links=entries.map(id=>{
    const c=chapters[id-1],url=base+(c?'#'+id:'');
    const label=c?c.label+'　'+c.title:'全书首页';
    return '<div class="share"><label for="link'+id+'">'+escape(label)+'</label><div><input id="link'+id+'" class="field" readonly value="'+escape(url)+'"><button data-copy="'+id+'" aria-label="复制'+escape(label)+'链接">复制</button></div></div>';
  });
  panel.innerHTML=links.join('')+'<p class="tip" id="copyMessage" role="status">公开链接只包含书页或章节，不含个人进度和书签。</p>';
  panel.querySelectorAll('input').forEach(input=>input.onclick=()=>input.select());
}
async function copyLink(id){
  const field=$('#link'+id),status=$('#copyMessage');
  try {
    await navigator.clipboard.writeText(field.value);
    status.textContent='已复制'+(id==='0'?'全书':'章节')+'链接';
  } catch(e) {
    field.focus();field.select();
    status.textContent='已选中网址，请长按或按复制快捷键。';
  }
}
function search(value){
  searchTerm=value.trim();const t=searchTerm;
  panel.innerHTML='';panel.scrollTop=0;
  const label=$('#searchcount');label.textContent='';
  if(!t){panel.innerHTML='<p class="tip">可搜索章节名或正文，点击结果直达原文。</p>';return}
  const hits=[];
  for(const ch of chapters){
    if(ch.title.includes(t))hits.push([ch,0,'〔'+ch.title+'〕']);
    ch.body.forEach((s,i)=>{const pos=s.indexOf(t);if(pos<0)return;
      let from=Math.max(0,pos-20),to=Math.min(s.length,pos+t.length+40);
      hits.push([ch,i,(from?'…':'')+s.slice(from,to)+(to<s.length?'…':'')]);
    });
  }
  let count=0;
  label.textContent=hits.length?'找到 '+hits.length+' 条结果':'没有找到相关内容';
  function more(){
    panel.querySelector('.more')?.remove();
    const output=hits.slice(count,count+40).map(([ch,p,s])=>'<div class="result"><button class="hit" data-id="'+ch.id+'" data-p="'+p+'" data-hit="1"><small>'+ch.label+'　'+escape(ch.title)+'</small>'+emphasize(s,t)+'</button></div>').join('');
    count+=40;
    panel.insertAdjacentHTML('beforeend',output+(count<hits.length?'<button class="full more">更多结果</button>':''));
    if(count<hits.length)panel.lastChild.onclick=more;
  }
  more();
}
function markIndex(){
  return state.marks.findIndex(b=>b.id===here&&(paged()?folio.locate(b)===folio.index:state.last?.p===b.p));
}
function bookmarks(){
  const loc=state.last,found=markIndex();
  tools.innerHTML=here?'<button class="full" data-do="togglemark">'+icon('bookmark')+(found>=0?'移除此处书签':paged()?'在本页加书签':'在当前段落加书签')+'</button>':'';
  const hint=memory?'此浏览器无法保存进度，请在离开前导出。':'进度和书签仅保存在当前浏览器。';
  tools.innerHTML+='<div class="exports"><button data-do="export"'+(!loc&&!state.marks.length?' disabled':'')+'>导出进度</button><button data-do="import">导入进度</button></div><input id="loadProgress" type="file" accept=".json,application/json" hidden><p class="tip" role="status" id="ioMessage">'+hint+'<br>导入会合并书签，并打开保存的阅读位置。</p>';
  $('#loadProgress').onchange=loadProgress;
  panel.innerHTML=(!state.marks.length?'<p class="tip">暂无书签</p>':'')+state.marks.map((b,i)=>{
    const ch=chapters[b.id-1],s=ch.body[b.p];
    const begin=b.c||0;
    return '<div class="result"><button class="hit" data-id="'+b.id+'" data-p="'+b.p+'" data-mark="'+i+'"><small>'+ch.label+'　'+escape(ch.title)+'</small>'+(begin?'…':'')+escape(s.slice(begin,begin+52))+(s.length>begin+52?'…':'')+'</button><button class="delete" data-del="'+i+'" aria-label="删除书签 '+(i+1)+'">删除</button></div>'
  }).join('');
}
function exportProgress(){
  const file=new Blob([JSON.stringify({book:key,last:state.last,marks:state.marks})],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(file);
  a.download=data.title+'-阅读进度.json';document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
async function loadProgress(e){
  const input=e.target,file=input.files[0];
  if(!file)return;
  input.value='';
  try{
    if(file.size>12*1024*1024)throw Error();
    const raw=JSON.parse(await file.text());
    if(raw.book!==key||!Array.isArray(raw.marks)||raw.marks.length>30000)throw Error();
    if(!drawer.open||panelKind!=='marks')return;
    const loc=savedPlace(raw.last);
    if((raw.last&&!loc)||raw.marks.some(b=>!nchap(b?.id)||!Number.isInteger(b.p)||b.p<0)){
      $('#ioMessage').textContent='进度中有本版未收录的章节，请使用更新的书稿。';return;
    }
    if(!loc&&!raw.marks.length)throw Error();
    state.marks=mergeMarks([...raw.marks,...state.marks]);
    if(loc)route(loc.id,loc);
    else {drawer.close();markRows()}
    save();toast('已导入进度，共有 '+state.marks.length+' 个书签');
  }catch(e){
    if($('#ioMessage'))$('#ioMessage').textContent='此文件无法读取。请选用《'+data.title+'》导出的进度文件。';
  }
}
function settings(){
  const opt=(name,p,pairs)=>'<div class="option">'+name+'<div>'+pairs.map(([v,s,style])=>'<button class="opt'+(style?' color':'')+'" data-opt="'+p+'" data-value="'+v+'" aria-pressed="'+(pref[p]===v)+'" '+(style?'style="'+style+'"':'')+'>'+s+'</button>').join('')+'</div></div>';
  panel.innerHTML=opt('读法','mode',[['scroll','上下滚动'],['pages','左右翻页']]).replace('class="option"','class="option modeOpt"')+
    opt('纸色','theme',[['white','素白','background:#fff;color:#333'],['rice','米黄','background:#f6efdf;color:#403e32'],['lake','青瓷','background:#dfede3;color:#305247'],['night','夜色','background:#202726;color:#eee7d7']])+
    '<div class="option">字号<div><button class="opt" data-do="smaller" aria-label="减小字号" '+(pref.size<=15?'disabled':'')+'>小</button><span>'+pref.size+' px</span><button class="opt" data-do="bigger" aria-label="增大字号" '+(pref.size>=32?'disabled':'')+'>大</button></div></div>'+
    opt('字体','font',[['serif','宋体'],['sans','黑体']])+opt('行距','line',[[1.65,'紧凑'],[1.96,'适中'],[2.35,'宽松']])+
    (innerWidth>715?opt('版心','width',[[614,'窄'],[740,'中'],[900,'宽']]):'')+
    '<button class="full" data-do="reset">恢复默认排版</button><p class="tip">'+(paged()?'左右滑动或点两侧翻页，点中间打开菜单。':'上下滚动阅读。使用键盘 ← → 切换章节。')+'</p>';
}
function configure(change){
  clearTimeout(resizeTimer);
  const loc=drawer.open?state.last:place();
  const wasPaged=paged();
  Object.assign(pref,change);if(pref.theme!=='night')pref.day=pref.theme;
  apply();bar();
  if(here){restore(loc);progress();state.last=place()}
  save();
  if(drawer.open&&panelKind==='settings')settings();
  if(drawer.open&&panelKind==='menu')drawer.close();
  if(wasPaged!==paged()){
    if(drawer.open)drawer.close();
    if(paged())toast('左右滑动或点两侧翻页，点中间打开菜单',3500);
    else silence();
  }
}
drawer.addEventListener('click',e=>{
  const r=drawer.getBoundingClientRect();
  if(e.target===drawer&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))drawer.close();
});
drawer.onclose=()=>{if(here){progress();remember()}};
document.addEventListener('click',e=>{
  const el=e.target.closest('button');if(!el)return;
  const d=el.dataset;
  if(d.copy!==undefined){copyLink(d.copy);return}
  if(d.id){
    const id=+d.id;
    let loc=d.mark!==undefined?state.marks[+d.mark]:d.p!==undefined?{id,p:+d.p}:null;
    if(!loc&&state.last?.id===id&&here!==id)loc=state.last;
    route(id,loc,d.hit?searchTerm:null);return;
  }
  if(d.opt){configure({[d.opt]:['line','width'].includes(d.opt)?Number(d.value):d.value});return}
  if(d.del!==undefined){state.marks.splice(+d.del,1);save();markRows();bookmarks();return}
  switch(d.do){
    case 'home':if(here)route(0);else scrollTo(0,0);break;
    case 'list':$('#catalogue').scrollIntoView();break;
    case 'resume':route(state.last?.id||1,state.last);break;
    case 'order':reversed=!reversed;front();break;
    case 'mode':configure({mode:paged()?'scroll':'pages'});break;
    case 'backPage':turnPage(-1);break;
    case 'forwardPage':turnPage(1);break;
    case 'advance':route(here<chapters.length?here+1:0);break;
    case 'export':exportProgress();break;
    case 'import':$('#loadProgress').click();break;
    case 'up':scrollTo(0,0);break;
    case 'theme':configure({theme:pref.theme==='night'?pref.day:'night'});break;
    case 'prev':if(here>1)route(here-1);break;
    case 'next':if(here<chapters.length)route(here+1);break;
    case 'menu':case 'toc':case 'find':case 'marks':case 'settings':case 'share':open(d.do);break;
    case 'close':drawer.close();break;
    case 'smaller':configure({size:Math.max(15,pref.size-1)});break;
    case 'bigger':configure({size:Math.min(32,pref.size+1)});break;
    case 'reset':configure({...defaults,mode:pref.mode});break;
    case 'pin':case 'togglemark':{
      const loc=state.last,i=markIndex();
      if(i<0)state.marks.unshift({...position(current(),loc.p),c:loc.c||0,top:loc.top});else state.marks.splice(i,1);
      save();markRows();progress();drawer.close();toast(i<0?'已加入书签':'已移除书签');break;
    }
  }
});
addEventListener('keydown',e=>{
  if(drawer.open||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
  if(e.key==='/'){e.preventDefault();open('find')}
  if(!here)return;
  if(paged()){
    const key=e.key;
    if(key===' '&&e.target.closest('button'))return;
    if(['PageDown','ArrowRight',' ','PageUp','ArrowLeft','Home','End'].includes(key)){
      e.preventDefault();
      if(key==='Home'||key==='End'){
        clearTimeout(resizeTimer);silence();folio.show(key==='Home'?0:folio.count-1,false);progress();remember();
      }else turnPage((key==='PageUp'||key==='ArrowLeft')?-1:1);
    }
    return;
  }
  if(e.key==='ArrowLeft'&&here>1)route(here-1);
  if(e.key==='ArrowRight'&&here<chapters.length)route(here+1);
});
apply();fromUrl(true);
})();
