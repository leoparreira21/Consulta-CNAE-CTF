import unittest

from scripts.import_ftes import extract_people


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


if __name__ == '__main__':
    unittest.main()
