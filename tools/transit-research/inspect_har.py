"""Offline, metadata-only inspection of public transport pages in a local HAR.
Does not issue network requests, read authentication headers, or export raw datasets.
"""
import argparse, json
from html.parser import HTMLParser
from urllib.parse import urlsplit
HOST='linhas.cittamobi.com.br'
MUNICIPAL={'Viação Osasco','Urubupungá Municipal Osasco'}
class LinePage(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.capture=None
        self.departures=[];self.title=[];self.positions=set();self.timezone=None
        self.geo=0;self.map_images=0
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs)
        if tag=='script' and attrs.get('id')=='line-departures-v1':self.capture='schedule'
        elif tag=='title':self.capture='title'
        if 'data-stop-position' in attrs:self.positions.add(attrs['data-stop-position'])
        if 'data-agency-timezone' in attrs:self.timezone=attrs['data-agency-timezone']
        if any(k in attrs for k in ('data-lat','data-lon','data-lng')):self.geo+=1
        if tag=='img' and urlsplit(attrs.get('src') or '').path.startswith('/maps/'):self.map_images+=1
    def handle_data(self,data):
        if self.capture=='schedule':self.departures.append(data)
        elif self.capture=='title':self.title.append(data)
    def handle_endtag(self,tag):
        if (tag=='script' and self.capture=='schedule') or (tag=='title' and self.capture=='title'):self.capture=None
    def report(self):
        schedules=json.loads(''.join(self.departures)) if self.departures else {}
        if not isinstance(schedules,dict):raise ValueError('Unexpected schedule format')
        return {'title':''.join(self.title),'stop_positions':len(self.positions),'scheduled_rows':len(schedules),'matched_rows':len(self.positions.intersection(schedules)),'time_entries':sum(len(v) for v in schedules.values() if isinstance(v,list)),'timezone':self.timezone,'coordinate_elements':self.geo,'map_images':self.map_images}
def inspect(har):
    entries=har['log']['entries']
    result={'requests':len(entries),'directory':None,'captured_pages':[],'scope':'offline diagnostic only'}
    seen=set()
    for entry in entries:
        url=urlsplit(entry['request']['url'])
        if url.scheme!='https' or url.hostname!=HOST:continue
        if url.path in seen or entry['response']['status']!=200:continue
        content=entry['response']['content']
        if content.get('encoding') or not content.get('text'):continue
        if url.path=='/lines/seo-directory.json':
            directory=json.loads(content['text']);agencies=[]
            for agency in directory.get('agencies',[]):
                if agency.get('citySlug')!='osasco':continue
                codes={line.get('routeCode') for line in agency.get('lines',[]) if line.get('routeCode')}
                agencies.append({'name':agency['name'],'codes':len(codes),'records':len(agency['lines']),'municipal':agency['name'] in MUNICIPAL})
            result['directory']={'national_records':len(directory.get('lineIndex',{})),'agencies':agencies,'municipal_codes':sum(a['codes'] for a in agencies if a['municipal']),'municipal_records':sum(a['records'] for a in agencies if a['municipal'])}
            seen.add(url.path)
        elif url.path.startswith('/lines/') and url.path.endswith('.html'):
            page=LinePage();page.feed(content['text']);result['captured_pages'].append(page.report());seen.add(url.path)
    return result
if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('har');args=parser.parse_args()
    with open(args.har,encoding='utf-8-sig') as f:report=inspect(json.load(f))
    print(json.dumps(report,ensure_ascii=False,indent=2))
