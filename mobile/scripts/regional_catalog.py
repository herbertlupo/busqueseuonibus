from stop_headings import record_headings, finalize_headings
import csv, io, json, zipfile, collections, pathlib, re, urllib.request, math, unicodedata, statistics
from catalog import clean_gtfs_rows
URL='https://dadosabertos.artesp.sp.gov.br/dataset/92e8bb31-df66-4700-ad9a-42a48f04fb7f/resource/061f18c6-e294-42ca-92ce-52d3030ee12d/download/artesp_gtfs.zip'
def near_osasco(s):
    return -23.80 <= s['lat'] <= -23.36 and -46.92 <= s['lon'] <= -46.34
def download(path):
    if path.exists(): return
    path.parent.mkdir(parents=True,exist_ok=True)
    temp=path.with_suffix('.part')
    try:
        request=urllib.request.Request(URL,headers={'User-Agent':'BusqueSeuOnibus-GTFS/1.0'})
        with urllib.request.urlopen(request,timeout=90) as response,temp.open('wb') as out:
            import shutil
            shutil.copyfileobj(response,out)
        with zipfile.ZipFile(temp) as z:
            if z.testzip() is not None: raise ValueError('GTFS corrompido')
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)
def merge(c,source,provider='ARTESP',regional=True):
    prefix=provider.lower()+':'
    for k in ('lines','stops','trips','byStop','frequencies','services','scheduledStarts','serviceExceptions','shapes','scheduledDepartures','routeOnlyPaths','routeOnlyStops'):
        c.setdefault(k,{})
    with zipfile.ZipFile(source) as z:
        names={pathlib.PurePosixPath(n).name:n for n in z.namelist() if not n.endswith('/')}
        def rows(name):
            if name+'.txt' not in names:return
            with z.open(names[name+'.txt']) as raw:
                yield from clean_gtfs_rows(csv.DictReader(io.TextIOWrapper(raw,encoding='utf-8-sig',newline='')))
        def sec(s):
            h,m,s=map(int,s.split(':'))
            return h*3600+m*60+s
        agency={r.get('agency_id',''):r.get('agency_name',provider) for r in rows('agency')}
        raw_routes=list(rows('routes'))
        lines={r['route_id']:r for r in raw_routes if (r.get('route_type') or '').strip()=='3'}
        if provider=='ARTESP':
            for code in ('279','579'):
                print('ARTESP_RAW_'+code+' '+json.dumps([r for r in raw_routes if (r.get('route_short_name') or r.get('route_id') or '').strip()==code],ensure_ascii=False))
        stops={}
        for r in rows('stops'):
            try: lat,lon=float(r['stop_lat']),float(r['stop_lon'])
            except (ValueError,KeyError,TypeError):continue
            if not(math.isfinite(lat) and math.isfinite(lon) and -90<=lat<=90 and -180<=lon<=180):continue
            sid=prefix+r['stop_id']
            stops[r['stop_id']]={'id':sid,'name':r.get('stop_name') or sid,'description':r.get('stop_desc') or '','lat':lat,'lon':lon,'source':provider}
        trips={r['trip_id']:r for r in rows('trips') if r['route_id'] in lines}
        target={sid for sid,s in stops.items() if near_osasco(s)}
        wanted_routes=set(lines) if not regional else {rid for rid,r in lines.items() if 'osasco' in ((r.get('route_long_name') or '')+' '+(r.get('route_desc') or '')).lower()}
        if regional:
            for r in rows('stop_times'):
                if r.get('stop_id') in target and r.get('trip_id') in trips:
                    wanted_routes.add(trips[r['trip_id']]['route_id'])
        regional_shapes=set()
        if regional:
            for r in rows('shapes'):
                try: point={'lat':float(r['shape_pt_lat']),'lon':float(r['shape_pt_lon'])}
                except (ValueError,KeyError,TypeError):continue
                if near_osasco(point):regional_shapes.add(r['shape_id'])
            wanted_routes.update(t['route_id'] for t in trips.values() if t.get('shape_id') in regional_shapes)
            def metro_name(r):
                name=unicodedata.normalize('NFKD',(r.get('route_long_name') or '')+' '+(r.get('route_desc') or ''))
                name=''.join(ch for ch in name if not unicodedata.combining(ch)).lower()
                return bool(re.search(r'\b(?:diadema|sao paulo|santo andre|sao bernardo do campo|sao caetano do sul|maua|osasco|guarulhos|carapicuiba|barueri|taboao da serra|embu das artes|cotia|itapevi|jandira|ribeirao pires|rio grande da serra)\b',name))
            wanted_routes.update(rid for rid,r in lines.items() if metro_name(r))
        trips={tid:r for tid,r in trips.items() if r['route_id'] in wanted_routes}
        calls=collections.defaultdict(list)
        for r in rows('stop_times'):
            if r['trip_id'] not in trips or r['stop_id'] not in stops:continue
            try: a,d=sec(r['arrival_time']),sec(r['departure_time']); seq=int(r['stop_sequence'])
            except (KeyError,ValueError,TypeError):continue
            calls[r['trip_id']].append((seq,r['stop_id'],a,d))
        freq=collections.defaultdict(list)
        for r in rows('frequencies'):
            if r['trip_id'] in trips:
                freq[r['trip_id']].append([sec(r['start_time']),sec(r['end_time']),int(r['headway_secs']),int(r.get('exact_times') or 0)])
        patterns={}
        shape_durations=collections.defaultdict(list)
        headings={}; heading_patterns=set()
        used_routes=set();used_shapes=set();used_services=set();used_stops=set()
        for tid,cs in calls.items():
            cs.sort()
            if len(cs)<2:continue
            record_headings(stops,[x[1] for x in cs],headings,heading_patterns)
            r=trips[tid];start=cs[0][3]
            profile=tuple((sid,a-start,d-start) for _,sid,a,d in cs)
            shape=r.get('shape_id') or '';service=r['service_id']
            signature=(r['route_id'],r.get('trip_headsign') or '',r.get('direction_id') or '0',shape,service,profile,tid if freq[tid] else '')
            if signature in patterns:
                c['scheduledDepartures'][patterns[signature]].append(start)
                continue
            pattern=prefix+'trip:'+str(len(patterns))
            patterns[signature]=pattern
            if provider=='ARTESP' and shape and profile[-1][1]>=60:
                shape_durations[shape].append(profile[-1][1])
            rid=r['route_id'];used_routes.add(rid);used_shapes.add(shape);used_services.add(service)
            headsign=r.get('trip_headsign') or lines[rid].get('route_long_name') or rid
            c['trips'][pattern]=[prefix+rid,headsign,r.get('direction_id') or '0',prefix+shape,prefix+service]
            if freq[tid]:c['frequencies'][pattern]=freq[tid]
            else:c['scheduledDepartures'][pattern]=[start]
            for i,(sid,a,d) in enumerate(profile):
                used_stops.add(sid)
                c['byStop'].setdefault(prefix+sid,[]).append([pattern,a,i,d])
        if not used_routes:raise ValueError(provider+' sem itinerários válidos na região selecionada')
        route_only=wanted_routes-used_routes
        for tid,t in trips.items():
            rid=t['route_id'];shape=t.get('shape_id') or ''
            if rid not in route_only or not shape:continue
            used_shapes.add(shape)
            entry={'destination':t.get('trip_headsign') or lines[rid].get('route_long_name') or rid,'direction':t.get('direction_id') or '0','shape':prefix+shape}
            paths=c['routeOnlyPaths'].setdefault(prefix+rid,[])
            if entry not in paths:paths.append(entry)
        for r in rows('stop_times'):
            t=trips.get(r.get('trip_id'));sid=r.get('stop_id')
            if not t or t['route_id'] not in route_only or sid not in stops or not t.get('shape_id'):continue
            rid=t['route_id'];used_stops.add(sid)
            entry={'lineId':prefix+rid,'shape':prefix+t['shape_id'],'direction':t.get('direction_id') or '0','destination':t.get('trip_headsign') or lines[rid].get('route_long_name') or rid}
            links=c['routeOnlyStops'].setdefault(prefix+sid,[])
            if entry not in links:links.append(entry)
        for rid in used_routes|route_only:
            r=lines[rid];col=r.get('route_color') or ''
            c['lines'][prefix+rid]={'id':prefix+rid,'code':(r.get('route_short_name') or rid).strip(),'name':r.get('route_long_name') or rid,'color':'#'+col if re.fullmatch('[0-9a-fA-F]{6}',col) and col.lower() not in ('ffffff','000000') else '#294b9a','source':provider,'agency':agency.get(r.get('agency_id',''),provider),'scheduleAvailable':rid in used_routes}
        finalize_headings(stops,headings)
        for sid in used_stops:c['stops'][prefix+sid]=stops[sid]
        for r in rows('calendar'):
            if r['service_id'] in used_services:c['services'][prefix+r['service_id']]=[r['start_date'],r['end_date'],*[int(r[d]) for d in ('monday','tuesday','wednesday','thursday','friday','saturday','sunday')]]
        for r in rows('calendar_dates'):
            if r['service_id'] in used_services:c['serviceExceptions'].setdefault(prefix+r['service_id'],{})[r['date']]=int(r['exception_type'])
        for service in used_services:
            if prefix+service not in c['services'] and prefix+service not in c['serviceExceptions']:raise ValueError('Calendário ausente: '+service)
        shapes=collections.defaultdict(list)
        for r in rows('shapes'):
            if r['shape_id'] in used_shapes:shapes[r['shape_id']].append((int(r['shape_pt_sequence']),float(r['shape_pt_lat']),float(r['shape_pt_lon'])))
        for sid,pts in shapes.items():
            points=[[round(a,6),round(b,6)] for _,a,b in sorted(pts)]
            c['shapes'][prefix+sid]=points
            if shape_durations[sid]:
                meters=0
                for (lat1,lon1),(lat2,lon2) in zip(points,points[1:]):
                    a,b=math.radians(lat1),math.radians(lat2)
                    h=math.sin((b-a)/2)**2+math.cos(a)*math.cos(b)*math.sin(math.radians(lon2-lon1)/2)**2
                    meters+=6371000*2*math.asin(math.sqrt(min(1,h)))
                speeds=[meters/d for d in shape_durations[sid] if 2<=meters/d<=12]
                if speeds:c.setdefault('regionalShapeSpeeds',{})[prefix+sid]=round(statistics.median(speeds),3)
        for p in patterns.values():
            if p in c['scheduledDepartures']:c['scheduledDepartures'][p]=sorted(set(c['scheduledDepartures'][p]))
        stats={'source':provider,'lines':len(used_routes|route_only),'routeOnly':len(route_only),'stops':len(used_stops),'patterns':len(patterns),'trips':sum(len(cs)>=2 for cs in calls.values()),'url':URL if provider=='ARTESP' else None}
        c.setdefault('sources',{})[provider]=stats
        print('GTFS regional: '+json.dumps(stats,ensure_ascii=False))
        return stats
def augment(path,regional_path,municipal_path=None):
    c=json.loads(path.read_text(encoding='utf-8'))
    c.setdefault('sources',{})['SPTrans']={'source':'SPTrans','lines':len(c['lines']),'stops':len(c['stops'])}
    merge(c,regional_path)
    if municipal_path and municipal_path.exists():merge(c,municipal_path,'Osasco',False)
    path.write_text(json.dumps(c,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
