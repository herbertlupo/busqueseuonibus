import pathlib, sys, unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from catalog import repair_text, clean_gtfs_rows
class GtfsTextTest(unittest.TestCase):
    def test_repair(self):
        for bad, good in [('JoÃ£o','João'),('PraÃ§a da SÃ©','Praça da Sé'),('Ã‰den','Éden'),('Vila Sônia','Vila Sônia'),('Avenida â€“ Centro','Avenida – Centro'),('aGua Espraiada','Água Espraiada'),('AGUA ESPRAIADA','Água Espraiada'),('PraçA da áRvore','Praça da Árvore'),('PraCa da aRvore','Praça da Árvore'),('São JoãO','São João')]:
            self.assertEqual(repair_text(bad),good)
        row=next(clean_gtfs_rows(iter([{'stop_id':'Ã£','stop_name':'SÃ£o Paulo'}])))
        self.assertEqual(row,{'stop_id':'Ã£','stop_name':'São Paulo'})
