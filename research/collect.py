"""Download public papers listed in sources.json, extract text and index failures."""
import concurrent.futures, hashlib, json, logging, re, sys, urllib.request
from pathlib import Path
from pypdf import PdfReader
logging.getLogger("pypdf").setLevel(logging.ERROR)
here=Path(__file__).resolve().parent
out=here.parent/'output/pdf'
out.mkdir(parents=True,exist_ok=True)
sources=json.loads((here/'sources.json').read_text(encoding='utf-8'))
def collect(pair):
    i,(topic,title,url)=pair
    key=f'{i:03}'
    pdf=out/(key+'.pdf')
    txt=out/(key+'.txt')
    try:
        if '--index' in sys.argv and not txt.exists():
            return previous.get(key,dict(id=key,title=title,url=url,error='Not collected'))
        if not pdf.exists():
            req=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0 (research bibliography)'})
            with urllib.request.urlopen(req,timeout=24) as response:
                data=response.read(160*1024*1024+1)
                if len(data)>160*1024*1024: raise ValueError('PDF exceeded the download budget')
            if b'%PDF-' not in data[:1024]: raise ValueError('No PDF returned')
            pdf.write_bytes(data)
        if not txt.exists():
            try:
                reader=PdfReader(pdf)
                pages=[]
                for p in reader.pages:
                    try: pages.append(p.extract_text() or '')
                    except Exception: pages.append('')
            except Exception:
                import pypdfium2 as pdfium
                with pdfium.PdfDocument(str(pdf)) as doc:
                    pages=[page.get_textpage().get_text_bounded() for page in doc]
            text='\n\f\n'.join(pages).replace('\x00','')
            if len(text.strip())<250: raise ValueError('No usable text layer')
            txt.write_text(text,encoding='utf-8')
        text=txt.read_text(encoding='utf-8')
        return dict(id=key,topic=topic,title=title,url=url,chars=len(text),pages=text.count('\f')+1,sha256=hashlib.sha256(pdf.read_bytes()).hexdigest(),first=' '.join(text.split())[:120])
    except Exception as e:
        return dict(id=key,title=title,url=url,error=str(e)[:180])
if __name__=='__main__':
    previous={}
    if '--index' in sys.argv:
        previous={r['id']:r for r in json.loads((out/'index.json').read_text(encoding='utf-8'))}
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        rows=list(pool.map(collect,enumerate(sources)))
    seen=set()
    for row in rows:
        if 'error' in row: print(row['id'],row['error']);continue
        if row['sha256'] in seen: row['duplicate']=True
        seen.add(row['sha256'])
    lines=['# Fur and hair library','',
        f"{len(seen)} byte-distinct PDF files from {len(rows)} URLs. Different editions, posters, supplements, theses and slides are included.",
        '', 'Search the UTF-8 text files by number. Page breaks use form-feed characters. Entry 035 uses local OCR on Windows. Verify equations, tables and names against the PDFs.',
        '', '| ID | Title | Pages | Local files |','|---|---|---:|---|']
    for row in rows:
        if 'error' in row: continue
        k=row['id']
        note=' (duplicate file)' if row.get('duplicate') else ''
        lines.append(f"| {k} | [{row['title']}]({row['url']}){note} | {row['pages']} | [PDF]({k}.pdf) / [Text]({k}.txt) |")
    lines.extend(['','## Unavailable or incomplete sources',''])
    for row in rows:
        if 'error' in row:
            lines.append(f"- {row['id']} [{row['title']}]({row['url']}) &mdash; {row['error']}")
    (out/'index.md').write_text('\n'.join(lines)+'\n',encoding='utf-8')
    (out/'index.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2),encoding='utf-8')
    print(len(seen),'distinct PDF files with text out of',len(rows),'sources')
