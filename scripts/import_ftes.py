"""Importa documentos SEI indicados pelo Ibama. Dependências: requests, beautifulsoup4."""
import json, re
from datetime import datetime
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


def normalize_code(value):
    # O SEI publicou "2 1 – 90" na ficha 21-90. Somente espaços e
    # variantes do hífen são normalizados; a comparação com a entrada permanece.
    return re.sub(r'\s+', '', value).replace('–', '-').replace('—', '-')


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
        notes = [a['href'] for a in entry.select('a[href]') if clean(a).lower() == 'acesse a nt']
        if len(notes) == 1 and urlparse(notes[0]).hostname == 'sei.ibama.gov.br':
            item['nota_versionamento'] = notes[0]
        if urlparse(item['sei']).hostname!='sei.ibama.gov.br': raise ValueError('Destino fora do SEI')
        rows = page(item['sei']).select('tr')
        sections = {}; refs=[]; other=[]; section=None
        for row in rows:
            td=row.find_all('td',recursive=False)
            v=[clean(x) for x in td]
            if not v: continue
            h=v[0].lower()
            if h=='código:' and len(v)>=4:
                item.update(codigo=normalize_code(v[1]),atividade=v[3])
            elif h.startswith('versão fte'):
                if v[1]!=item['versao']: raise ValueError('Versões divergentes: '+str(v))
                item['data']=v[3]
            elif 'Tipo de pessoa:' in v:
                item.update(extract_people(v))
            elif h.startswith('a descrição não compreende'): section='Exclusão'
            elif h.startswith('a descrição compreende'): section='Inclusão'
            elif h.startswith(('definições e linhas','observações:')): section='Condição'
            elif h.startswith('outras atividades'): section='Outras atividades'
            elif h.startswith(('classificação nacional','referências normativas')): section=None
            elif section == 'Outras atividades':
                # Declarações adicionais e cadastros são transcritos à parte;
                # não viram inclusões da própria atividade nem referências CNAE.
                other.append(' '.join(v))
            elif len(v)==3 and re.fullmatch(r'[0-9./-]+',v[1]):
                refs.append(dict(nivel=v[0],codigo=v[1],trecho=v[2]))
            elif len(v)==1 and section:
                ps=td[0].select('p')
                sections.setdefault(section,[]).extend(filter(None,[clean(p) for p in ps] or v))
        if not re.fullmatch(r'\d+-\d+',item.get('codigo','')) or not item.get('data') or not sections: raise ValueError('Estrutura da ficha não reconhecida')
        if normalize_code(cells[0]) != item['codigo']: raise ValueError('Código divergente')
        if other: item['outras_atividades'] = other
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

def record_history(record, status, source, date, successor=None):
    # O texto integral de cada snapshot continua no histórico Git; o catálogo
    # conserva a identificação e os links SEI antigos sem recomendá-los.
    keys = ('codigo','atividade','categoria','versao','data','disponibilizacao','sei','origem','pf','pj','nota_versionamento')
    entry = {k: record[k] for k in keys if k in record}
    entry.update(situacao=status, alterado_em=date, fonte_situacao=source)
    if successor: entry['sucessor'] = successor
    return entry


def reconcile(valid, pending, old, history, transitions, anexo):
    withdrawn = transitions['codigos_extintos']
    seen = {r['codigo'] for r in valid if r['codigo'] in anexo and r['codigo'] not in withdrawn}
    if not seen or not {r['codigo'] for r in old if r['codigo'] not in withdrawn} <= seen:
        raise ValueError('Atualização incompleta; índice anterior preservado')
    active = [r for r in valid if r['codigo'] in anexo and r['codigo'] not in withdrawn]
    if len(seen) != len(active): raise ValueError('Códigos duplicados')
    if not set(transitions['novos_codigos']) <= seen:
        raise ValueError('Faltam fichas novas de 28/12/2026; índice anterior preservado')
    by_code = {r['codigo']:r for r in active}
    archive = {(r['codigo'],r.get('versao'),r.get('sei')):r for r in history}
    for r in old:
        code = r['codigo']
        if code in withdrawn:
            dest = withdrawn[code]
            if dest and dest not in seen: raise ValueError('Falta ficha sucessora '+dest)
            updated = record_history(r, 'incorporada' if dest else 'revogada',
                transitions['fonte'], transitions['data'], dest)
        elif any(r.get(k) != by_code[code].get(k) for k in ('versao','sei')):
            fresh = by_code[code]
            if tuple(map(int,fresh['versao'].split('.'))) < tuple(map(int,r['versao'].split('.'))):
                raise ValueError('Versão anterior detectada para '+code)
            if datetime.strptime(fresh['disponibilizacao'], '%d/%m/%Y') < datetime.strptime(r['disponibilizacao'], '%d/%m/%Y'):
                raise ValueError('Data anterior detectada para '+code)
            updated = record_history(r, 'substituida', by_code[code]['origem'],
                datetime.strptime(by_code[code]['disponibilizacao'], '%d/%m/%Y').date().isoformat())
        else:
            continue
        archive[(r['codigo'],r.get('versao'),r.get('sei'))] = updated
    # Páginas antigas permanecem no índice do Ibama; ausência de um documento
    # vigente nessas páginas não é uma falha de importação.
    def withdrawn_page(r):
        code = r.get('codigo') or ''
        return code in withdrawn or any('-'+k+'-' in r['origem'] or r['origem'].endswith('-'+k) for k in withdrawn)
    unexpected = [dict(r, pendencia='Código fora do Anexo I conferido', escopo='fora_anexo_i') for r in valid if r['codigo'] not in anexo and r['codigo'] not in withdrawn]
    return active, [r for r in pending if not withdrawn_page(r)]+unexpected, list(archive.values())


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
    dest=OUT/'ftes.json'
    history_path=OUT/'fte-historico.json'
    transitions=json.loads((OUT/'fte-transicoes.json').read_text())
    old=json.loads(dest.read_text()) if dest.exists() else []
    history=json.loads(history_path.read_text()) if history_path.exists() else []
    anexo=json.loads((OUT/'fte-anexo-i.json').read_text())
    active, pending, archive = reconcile(valid, pending, old, history, transitions, anexo)
    for path, payload in ((dest, active), (history_path, archive), (OUT/'fte-pendencias.json', pending)):
        temp=path.with_suffix('.tmp')
        temp.write_text(json.dumps(payload,ensure_ascii=False))
        temp.replace(path)
    print(len(active),'indexadas',len(pending),'pendentes',len(archive),'versões históricas')

if __name__=='__main__': main()
