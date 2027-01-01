from pathlib import Path
import re, base64, json, html

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT/'reader'
BOOK = ROOT/'book'
PUBLIC = ROOT/'public'
metadata = json.loads((BOOK/'volumes.json').read_text(encoding='utf-8'))
def num(i):
    z='零一二三四五六七八九'
    assert 0 < i <= 999
    if i < 10: return z[i]
    if i < 100: return (z[i//10] if i>=20 else '')+'十'+(z[i%10] if i%10 else '')
    return z[i//100]+'百'+(('零' if i%100<10 else ('一' if i%100<20 else ''))+num(i%100) if i%100 else '')
def load_book():
    chapters=[]
    for n, f in enumerate(sorted(BOOK.glob('[0-9][0-9][0-9].txt')),1):
        assert n==int(f.stem),f
        title,*pars = [p.strip() for p in f.read_text(encoding='utf-8').splitlines() if p.strip()]
        v=max(i for i,(first,_) in enumerate(metadata['volumes']) if first<=n)
        words=len(re.findall('[\u3400-\u9fff]', ''.join(pars)))
        bonus=metadata.get("after")
        label='番外'+num(n-bonus+1) if bonus and n>=bonus else '第'+num(n)+'章'
        chapters.append(dict(title=title,id=n,label=label,v=v,words=words,body=pars))
    return chapters
def filedata(path, mime):
    return f"data:{mime};base64,"+base64.b64encode((ASSETS/path).read_bytes()).decode('ascii')
def publish():
    PUBLIC.mkdir(exist_ok=True)
    chapters=load_book()
    data={**metadata,'chapters':chapters,'words':sum(c['words'] for c in chapters)}
    data["volumes"] = [{'first':n,'name':t,'label':'卷'+num(i+1) if n!=data.get("after") else '番外'} for i,(n,t) in enumerate(data['volumes'])]
    out=(ASSETS/'index.html').read_text(encoding='utf-8')
    script='\n'.join((ASSETS/f).read_text(encoding='utf-8') for f in ('folio.js','app.js'))
    for k,v in {'STYLE':(ASSETS/'style.css').read_text(encoding='utf-8'),'SCRIPT':script,
                'FONTLICENSE':(ASSETS/'OFL.txt').read_text(encoding='utf-8').replace('--','––'),
                'TITLEFONT':filedata('title.woff','font/woff'),
                'COVER':filedata('lake.webp','image/webp'),
                'BOOK':json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')}.items():
        assert '{{'+k+'}}' in out,k
        out=out.replace('{{'+k+'}}',v)
    temp=PUBLIC/'index.tmp'
    temp.write_bytes(out.encode('utf-8'))
    temp.replace(PUBLIC/'index.html')
    print(len(chapters), data['words'], '汉字', len(out.encode()),'bytes')
if __name__=='__main__':publish()
