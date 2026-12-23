package br.com.busqueseuonibus;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.text.Normalizer;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.function.Consumer;
import java.util.zip.ZipFile;

/** Immutable after startup; no external dependencies. GTFS frequency windows are not exact ETAs. */
public final class Catalog {
 public record Line(String id,String code,String name,String color) {}
 public record Stop(String id,String name,String description,double lat,double lon) {}
 public record Trip(String id,String route,String service,String destination,String direction,String shape) {}
 public record Call(String trip,String stop,int sequence,int arrival,int departure) {}
 public record Frequency(int start,int end,int seconds) {}
 public record Service(boolean[] days,LocalDate start,LocalDate end) {boolean active(LocalDate d){return !d.isBefore(start)&&!d.isAfter(end)&&days[d.getDayOfWeek().getValue()-1];}}
 public record StopLine(String id,String code,String name,String destination,String direction,Integer headwayMinutes,String windowStart,String windowEnd,String color) {}
 public record ShapePoint(int sequence,double lat,double lon) {}
 public record PathView(String destination,String direction,List<List<Double>> points) {}
 public record ItineraryView(String destination,String direction,List<List<Double>> points,List<Stop> stops) {}
 final Map<String,Line> lines=new TreeMap<>(); final Map<String,Stop> stops=new HashMap<>(); final Map<String,Trip> trips=new HashMap<>(); final Map<String,List<Call>> calls=new HashMap<>(), byStop=new HashMap<>(); final Map<String,List<Frequency>> frequencies=new HashMap<>(); final Map<String,Service> services=new HashMap<>(); final Map<String,List<ShapePoint>> shapes=new HashMap<>();
 final Map<String,Set<String>> routesAtStop=new HashMap<>();
 static final ZoneId ZONE=ZoneId.of("America/Sao_Paulo");
 public Catalog(Path file) throws IOException {
 try(ZipFile z=new ZipFile(file.toFile())){
 read(z,"routes",r->{if(r.get("route_type").equals("3")) lines.put(r.get("route_id"),new Line(r.get("route_id"),r.get("route_short_name"),r.get("route_long_name"),routeColor(r.get("route_color"))));});
 read(z,"stops",r->stops.put(r.get("stop_id"),new Stop(r.get("stop_id"),r.get("stop_name"),r.get("stop_desc"),Double.parseDouble(r.get("stop_lat")),Double.parseDouble(r.get("stop_lon")))));
 read(z,"trips",r->{if(lines.containsKey(r.get("route_id"))) trips.put(r.get("trip_id"),new Trip(r.get("trip_id"),r.get("route_id"),r.get("service_id"),r.get("trip_headsign"),r.get("direction_id"),r.get("shape_id")));});
 read(z,"stop_times",r->{String t=r.get("trip_id"),s=r.get("stop_id"); if(trips.containsKey(t)&&stops.containsKey(s)){Call c=new Call(t,s,Integer.parseInt(r.get("stop_sequence")),seconds(r.get("arrival_time")),seconds(r.get("departure_time")));calls.computeIfAbsent(t,k->new ArrayList<>()).add(c);byStop.computeIfAbsent(s,k->new ArrayList<>()).add(c);routesAtStop.computeIfAbsent(s,k->new HashSet<>()).add(trips.get(t).route());}});
 calls.values().forEach(v->v.sort(Comparator.comparingInt(Call::sequence))); stops.keySet().retainAll(byStop.keySet());
 read(z,"frequencies",r->{String t=r.get("trip_id");if(trips.containsKey(t))frequencies.computeIfAbsent(t,k->new ArrayList<>()).add(new Frequency(seconds(r.get("start_time")),seconds(r.get("end_time")),Integer.parseInt(r.get("headway_secs"))));});
 read(z,"calendar",r->{boolean[] d=new boolean[7];String[] keys={"monday","tuesday","wednesday","thursday","friday","saturday","sunday"};for(int i=0;i<7;i++)d[i]="1".equals(r.get(keys[i]));services.put(r.get("service_id"),new Service(d,LocalDate.parse(r.get("start_date"),DateTimeFormatter.BASIC_ISO_DATE),LocalDate.parse(r.get("end_date"),DateTimeFormatter.BASIC_ISO_DATE)));});
 Set<String> wanted=new HashSet<>();trips.values().forEach(t->wanted.add(t.shape()));
 read(z,"shapes",r->{String id=r.get("shape_id");if(wanted.contains(id)) shapes.computeIfAbsent(id,k->new ArrayList<>()).add(new ShapePoint(Integer.parseInt(r.get("shape_pt_sequence")),Double.parseDouble(r.get("shape_pt_lat")),Double.parseDouble(r.get("shape_pt_lon"))));});
 shapes.values().forEach(v->v.sort(Comparator.comparingInt(ShapePoint::sequence)));
 }}
 static String routeColor(String value){return value!=null&&value.matches("[0-9A-Fa-f]{6}")?"#"+value.toUpperCase(Locale.ROOT):null;}
 public List<Stop> nearby(double lat,double lon,int limit){return stops.values().stream().sorted(Comparator.comparingDouble(s->distance(lat,lon,s.lat(),s.lon()))).limit(limit).toList();}
 static int seconds(String s){String[] a=s.split(":");return Integer.parseInt(a[0])*3600+Integer.parseInt(a[1])*60+Integer.parseInt(a[2]);}
 static String norm(String s){return Normalizer.normalize(s,Normalizer.Form.NFD).replaceAll("\\p{M}","").toLowerCase(Locale.ROOT);}
 static List<String> csv(String s){List<String> out=new ArrayList<>();StringBuilder b=new StringBuilder();boolean q=false;for(int i=0;i<s.length();i++){char c=s.charAt(i);if(c=='"'){if(q&&i+1<s.length()&&s.charAt(i+1)=='"'){b.append('"');i++;}else q=!q;}else if(c==','&&!q){out.add(b.toString());b.setLength(0);}else b.append(c);}out.add(b.toString());return out;}
 static void read(ZipFile z,String n,Consumer<Map<String,String>> fn)throws IOException{var e=z.getEntry(n+".txt");if(e==null)throw new IOException("GTFS sem "+n);try(var r=new BufferedReader(new InputStreamReader(z.getInputStream(e),StandardCharsets.UTF_8))){var h=csv(r.readLine().replace("\uFEFF",""));String row;while((row=r.readLine())!=null){var v=csv(row);if(v.size()!=h.size())throw new IOException("CSV inválido: "+n);Map<String,String> m=new HashMap<>();for(int i=0;i<h.size();i++)m.put(h.get(i),v.get(i));fn.accept(m);}}}
 public List<Line> search(String query){String q=norm(query.strip());if(q.isEmpty())return List.of();return lines.values().stream().filter(l->norm(l.code()+" "+l.name()).contains(q)||norm(l.code().replace("-","")).equals(q)).sorted(Comparator.comparingInt((Line l)->norm(l.code()).equals(q)?0:norm(l.code()).startsWith(q)?1:2).thenComparing(Line::code)).limit(40).toList();}
 public List<Stop> viewport(double south,double west,double north,double east,String route){return stops.values().stream().filter(s->s.lat()>=south&&s.lat()<=north&&s.lon()>=west&&s.lon()<=east&&(route==null||route.isBlank()||routesAtStop.get(s.id()).contains(route))).sorted(Comparator.comparing(Stop::id)).limit(3000).toList();}
 public List<StopLine> stopLines(String stop,ZonedDateTime now){Map<String,StopLine> out=new TreeMap<>();Map<String,Long> best=new HashMap<>();for(Call call:byStop.getOrDefault(stop,List.of())){Trip t=trips.get(call.trip());Line l=lines.get(t.route());String key=l.id()+"|"+t.direction()+"|"+t.destination();out.putIfAbsent(key,new StopLine(l.id(),l.code(),l.name(),t.destination(),t.direction(),null,null,null,l.color()));Service service=services.get(t.service());if(service==null)continue;int offset=call.arrival()-calls.get(t.id()).getFirst().departure();for(int day=-1;day<=1;day++){LocalDate date=now.toLocalDate().plusDays(day);if(!service.active(date))continue;ZonedDateTime base=date.atStartOfDay(ZONE);for(Frequency f:frequencies.getOrDefault(t.id(),List.of())){if(f.seconds()<=0||f.end()<=f.start())continue;var start=base.plusSeconds(f.start()+offset);var end=base.plusSeconds(f.end()+offset);if(!end.isAfter(now))continue;long score=Math.max(0,Duration.between(now,start).toSeconds());if(score<best.getOrDefault(key,Long.MAX_VALUE)){best.put(key,score);out.put(key,new StopLine(l.id(),l.code(),l.name(),t.destination(),t.direction(),(f.seconds()+59)/60,start.toOffsetDateTime().toString(),end.toOffsetDateTime().toString(),l.color()));}}}}return new ArrayList<>(out.values());}
 public List<PathView> paths(String line){return trips.values().stream().filter(t->t.route().equals(line)).sorted(Comparator.comparing(Trip::id)).map(t->new PathView(t.destination(),t.direction(),shapes.getOrDefault(t.shape(),List.of()).stream().map(p->List.of(p.lat(),p.lon())).toList())).toList();}
 public List<ItineraryView> itineraries(String line){
  Map<List<?>,ItineraryView> result=new LinkedHashMap<>();
  for(Trip t:trips.values().stream().filter(t->t.route().equals(line)).sorted(Comparator.comparing(Trip::id)).toList()){
   List<Stop> points=calls.getOrDefault(t.id(),List.of()).stream().map(c->stops.get(c.stop())).filter(Objects::nonNull).toList();
   List<?> key=List.of(t.destination(),t.direction(),t.shape(),points.stream().map(Stop::id).toList());
   if(!result.containsKey(key))result.put(key,new ItineraryView(t.destination(),t.direction(),shapes.getOrDefault(t.shape(),List.of()).stream().map(p->List.of(p.lat(),p.lon())).toList(),points));
  }
  return new ArrayList<>(result.values());
 }
 public Map<String,Integer> stats(){return Map.of("lines",lines.size(),"stops",stops.size(),"trips",trips.size(),"shapes",shapes.size());}
 static double distance(double lat,double lon,double lat2,double lon2){double a=Math.pow(Math.sin(Math.toRadians(lat2-lat)/2),2)+Math.cos(Math.toRadians(lat))*Math.cos(Math.toRadians(lat2))*Math.pow(Math.sin(Math.toRadians(lon2-lon)/2),2);return 6371000*2*Math.asin(Math.sqrt(Math.min(1,a)));}
}
