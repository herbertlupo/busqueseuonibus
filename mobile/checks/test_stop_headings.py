import pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from stop_headings import record_headings,finalize_headings

class StopHeadingTest(unittest.TestCase):
    def test_ordered_gtfs_stops_identify_opposite_travel_directions(self):
        stops={s:dict(lat=lat,lon=lon) for s,lat,lon in [('a',-23.5,-46.601),('b',-23.5,-46.6),('c',-23.5,-46.599),('d',-23.4999,-46.6)]}
        headings={};seen=set()
        record_headings(stops,['a','b','c'],headings,seen)
        record_headings(stops,['c','d','a'],headings,seen)
        finalize_headings(stops,headings)
        self.assertEqual(stops['b']['headings'],[90])
        self.assertEqual(stops['d']['headings'],[270])
        self.assertNotIn('headings',stops['a'])
    def test_turn_and_short_segment_are_not_guessed(self):
        stops={'a':dict(lat=0,lon=0),'b':dict(lat=.001,lon=0),'c':dict(lat=.001,lon=.001)}
        h={};record_headings(stops,['a','b','c'],h,set());self.assertEqual(h,{})
