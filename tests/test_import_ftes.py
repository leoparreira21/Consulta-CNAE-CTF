import unittest

from scripts.import_ftes import extract_people, normalize_code, reconcile


class PessoaTests(unittest.TestCase):
    def test_ficha_18_1_rotulo_com_nota(self):
        # Células da linha "Tipo de pessoa" da FTE 18-1 v1.5 (SEI).
        self.assertEqual(
            extract_people(['Tipo de pessoa:', 'Pessoa jurídica: (1)', 'Sim',
                            'Pessoa física:', 'Sim (2)(3)']),
            {'pj': 'Sim (1)', 'pf': 'Sim (2)(3)'},
        )

    def test_notas_antes_do_dois_pontos_e_espacos(self):
        self.assertEqual(
            extract_people(['Pessoa jurídica ( 1 ):', 'Si m (1)',
                            'Pessoa física:', 'N ão']),
            {'pj': 'Si m (1)', 'pf': 'N ão'},
        )

    def test_resposta_ausente_ou_desconhecida(self):
        self.assertEqual(
            extract_people(['Pessoa jurídica:', 'Pessoa física:', 'Sim']),
            {'pf': 'Sim'},
        )
        self.assertEqual(extract_people(['Pessoa jurídica:', 'Não informado']), {})
        self.assertEqual(extract_people(['Pessoa jurídica:']), {})

    def test_rotulo_nao_e_resposta_incompativel(self):
        self.assertEqual(extract_people(['Pessoa jurídica: (1)', 'Não']), {'pj': 'Não (1)'})
        self.assertEqual(extract_people(['Pessoa jurídica auxiliar:', 'Sim']), {})

    def test_respostas_conflitantes_nao_inferem(self):
        self.assertEqual(
            extract_people(['Pessoa jurídica:', 'Sim', 'Pessoa jurídica:', 'Não']),
            {},
        )


class TransitionTests(unittest.TestCase):
    def setUp(self):
        self.transitions = dict(
            codigos_extintos={'17-63':'17-61','21-27':None},
            novos_codigos=['21-90'], fonte='https://example.test/nota', data='2026-12-28',
        )
        self.anexo = {'17-61':{}, '21-90':{}}
        self.old = [
            self.fte('17-61','1.4','15/01/2024'), self.fte('17-63','1.3','15/01/2024'),
            self.fte('21-27','1.2','15/01/2024'),
        ]
        self.new = [self.fte('17-61','1.5','28/12/2026'), self.fte('21-90','1.0','28/12/2026')]
    def fte(self, codigo, versao, data):
        return dict(codigo=codigo,atividade='Atividade',categoria=codigo.split('-')[0],
                    versao=versao,disponibilizacao=data,sei=f'https://sei.ibama.gov.br/{codigo}/{versao}',
                    origem='https://example.test/'+codigo)
    def test_code_whitespace_matches_index(self):
        self.assertEqual(normalize_code('2 1 – 90'),'21-90')
        self.assertEqual(normalize_code('21 - 90'),'21-90')
        self.assertNotEqual(normalize_code('2 1 – 91'),'21-90')
    def test_archives_versions_and_never_reactivates_extinct_codes(self):
        active, pending, history = reconcile(self.new+self.old[1:],[],self.old,[],self.transitions,self.anexo)
        self.assertEqual({x['codigo'] for x in active},set(self.anexo))
        self.assertEqual({x['codigo']:x['situacao'] for x in history},
                         {'17-61':'substituida','17-63':'incorporada','21-27':'revogada'})
        self.assertEqual(next(x for x in history if x['codigo']=='17-63')['sucessor'],'17-61')
        self.assertEqual(next(x for x in history if x['codigo']=='17-61')['alterado_em'],'2026-12-28')
    def test_missing_new_fte_blocks_refresh(self):
        with self.assertRaises(ValueError):
            reconcile(self.new[:1],[],self.old,[],self.transitions,self.anexo)
    def test_downgrade_blocks_refresh(self):
        with self.assertRaises(ValueError):
            reconcile([self.fte('17-61','1.2','01/01/2024'),self.new[1]],[],self.old,[],self.transitions,self.anexo)

if __name__ == '__main__':
    unittest.main()
