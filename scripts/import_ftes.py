"""Importa documentos SEI indicados pelo Ibama. Dependências: requests, beautifulsoup4."""
import json, re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlparse

BASE = 'https://www.gov.br/ibama/pt-br/servicos/cadastros/ctf/ctf-app/ftes/lista-de-todas-as-ftes'
OUT = Path(__file__).resolve().parents[1] / 'data'

def page(url):
    from bs4 import BeautifulSoup
    import requests
    response = requests.get(url, timeout=40)
    response.raise_for_status()
    return BeautifulSoup(response.content, 'html.parser', from_encoding=response.encoding if 'sei.ibama' in url else 'utf-8')

def clean(node):
    return ' '.join(node.get_text(' ',strip=True).split())

def extract_people(cells):
    """Reconhece PF/PJ mesmo quando o rótulo contém notas numeradas do SEI.

    Preserva os marcadores de nota junto à resposta; um campo ausente ou
    não reconhecido continua pendente, nunca é inferido como Sim ou Não.
    """
    label_pattern = re.compile(
        r'^Pessoa\s+(física|jurídica)\s*:?(?:\s*\(\s*\d+\s*\))*\s*:?$',
        re.I,
    )
    value_pattern = re.compile(r'^(?:Sim|Não)(?:\(\d+\))*$', re.I)
    results = {}
    ambiguous = set()
    for i, label in enumerate(cells[:-1]):
        match = label_pattern.fullmatch(label.strip())
        if not match:
            continue
        key = 'pf' if match.group(1).lower() == 'física' else 'pj'
        value = cells[i + 1].strip()
        if not value_pattern.fullmatch(re.sub(r'\s+', '', value)):
            continue
        # A nota pode estar no rótulo em vez da célula da resposta (FTE 18-1).
        existing = set(re.findall(r'\(\s*(\d+)\s*\)', value))
        for note in re.findall(r'\(\s*(\d+)\s*\)', label):
            if note not in existing:
                value += f' ({note})'
                existing.add(note)
        if key in results and results[key] != value:
            ambiguous.add(key)
        results[key] = value
    return {k: v for k, v in results.items() if k not in ambiguous}


def extract(url):
    item = {'origem':url}
    try:
        entry = page(url).select_one('#content-core')
        links = [a for a in entry.select('a[href]') if clean(a).lower() in ('acesse a fte','fte')]
        if len(links)!=1: raise ValueError('Documento principal ausente ou ambíguo')
        link = links[0]
        cells = [clean(x) for x in link.find_parent('tr').select('td')]
        pos = cells.index(clean(link))
        item.update(sei=link['href'],versao=next(c for c in cells[:pos] if re.fullmatch(r'\d+\.\d+',c)), disponibilizacao=next(c for c in cells[:pos] if re.fullmatch(r'\d{2}/\d{2}/\d{4}',c)))
        if urlparse(item['sei']).hostname!='sei.ibama.gov.br': raise ValueError('Destino fora do SEI')
        rows = page(item['sei']).select('tr')
        sections = {}; refs=[]; section=None
        for row in rows:
            td=row.find_all('td',recursive=False)
            v=[clean(x) for x in td]
            if not v: continue
            h=v[0].lower()
            if h=='código:' and len(v)>=4:
                item.update(codigo=re.sub(r'\s*[-–—]\s*','-',v[1]),atividade=v[3])
            elif h.startswith('versão fte'):
                if v[1]!=item['versao']: raise ValueError('Versões divergentes: '+str(v))
                item['data']=v[3]
            elif 'Tipo de pessoa:' in v:
                item.update(extract_people(v))
            elif h.startswith('a descrição não compreende'): section='Exclusão'
            elif h.startswith('a descrição compreende'): section='Inclusão'
            elif h.startswith(('definições e linhas','observações:')): section='Condição'
            elif h.startswith(('classificação nacional','outras atividades','referências normativas')): section=None
            elif len(v)==3 and re.fullmatch(r'[0-9./-]+',v[1]):
                refs.append(dict(nivel=v[0],codigo=v[1],trecho=v[2]))
            elif len(v)==1 and section:
                ps=td[0].select('p')
                sections.setdefault(section,[]).extend(filter(None,[clean(p) for p in ps] or v))
        if not re.fullmatch(r'\d+-\d+',item.get('codigo','')) or not item.get('data') or not sections: raise ValueError('Estrutura da ficha não reconhecida')
        if re.sub(r'\D','',cells[0])!=re.sub(r'\D','',item['codigo']): raise ValueError('Código divergente')
        refs=[r for r in refs if re.search(r'\d',r['codigo'])]
        for lines in sections.values():
            for line in lines:
                for level,code in re.findall(r'\b(Subclasse|Classe) CNAE cód\.\s*(\d{4}-\d(?:/\d{2})?)',line,re.I):
                    refs.append(dict(nivel=level.capitalize(),codigo=code,trecho=line))
        item['campos_pendentes']=[k for k in ('pf','pj') if not item.get(k)]
        item.update(categoria=item['codigo'].split('-')[0],trechos=sections,referencias=refs)
        item['remissoes']=sorted(set(re.findall(r'\((\d+\s*[-–]\s*\d+)\)',str(sections))))
    except Exception as e: item['pendencia']=str(e)
    return item

def main():
    urls=[]; url=BASE
    while url:
        soup=page(url)
        batch=[a['href'] for a in soup.select('#content-core a.state-published') if a['href'].startswith(BASE+'/')]
        if not batch or set(batch)&set(urls): raise ValueError('Paginação incompleta ou repetida')
        urls.extend(batch)
        nxt=soup.select_one('a.proximo');url=nxt['href'] if nxt else None
    print(len(urls),'entradas',flush=True)
    with ThreadPoolExecutor(8) as pool: records=list(pool.map(extract,urls))
    valid=[r for r in records if 'pendencia' not in r]
    pending=[r for r in records if 'pendencia' in r]
    (OUT/'fte-pendencias.json').write_text(json.dumps(pending,ensure_ascii=False,indent=2))
    dest=OUT/'ftes.json'
    if not valid or (dest.exists() and not {r['codigo'] for r in json.loads(dest.read_text())} <= {r['codigo'] for r in valid}): raise ValueError('Atualização incompleta; índice anterior preservado')
    if len({r['codigo'] for r in valid})!=len(valid): raise ValueError('Códigos duplicados')
    temp=dest.with_suffix('.tmp');temp.write_text(json.dumps(valid,ensure_ascii=False));temp.replace(dest)
    print(len(valid),'indexadas',len(pending),'pendentes')
if __name__=='__main__': main()
