import unittest, json
from inspect_har import inspect
def entry(url,text):
    return {'request':{'url':url},'response':{'status':200,'content':{'text':text}}}
class HarTest(unittest.TestCase):
    def test_public_sources_only(self):
        directory=json.dumps({'agencies':[{'citySlug':'osasco','name':'Viação Osasco','lines':[{'routeCode':'1'},{'routeCode':'1'}]}],'lineIndex':{'a':1}})
        page='<title>Teste</title><div data-stop-position="0" data-agency-timezone="America/Sao_Paulo"></div><script id="line-departures-v1" type="application/json">{"0":["08:00","09:00"]}</script>'
        base='https://linhas.cittamobi.com.br/lines/'
        d=entry(base+'seo-directory.json',directory);p=entry(base+'sample.html',page)
        report=inspect({'log':{'entries':[d,d,p,entry('https://core.cittamobi.com.br/private','not public')]}})
        self.assertEqual(report['directory']['municipal_codes'],1)
        self.assertEqual(report['directory']['municipal_records'],2)
        self.assertEqual(report['captured_pages'][0]['matched_rows'],1)
        self.assertEqual(report['captured_pages'][0]['time_entries'],2)
        self.assertEqual(len(report['captured_pages']),1)
