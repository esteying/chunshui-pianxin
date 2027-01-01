"""Build portable editions from exactly the same paragraphs as the website."""
import argparse
import datetime
import os
import html
import json
from pathlib import Path
import re
import shutil
import zipfile
import xml.etree.ElementTree as ET
from build import ROOT, PUBLIC, publish

OUT = ROOT / 'out'
TITLE = '春水偏心'
UID = 'urn:uuid:466c4ce2-1462-4ff0-836d-2910b93cba61'
ABOUT = '游春山靠替人输掉比武，挣了七年的钱。头一个赖她账的，是个神仙。'
DECL = '<?xml version="1.0" encoding="UTF-8"?>\n'
esc = html.escape
CSS = """
@page { margin: 5%; }
body { margin: 0; padding: 0; line-height: 1.8; }
header { text-align:center; margin: 2em auto 2.2em; page-break-inside:avoid; page-break-after:avoid; }
header p { font-size: .87em; letter-spacing: .1em; text-indent: 0; margin:0 0 .5em; }
h1 { font-size: 1.6em; line-height: 1.6; margin: .25em auto; letter-spacing: .08em; }
p { text-indent: 2em; margin: 0 0 .64em; orphans:2; widows:2; }
.scene { text-align: center; text-indent: 0; margin: 1.25em auto; page-break-after:avoid; }
.end { text-align: center; text-indent: 0; margin: 2.8em auto; letter-spacing: .25em; }
nav h1 { text-align:center; margin:1em auto; }
ol { list-style: none; padding-left:0; }
ol ol { padding-left:1em; margin:.4em 0 1em; }
li { margin:.1em 0; }
a { color:inherit; text-decoration:none; }
.vol { font-size:1.12em; font-weight:bold; }
@media (prefers-color-scheme: light) {
 header p, .scene, .vol, .end {color: #943929;}
}
@media (prefers-color-scheme: dark) {
 header p, .scene, .vol, .end {color: #f2ab91;}
}
"""
def xhtml(title, body, kind='bodymatter', cover=False):
    style = '<style>@page{margin:0}body{margin:0;padding:0}svg{display:block;width:100%;height:auto}</style>' if cover else '<link rel="stylesheet" type="text/css" href="text.css"/>'
    return f'''{DECL}<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="zh-CN" xml:lang="zh-CN">
<head><meta charset="UTF-8"/><title>{esc(title)}</title>{style}</head>
<body epub:type="{kind}">{body}</body></html>'''

COVER = xhtml(TITLE, f'''
<section epub:type="cover">
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" viewBox="0 0 1200 1740" width="1200" height="1740" role="img" aria-labelledby="art">
<title id="art">《{TITLE}》封面。湖上小舟里，游春山向殷灯递出一朵红山茶。</title>
<image width="1200" height="1740" xlink:href="cover.jpg"/>
</svg>
</section>''', 'frontmatter', True)

def read_data():
    source = (PUBLIC / 'index.html').read_text(encoding='utf-8')
    book = json.loads(source.split('<script type="application/json" id="novel">',1)[1].split('</script>',1)[0])
    assert book['title']==TITLE
    assert all(c['body'] and c['words']>0 for c in book['chapters'])
    return book

def name(c):
    return c['label']+'　'+c['title']

def vname(v):
    return v['label']+'　'+v['name']

def ref(c):
    return 'c%03d.xhtml' % c['id']

def endtext(data,c):
    if c['id']==len(data['chapters']):
        return '全书完' if data['complete'] else ''
    if c['id']+1==data.get('after'):
        return '正文完'
    if c['v']!=data['chapters'][c['id']]['v']:
        return data['volumes'][c['v']]['label']+'完'
    return ''

def plain(data):
    items = [TITLE]
    for c in data['chapters']:
        v=data['volumes'][c['v']]
        if c['id']==v['first']:
            items.append('\n'+vname(v))
        items.append('\n'+name(c))
        items.extend(('　　'+s if s!='＊' else s) for s in c['body'])
        if end:=endtext(data,c):
            items.append('　　'+end)
    return ('\n\n'.join(items)+'\n').replace('\n','\r\n').encode('utf-8')

def chapter(data,c):
    vol=data['volumes'][c['v']]
    paras='\n'.join('<p class="scene">＊</p>' if s=='＊' else '<p>'+esc(s)+'</p>' for s in c['body'])
    end=endtext(data,c)
    if end:
        paras+=f'\n<p class="end">{esc(end)}</p>'
    content=f'''<section epub:type="chapter" id="chapter">
<header><p>{esc(vname(vol))}　·　{esc(c['label'])}</p><h1 id="heading">{esc(c['title'])}</h1></header>
{paras}</section>'''
    return xhtml(name(c),content)

def navigation(data):
    nav=['<nav epub:type="toc" id="toc" role="doc-toc"><h1>全书目录</h1><ol>']
    ncx=[]
    def point(href,label):
        nonlocal order
        order+=1
        return f'<navPoint id="pt{order}" playOrder="{order}"><navLabel><text>{esc(label)}</text></navLabel><content src="{href}"/>'
    order=0
    for i,v in enumerate(data['volumes']):
        contents=[c for c in data['chapters'] if c['v']==i]
        start=ref(contents[0])+'#chapter'
        nav.append(f'<li><a class="vol" href="{start}">{esc(vname(v))}</a><ol>')
        ncx.append(point(start,vname(v)))
        for c in contents:
            target=ref(c)+'#heading'
            nav.append(f'<li><a href="{target}">{esc(name(c))}</a></li>')
            ncx.append(point(target,name(c))+'</navPoint>')
        nav.append('</ol></li>')
        ncx.append('</navPoint>')
    nav.append('''</ol></nav>
<nav epub:type="landmarks" hidden="hidden"><h2>阅读导航</h2><ol>
<li><a epub:type="cover" href="cover.xhtml">封面</a></li>
<li><a epub:type="toc" href="nav.xhtml#toc">全书目录</a></li>
<li><a epub:type="bodymatter" href="c001.xhtml">正文</a></li>
</ol></nav>''')
    return xhtml('全书目录','\n'.join(nav),'frontmatter'),f'''{DECL}<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="zh-CN">
<head><meta name="dtb:uid" content="{UID}"/><meta name="dtb:depth" content="2"/>
<meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>
<docTitle><text>{TITLE}</text></docTitle><navMap>{''.join(ncx)}</navMap></ncx>'''

def package(data):
    epoch=os.environ.get('SOURCE_DATE_EPOCH')
    published=datetime.datetime.fromtimestamp(int(epoch),datetime.timezone.utc) if epoch else datetime.datetime.now(datetime.timezone.utc)
    mt=published.strftime('%Y-%m-%dT%H:%M:%SZ')
    items=['<item id="cover" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/>',
           '<item id="art" href="cover.xhtml" media-type="application/xhtml+xml" properties="svg"/>',
           '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
           '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
           '<item id="css" href="text.css" media-type="text/css"/>']
    spine=['<itemref idref="art"/>','<itemref idref="nav" linear="no"/>']
    for c in data['chapters']:
        ident=ref(c).split('.')[0]
        items.append(f'<item id="{ident}" href="{ref(c)}" media-type="application/xhtml+xml"/>')
        spine.append(f'<itemref idref="{ident}"/>')
    return f'''{DECL}<package version="3.0" xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" xml:lang="zh-CN">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:title>{TITLE}</dc:title><dc:language>zh-CN</dc:language><dc:identifier id="bookid">{UID}</dc:identifier>
<dc:publisher>回风书舍</dc:publisher>
<dc:subject>古风百合</dc:subject><dc:subject>武侠小说</dc:subject>
<dc:description>{esc(ABOUT)}</dc:description>
<meta property="dcterms:modified">{mt}</meta><meta name="cover" content="cover"/>
<meta property="schema:accessMode">textual</meta><meta property="schema:accessModeSufficient">textual</meta>
<meta property="schema:accessibilityFeature">alternativeText</meta><meta property="schema:accessibilityFeature">structuralNavigation</meta>
<meta property="schema:accessibilityFeature">tableOfContents</meta><meta property="schema:accessibilityHazard">none</meta>
</metadata><manifest>{''.join(items)}</manifest><spine toc="ncx">{''.join(spine)}</spine></package>'''

def epub(data,destination):
    nav,ncx=navigation(data)
    with zipfile.ZipFile(destination,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        def put(file,contents,stored=False):
            entry=zipfile.ZipInfo(file)
            entry.create_system=3
            entry.external_attr=0o100644<<16
            z.writestr(entry,contents,compress_type=zipfile.ZIP_STORED if stored else zipfile.ZIP_DEFLATED,compresslevel=9)
        put('mimetype',b'application/epub+zip',True)
        put('META-INF/container.xml', DECL+'''<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>''')
        put('EPUB/package.opf',package(data))
        put('EPUB/cover.jpg',(OUT/'cover.jpg').read_bytes(),True)
        for key,value in {'cover.xhtml':COVER,'text.css':CSS,'nav.xhtml':nav,'toc.ncx':ncx}.items():
            put('EPUB/'+key,value)
        for c in data['chapters']:
            put('EPUB/'+ref(c),chapter(data,c))

def validate(data,folder):
    x='{http://www.w3.org/1999/xhtml}'
    with zipfile.ZipFile(folder/(TITLE+'.epub')) as z:
        assert z.testzip() is None
        assert z.namelist()[0]=='mimetype' and z.infolist()[0].compress_type==0
        tree={p: ET.fromstring(z.read(p)) for p in z.namelist() if p.endswith(('.xhtml','.ncx','.xml','.opf'))}
        for a in tree['EPUB/nav.xhtml'].iter(x+'a'):
            file,sep,frag=a.get('href').partition('#')
            node=tree['EPUB/'+file]
            assert not sep or node.find(".//*[@id='"+frag+"']") is not None
        alltext=[p.strip() for p in (folder/(TITLE+'.txt')).read_text(encoding='utf-8').splitlines() if p.strip()]
        assert alltext.pop(0)==TITLE
        for c in data['chapters']:
            node=tree['EPUB/'+ref(c)]
            assert node.find('.//'+x+'h1').text==c['title']
            ps=[p.text for p in node.find('.//'+x+'section').findall(x+'p') if p.get('class')!='end']
            assert ps==c['body'],name(c)
            v=data['volumes'][c['v']]
            if c['id']==v['first']:
                assert alltext.pop(0)==vname(v)
            assert alltext.pop(0)==name(c)
            assert alltext[:len(ps)]==ps,name(c)
            del alltext[:len(ps)]
            if end:=endtext(data,c):
                assert alltext.pop(0)==end
        assert not alltext
    assert (folder/(TITLE+'.html')).read_bytes()==(PUBLIC/'index.html').read_bytes()
    print('Verified all paragraphs across HTML / TXT / EPUB and every navigation link')

def export(final=None):
    publish()
    data=read_data()
    if final and not data['complete']:
        raise RuntimeError('Final downloads require a complete novel.')
    OUT.mkdir(exist_ok=True)
    if not (OUT/'cover.jpg').exists() and (ROOT/'reader'/'cover.jpg').exists():
        shutil.copyfile(ROOT/'reader'/'cover.jpg',OUT/'cover.jpg')
    if not (OUT/'cover.jpg').exists():
        raise RuntimeError('First typeset the cover with node reader/cover.cjs.')
    (OUT/(TITLE+'.txt')).write_bytes(plain(data))
    shutil.copyfile(PUBLIC/'index.html',OUT/(TITLE+'.html'))
    epub(data,OUT/(TITLE+'.epub'))
    validate(data,OUT)
    if final:
        final.mkdir(parents=True,exist_ok=True)
        for ext in ['epub','txt','html']:
            shutil.copyfile(OUT/(TITLE+'.'+ext),final/(TITLE+'.'+ext))
        validate(data,final)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--final',type=Path,help='Copy the finished book to this directory.')
    export(parser.parse_args().final)
