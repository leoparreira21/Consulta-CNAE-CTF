"""Rebuild the CNAE 2.3 snapshot from the two official IBGE data sources."""
import argparse
import json
import re
from datetime import datetime
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen
from zoneinfo import ZoneInfo

from openpyxl import load_workbook

API = 'https://servicodados.ibge.gov.br/api/v2/cnae/subclasses'
STRUCTURE = 'https://concla.ibge.gov.br/images/concla/documentacao/CNAE_Subclasses_2_3_Estrutura_Detalhada.xlsx'
LEVELS = ('secao', 'divisao', 'grupo', 'classe', 'subclasse')
# The IBGE publication lists this subclass, which is absent from the downloadable workbook.
# https://www.ibge.gov.br/biblioteca/visualizacao/livros/liv101721.pdf#page=97
COMPLEMENT_CODE = '9900800'
COMPLEMENT_PATH = ['U', '99', '99.0', '99.00-8']


def read(url, local_path):
    if local_path:
        return local_path.read_bytes()
    with urlopen(url, timeout=45) as response:
        return response.read()


def parse_structure(content):
    book = load_workbook(BytesIO(content), read_only=True)
    hierarchy = {}
    subclasses = {}
    levels = {level: {} for level in LEVELS[:-1]}
    for row in book.worksheets[0].iter_rows(min_row=5, values_only=True):
        if not isinstance(row[5], str):
            continue
        for index, level in enumerate(LEVELS):
            cell = row[index]
            if cell is None:
                continue
            code = str(cell).strip()
            if level == 'divisao' and code.isdigit():
                code = code.zfill(2)
            if level == 'subclasse':
                if not re.fullmatch(r'\d{4}-\d/\d{2}', code):
                    continue
                key = re.sub(r'\D', '', code)
                if key in subclasses:
                    raise ValueError(f'Subclasse duplicada na estrutura: {code}')
                subclasses[key] = (row[5].strip(), [hierarchy[name] for name in LEVELS[:-1]])
            else:
                hierarchy[level] = code
                levels[level][code] = row[5].strip()
    for code, (_, (_, division, group, class_code)) in subclasses.items():
        if (division, group.replace('.', ''), re.sub(r'\D', '', class_code)) != (code[:2], code[:3], code[:5]):
            raise ValueError(f'Hierarquia inconsistente na estrutura: {code}')
    return subclasses, levels


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--api', type=Path)
    parser.add_argument('--estrutura', type=Path)
    args = parser.parse_args()
    subclasses, levels = parse_structure(read(STRUCTURE, args.estrutura))
    raw_activities = json.loads(read(API, args.api))
    activities = {item['id']: item for item in raw_activities}
    if not 1300 <= len(subclasses) <= 1400 or len(activities) != len(raw_activities):
        raise ValueError('Estrutura inesperada na fonte oficial')
    if COMPLEMENT_CODE in activities and COMPLEMENT_CODE not in subclasses:
        subclasses[COMPLEMENT_CODE] = (levels['classe'][COMPLEMENT_PATH[-1]], COMPLEMENT_PATH)
    entries = {}
    for code, (name, hierarchy) in sorted(subclasses.items()):
        item = activities[code]
        descriptors, notes = item['atividades'], item['observacoes']
        if not descriptors or not notes or not all(isinstance(text, str) for text in descriptors + notes):
            raise ValueError(f'Descritores ou notas ausentes: {code}')
        entries[code] = [name, hierarchy, descriptors, notes]
    snapshot = {
        'data': datetime.now(ZoneInfo('America/Sao_Paulo')).date().isoformat(),
        'levels': levels,
        'entries': entries,
    }
    target = Path(__file__).resolve().parents[1] / 'data' / 'snapshot.json'
    temp = target.with_suffix('.tmp')
    temp.write_text(json.dumps(snapshot, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    temp.replace(target)
    excluded = sorted(activities.keys() - subclasses.keys())
    print(f'{len(entries)} subclasses gravadas. Presentes apenas na API do IBGE: {excluded}')


if __name__ == '__main__':
    main()
