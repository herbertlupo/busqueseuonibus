import sys, pathlib, tempfile, zipfile, unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
from regional_catalog import merge
class Regional(unittest.TestCase):
    def test_merges_patterns_and_filters_routes(self):
        tables={
          'agency':'agency_id,agency_name\na,Teste\n',
          'routes':'route_id,agency_id,route_short_name,route_long_name,route_type\n1,a,001,Osasco Centro,3\n2,a,002,Outra cidade,3\n',
          'stops':'stop_id,stop_name,stop_lat,stop_lon\n1,A,-23.53,-46.78\n2,B,-23.55,-46.64\n3,C,-22.1,-47.1\n4,D,-22.2,-47.2\n',
          'trips':'route_id,service_id,trip_id,trip_headsign,direction_id,shape_id\n1,S,t1,B,0,A\n1,S,t2,B,0,A\n2,S,t3,D,0,B\n',
          'stop_times':'trip_id,arrival_time,departure_time,stop_id,stop_sequence\nt1,08:00:00,08:00:00,1,1\nt1,08:30:00,08:30:00,2,2\nt2,09:00:00,09:00:00,1,1\nt2,09:30:00,09:30:00,2,2\nt3,08:00:00,08:00:00,3,1\nt3,08:10:00,08:10:00,4,2\n',
          'calendar':'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nS,1,1,1,1,1,1,1,20260101,20261231\n',
          'shapes':'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\nA,-23.53,-46.78,1\nA,-23.55,-46.64,2\n'}
        with tempfile.TemporaryDirectory() as tmp:
            path=pathlib.Path(tmp)/'feed.zip'
            with zipfile.ZipFile(path,'w') as z:
                for name,data in tables.items():z.writestr(name+'.txt',data)
            c={'lines':{'1':{'code':'001'}},'stops':{'1':{'id':'1'}}}
            stats=merge(c,path)
            self.assertEqual(stats['lines'],1);self.assertEqual(stats['patterns'],1)
            self.assertEqual(c['scheduledDepartures']['artesp:trip:0'],[28800,32400])
            self.assertTrue(2<=c['regionalShapeSpeeds']['artesp:A']<=12)
            self.assertIn('1',c['lines']);self.assertIn('artesp:1',c['lines'])
            self.assertNotIn('artesp:2',c['lines']);self.assertIn('artesp:2',c['stops'])

    def test_keeps_circular_route_without_stop_times(self):
        tables={
          'routes':'route_id,agency_id,route_short_name,route_long_name,route_type\n1,a,051,Diadema Centro,3\n2,a,279,Diadema Metro Sao Judas,3\n3,a,999,Outra cidade,3\n',
          'agency':'agency_id,agency_name\na,Teste\n',
          'stops':'stop_id,stop_name,stop_lat,stop_lon\n1,A,-23.53,-46.78\n2,B,-23.55,-46.64\n',
          'trips':'route_id,service_id,trip_id,trip_headsign,direction_id,shape_id\n1,S,t1,B,0,A\n2,S,t2,Diadema,0,B\n',
          'stop_times':'trip_id,arrival_time,departure_time,stop_id,stop_sequence\nt1,08:00:00,08:00:00,1,1\nt1,08:20:00,08:20:00,2,2\n',
          'calendar':'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nS,1,1,1,1,1,1,1,20260101,20261231\n',
          'shapes':'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\nB,-23.69,-46.62,1\nB,-23.63,-46.64,2\n'}
        with tempfile.TemporaryDirectory() as tmp:
            path=pathlib.Path(tmp)/'feed.zip'
            with zipfile.ZipFile(path,'w') as z:
                for name,data in tables.items():z.writestr(name+'.txt',data)
            c={}
            stats=merge(c,path)
            self.assertEqual(stats['routeOnly'],1)
            self.assertFalse(c['lines']['artesp:2']['scheduleAvailable'])
            self.assertEqual(c['routeOnlyPaths']['artesp:2'][0]['shape'],'artesp:B')
            self.assertEqual(len(c['shapes']['artesp:B']),2)
            self.assertNotIn('artesp:3',c['lines'])
            self.assertFalse(any(t[0]=='artesp:2' for t in c['trips'].values()))
