'use strict';
// Offsets refer to the edition text, not the DOM. Search highlights can split
// a paragraph into several nodes without changing its place in the book.
function glyph(row,offset){
  const it=document.createTreeWalker(row,NodeFilter.SHOW_TEXT);
  const r=document.createRange();
  let i=Math.min(Math.max(offset,0),row.textContent.length-1),node;
  while((node=it.nextNode())){
    if(i<node.length){
      r.setStart(node,i);r.setEnd(node,i+1);
      return r.getBoundingClientRect();
    }
    i-=node.length;
  }
  return row.getBoundingClientRect();
}
function firstOffset(row,test){
  let lo=0,hi=row.textContent.length-1;
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(test(glyph(row,mid)))hi=mid;else lo=mid+1;
  }
  return lo;
}

// One real chapter flows across equal-sized CSS columns. Build a compact
// page index from the browser's own line breaks, without cloning the text.
class Folio {
  constructor(active,turn,menu){
    this.frame=document.querySelector('#leaf');
    this.paper=document.querySelector('#chapter');
    this.end=document.querySelector('#colophon');
    this.reset();
    this.bindGestures(active,turn,menu);
  }
  get count(){return this.starts.length}
  get last(){return this.index===this.count-1}
  get transform(){return -this.index*this.stride}
  get resized(){
    const {width,height}=this.frame.getBoundingClientRect();
    return this.width!==width||this.height!==height;
  }
  reset(){
    this.cancel();
    this.stride=this.index=0;this.starts=[];this.anchor=null;
    this.paper.style.transform='';
    this.end.hidden=true;
  }
  cancel(){
    this.drag=null;
    this.motion?.cancel();this.motion=null;
  }
  // The leading paragraph may itself extend over several pages, especially
  // on a small phone. Pin to a character within it through any reflow.
  locate(loc){
    if(!loc||loc.top)return 0;
    if(loc.bottom)return this.count-1;
    let lo=0,hi=this.count;
    while(lo+1<hi){
      const mid=(lo+hi)>>1,s=this.starts[mid];
      if(s.p<loc.p||(s.p===loc.p&&s.c<=(loc.c||0)))lo=mid;
      else hi=mid;
    }
    return lo;
  }
  layout(rows,loc){
    this.reset();
    this.frame.scrollLeft=0;
    const box=this.paper.getBoundingClientRect();
    const gap=parseFloat(getComputedStyle(this.paper).columnGap);
    this.width=box.width;this.height=box.height;
    this.stride=box.width+gap;
    const column=rect=>Math.max(0,Math.floor((rect.left-box.left+gap/2)/this.stride));
    this.starts.push({p:0,c:0,top:true});
    const range=document.createRange();
    let last;
    rows.forEach((row,p)=>{
      range.selectNodeContents(row);
      const parts=range.getClientRects();
      if(!parts.length)return;
      last=parts[parts.length-1];
      const first=column(parts[0]),end=column(last);
      while(this.count<=end){
        const target=this.count;
        const c=target===first?0:firstOffset(row,r=>column(r)>=target);
        this.starts.push({p,c});
      }
    });
    // Only put the end ornament in spare space, never on a blank page.
    const free=last?box.bottom-last.bottom:0;
    this.hasEnd=free>62;
    this.end.style.top=(box.height-free+Math.min(free*.37,38))+'px';
    const index=this.locate(loc);
    this.show(index,false);
    if(loc&&!loc.top&&!loc.bottom&&rows[loc.p])this.anchor={p:loc.p,c:loc.c||0};
  }
  paint(x){this.paper.style.transform='translate3d('+x+'px,0,0)'}
  show(index,animate=true){
    const start=this.transform+(this.drag?.dx||0);
    const fast=this.motion?.playState==='running';
    this.cancel();
    this.index=index;this.anchor=this.starts[index];
    const finish=this.transform;
    this.paint(finish);
    this.end.hidden=!this.last||!this.hasEnd;
    if(fast||!animate||!this.paper.animate||start===finish||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    this.motion=this.paper.animate([{transform:'translate3d('+start+'px,0,0)'},{transform:'translate3d('+finish+'px,0,0)'}],{duration:145,easing:'cubic-bezier(.2,.65,.32,1)'});
  }
  bindGestures(active,turn,menu){
    const parent=document.querySelector('#reading');
    const selected=()=>!window.getSelection()?.isCollapsed;
    let skip=false;
    const cancel=()=>{
      if(!this.drag)return;
      skip=true;
      const anchor=this.anchor;
      this.show(this.index);this.anchor=anchor;
    };
    parent.addEventListener('pointerdown',e=>{
      if(!active())return;
      if(!e.isPrimary||e.button!==0){cancel();return}
      skip=selected();
      if(skip||e.target.closest('button')||e.pointerType==='mouse')return;
      this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,swiping:false,when:performance.now()};
    });
    parent.addEventListener('pointermove',e=>{
      const d=this.drag;
      if(!d||e.pointerId!==d.id)return;
      const x=e.clientX-d.x,y=e.clientY-d.y;
      if(!d.swiping){
        if(Math.max(Math.abs(x),Math.abs(y))<8)return;
        if(Math.abs(x)<Math.abs(y)*1.2||selected()){cancel();return}
        d.swiping=true;skip=true;this.motion?.cancel();
        if(parent.hasPointerCapture?.(d.id)===false)parent.setPointerCapture(d.id);
      }
      const beyond=(x>0&&!this.index)||(x<0&&this.last);
      d.dx=beyond?x*.21:Math.min(this.stride,Math.max(-this.stride,x));
      this.paint(this.transform+d.dx);
      if(d.dx)this.end.hidden=true;
    });
    parent.addEventListener('pointercancel',cancel);
    parent.addEventListener('pointerup',e=>{
      const d=this.drag;
      if(!d||e.pointerId!==d.id)return;
      const distance=e.clientX-d.x,duration=performance.now()-d.when;
      if(!d.swiping){
        if(duration>500||Math.abs(e.clientY-d.y)>12||Math.abs(distance)>12)skip=true;
        this.drag=null;return;
      }
      const threshold=duration<320?30:Math.min(this.frame.clientWidth*.22,84);
      if(Math.abs(distance)>=threshold&&!selected())turn(distance<0?1:-1);
      else cancel();
    });
    parent.addEventListener('click',e=>{
      if(!active()||skip||selected()||e.target.closest('button'))return;
      const r=this.frame.getBoundingClientRect();
      if(e.clientY<r.top||e.clientY>r.bottom)return;
      const fraction=(e.clientX-r.left)/r.width;
      if(fraction<.32)turn(-1);
      else if(fraction>.66)turn(1);
      else menu();
    });
  }
}
