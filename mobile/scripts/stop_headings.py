"""Conservative direction evidence from ordered GTFS stop sequences."""
import math

def _bearing(a,b):
    y=(b['lat']-a['lat'])*111195
    x=(b['lon']-a['lon'])*111195*math.cos(math.radians((a['lat']+b['lat'])/2))
    if not 20 <= math.hypot(x,y) <= 1500:
        return None
    return math.degrees(math.atan2(x,y))%360

def _diff(a,b):
    return abs((a-b+180)%360-180)

def record_headings(stops, ids, headings, seen):
    key=tuple(ids)
    if key in seen:return
    seen.add(key)
    for i,sid in enumerate(ids):
        p=stops[sid]
        before=_bearing(stops[ids[i-1]],p) if i else None
        after=_bearing(p,stops[ids[i+1]]) if i+1<len(ids) else None
        # At corners and termini there is no reliable straight-road bearing.
        if before is None or after is None or _diff(before,after)>45:continue
        x=math.sin(math.radians(before))+math.sin(math.radians(after))
        y=math.cos(math.radians(before))+math.cos(math.radians(after))
        h=math.degrees(math.atan2(x,y))%360
        headings.setdefault(sid,set()).add(int(round(h/15))*15%360)

def finalize_headings(stops,headings):
    for sid,values in headings.items():
        if values:stops[sid]['headings']=sorted(values)
