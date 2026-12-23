from stop_headings import record_headings, finalize_headings
import csv, io, json, zipfile, pathlib, collections
ROOT = pathlib.Path(__file__).resolve().parents[2]

# Repair valid UTF-8 sequences previously decoded as Latin-1/Windows-1252.
# Restrict this to human-readable fields; IDs and routing data must not change.
import re, unicodedata
_MOJIBAKE = re.compile(r'[\u00c2-\u00f4][\u0080-\u00bf\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc\u2013-\u2014\u2018-\u201a\u201c-\u201e\u2020-\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]{1,3}')
def repair_text(value):
    if not isinstance(value, str):
        return value
    def fix(match):
        s=match.group()
        raw=bytes(ord(ch) if ord(ch)<=255 else ch.encode('cp1252')[0] for ch in s)
        for n in (4,3,2):
            if len(raw)<n:
                continue
            try:
                return raw[:n].decode('utf-8')+s[n:]
            except UnicodeDecodeError:
                pass
        return s
    for _ in range(3):
        repaired=_MOJIBAKE.sub(fix,value)
        if repaired==value:
            break
        value=repaired
    def fix_case(match):
        word=match.group()
        if not re.search('[áàâãéêíóôõúüç]',word,re.I) or word.isupper() or word.islower() or not any(ch.isupper() for ch in word[1:]):
            return word
        return word.capitalize()
    value=re.sub(r'[^\W\d_]+',fix_case,unicodedata.normalize('NFC',value))
    value=re.sub(r'\b[aá]gua\s+espraiada\b','Água Espraiada',value,flags=re.I)
    value=re.sub(r'\bpra[cç]a\s+da\s+[aá]rvore\b','Praça da Árvore',value,flags=re.I)
    return re.sub(r'\bpra[cç]a\s+da\s+s[eé]\b','Praça da Sé',value,flags=re.I)
_TEXT_FIELDS={'stop_name','stop_desc','route_long_name','route_desc','trip_headsign','agency_name'}
def clean_gtfs_rows(rows):
    for row in rows:
        for field in _TEXT_FIELDS.intersection(row):
            row[field]=repair_text(row[field])
        yield row

def generate(source, output):
    with zipfile.ZipFile(source) as z:
        def rows(name):
            with z.open(name+'.txt') as f:
                yield from clean_gtfs_rows(csv.DictReader(io.TextIOWrapper(f,encoding='utf-8-sig',newline='')))
        def sec(s):
            h,m,s=map(int,s.split(':'))
            return h*3600+m*60+s
        lines={r['route_id']:dict(id=r['route_id'],code=r['route_short_name'],name=r['route_long_name'],color='#'+r['route_color'] if len(r.get('route_color',''))==6 else None) for r in rows('routes') if r['route_type']=='3'}
        stops={r['stop_id']:dict(id=r['stop_id'],name=r['stop_name'],description=r.get('stop_desc',''),lat=float(r['stop_lat']),lon=float(r['stop_lon'])) for r in rows('stops')}
        trips={r['trip_id']:[r['route_id'],r['trip_headsign'],r['direction_id'],r['shape_id'],r['service_id']] for r in rows('trips') if r['route_id'] in lines}
        calls=collections.defaultdict(list)
        for r in rows('stop_times'):
            if r['trip_id'] in trips and r['stop_id'] in stops:
                calls[r['trip_id']].append((int(r['stop_sequence']),r['stop_id'],sec(r['arrival_time']),sec(r['departure_time'])))
        bystop=collections.defaultdict(list)
        headings={}; heading_patterns=set()
        scheduled_starts={}
        for tid,cs in calls.items():
            cs.sort()
            record_headings(stops,[c[1] for c in cs],headings,heading_patterns)
            start=cs[0][3]
            scheduled_starts[tid]=start
            for sequence,sid,arrival,departure in cs:
                bystop[sid].append([tid,arrival-start,sequence,departure-start])
        frequencies=collections.defaultdict(list)
        if 'frequencies.txt' in z.namelist():
            for r in rows('frequencies'):
                if r['trip_id'] in trips:
                    frequencies[r['trip_id']].append([sec(r['start_time']),sec(r['end_time']),int(r['headway_secs']),int(r.get('exact_times') or 0)])
        services={r['service_id']:[r['start_date'],r['end_date'],*[int(r[d]) for d in ['monday','tuesday','wednesday','thursday','friday','saturday','sunday']]] for r in (rows('calendar') if 'calendar.txt' in z.namelist() else [])}
        exceptions=collections.defaultdict(dict)
        if 'calendar_dates.txt' in z.namelist():
            for r in rows('calendar_dates'):
                exceptions[r['service_id']][r['date']]=int(r['exception_type'])
        wanted={t[3] for t in trips.values()}
        shapes=collections.defaultdict(list)
        for r in rows('shapes'):
            if r['shape_id'] in wanted:
                shapes[r['shape_id']].append([int(r['shape_pt_sequence']),float(r['shape_pt_lat']),float(r['shape_pt_lon'])])
        finalize_headings(stops,headings)
        data=dict(lines=lines,stops={sid:stops[sid] for sid in bystop},trips=trips,byStop=bystop,frequencies=frequencies,services=services,scheduledStarts={tid:start for tid,start in scheduled_starts.items() if tid not in frequencies},serviceExceptions=exceptions,shapes={k:[p[1:] for p in sorted(v)] for k,v in shapes.items()})
        output.parent.mkdir(parents=True,exist_ok=True)
        output.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
        print(f'Catálogo: {len(lines)} linhas, {len(bystop)} pontos; {output.stat().st_size/1048576:.1f} MiB')
if __name__=='__main__':
    generate(ROOT/'data/gtfs.zip',ROOT/'mobile/www/catalog.json')
