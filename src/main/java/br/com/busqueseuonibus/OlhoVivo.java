package br.com.busqueseuonibus;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;

@Service
public class OlhoVivo {
 record Cached(JsonNode data,Instant at){}
 static final class EndpointStats { long count,errors,cacheHits; int failures; Instant openUntil=Instant.EPOCH; final ArrayDeque<Long> latencies=new ArrayDeque<>(); }
 final Map<String,EndpointStats> stats=new LinkedHashMap<>();
 static String endpoint(String path){return path.split("\\?",2)[0];}
 static long ttl(String path){return path.startsWith("/Posicao")?15:path.startsWith("/Previsao")?30:21600;}
 private EndpointStats stats(String path){return stats.computeIfAbsent(endpoint(path),k->new EndpointStats());}
 public synchronized Map<String,Object> metrics(){Map<String,Object> byEndpoint=new LinkedHashMap<>();long count=0,errors=0;for(var entry:stats.entrySet()){var s=entry.getValue();var times=new ArrayList<>(s.latencies);Collections.sort(times);Map<String,Object> m=new LinkedHashMap<>();m.put("count",s.count);m.put("errors",s.errors);m.put("cacheHits",s.cacheHits);m.put("p95Ms",times.isEmpty()?null:times.get((int)Math.ceil(times.size()*.95)-1));m.put("sampleCount",times.size());m.put("circuitOpen",s.openUntil.isAfter(Instant.now()));byEndpoint.put(entry.getKey(),m);count+=s.count;errors+=s.errors;}return Map.of("total",count,"errors",errors,"byEndpoint",byEndpoint);}
 public record Vehicle(String prefix,String line,String destination,int direction,double lat,double lon,String capturedAt){}
 public record Arrival(String code,String destination,int direction,String prefix,String time,String capturedAt){}
 public record Result(String status,String reference,List<Arrival> arrivals){}
 public record Fleet(String status,String reference,List<Vehicle> vehicles){}
 final String token; final JsonMapper mapper; final HttpClient http; boolean authenticated=false; volatile int loginStatus=0; volatile String loginBody=null; volatile Instant loginAt=null; volatile String lastError=null; final Map<String,Cached> cache=new LinkedHashMap<>(32,.75f,true);
 OlhoVivo(@Value("${sptrans.token}")String token,JsonMapper mapper){this.token=token;this.mapper=mapper;this.http=HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).connectTimeout(Duration.ofSeconds(8)).build();}
 private HttpResponse<String> request(String path,boolean post)throws Exception{
  var s=stats(path);if(s.openUntil.isAfter(Instant.now()))throw new IllegalStateException("CIRCUIT_OPEN");
  boolean halfOpen=!s.openUntil.equals(Instant.EPOCH);
  for(int attempt=0;attempt<3;attempt++){
   long started=System.nanoTime();s.count++;HttpResponse<String> response=null;String reason=null;long retryAfter=60;
   try{
    var b=HttpRequest.newBuilder(URI.create("https://api.olhovivo.sptrans.com.br/v2.1"+path)).timeout(Duration.ofSeconds(10)).header("Accept","application/json");
    response=http.send(post?b.POST(HttpRequest.BodyPublishers.ofString("")).build():b.GET().build(),HttpResponse.BodyHandlers.ofString());
    int code=response.statusCode();
    if(code==429){reason="RATE_LIMITED";String retry=response.headers().firstValue("Retry-After").orElse("");try{retryAfter=Math.max(60,Long.parseLong(retry));}catch(NumberFormatException ignored){try{retryAfter=Math.max(60,Duration.between(Instant.now(),ZonedDateTime.parse(retry,java.time.format.DateTimeFormatter.RFC_1123_DATE_TIME).toInstant()).getSeconds());}catch(Exception ignoredDate){}}}
    else if(code>=500&&code<=599)reason="SERVER_ERROR";
    else {s.failures=0;s.openUntil=Instant.EPOCH;if(code!=200)s.errors++;return response;}
   }catch(java.io.IOException e){reason="NETWORK";}
   finally{if(reason!=null)s.errors++;s.latencies.addLast((System.nanoTime()-started)/1000000);if(s.latencies.size()>200)s.latencies.removeFirst();}
   s.failures++;
   if("RATE_LIMITED".equals(reason)||s.failures>=5||halfOpen){s.openUntil=Instant.now().plusSeconds(retryAfter);throw new IllegalStateException(reason);}
   if(attempt==2)throw new IllegalStateException(reason);
   Thread.sleep(300L*(1L<<attempt)+java.util.concurrent.ThreadLocalRandom.current().nextInt(500));
  }
  throw new IllegalStateException("UNAVAILABLE");
 }
 private void auth()throws Exception{if(token.isBlank())throw new IllegalStateException("TOKEN_MISSING");var r=request("/Login/Autenticar?token="+URLEncoder.encode(token,StandardCharsets.UTF_8),true);loginStatus=r.statusCode();loginBody=r.body()==null?null:r.body().strip();loginAt=Instant.now();authenticated=r.statusCode()==200&&"true".equals(loginBody);if(!authenticated)throw new IllegalStateException("AUTH_FAILED");}
 synchronized JsonNode get(String path)throws Exception{var c=cache.get(path);if(c!=null&&c.at().plusSeconds(ttl(path)).isAfter(Instant.now())){stats(path).cacheHits++;return c.data();}if(!authenticated)auth();var r=request(path,false);if(r.statusCode()==401||r.statusCode()==403){authenticated=false;auth();r=request(path,false);}if(r.statusCode()!=200)throw new IllegalStateException("HTTP_"+r.statusCode());var data=mapper.readTree(r.body());if(data==null||data.isNull())throw new IllegalStateException("EMPTY");cache.put(path,new Cached(data,Instant.now()));while(cache.size()>256)cache.remove(cache.keySet().iterator().next());return data;}
 public String status(){try{get("/Posicao");return "ONLINE";}catch(Exception e){return error(e);}}
 public Map<String,Object> health(){
  Map<String,Object> result=new LinkedHashMap<>();
  try{
   var root=get("/Posicao");
   result.put("olhoVivo","ONLINE");
   result.put("reference",root.path("hr").asString(""));
   Instant latest=null,limit=Instant.now().plusSeconds(15);
   for(var line:root.path("l"))for(var vehicle:line.path("vs")){
    try{
     Instant captured=Instant.parse(vehicle.path("ta").asString(""));
     if(!captured.isAfter(limit)&&(latest==null||captured.isAfter(latest)))latest=captured;
    }catch(java.time.format.DateTimeParseException ignored){}
   }
   result.put("latestCapturedAt",latest==null?null:latest.toString());
  }catch(Exception e){result.put("olhoVivo",error(e));}
  return result;
 }
 String error(Exception e){if(e instanceof InterruptedException)Thread.currentThread().interrupt();String m=e.getMessage();lastError=m!=null&&m.matches("[A-Z_0-9]+")?m:e.getClass().getSimpleName();return token.isBlank()?"TOKEN_MISSING":"AUTH_FAILED".equals(m)?"AUTH_FAILED":"UNAVAILABLE";}
 public Fleet vehicles(String line,String prefix,double south,double west,double north,double east){try{var root=get("/Posicao");List<Vehicle> v=new ArrayList<>();for(var l:root.path("l")){String code=l.path("c").asString("");if(line!=null&&!line.isBlank()&&!line.equalsIgnoreCase(code))continue;for(var x:l.path("vs")){String p=x.path("p").asString("");if(prefix!=null&&!prefix.isBlank()&&!p.equals(prefix))continue;double lat=x.path("py").asDouble(Double.NaN),lon=x.path("px").asDouble(Double.NaN);if(Double.isFinite(lat)&&Double.isFinite(lon)&&lat>=south&&lat<=north&&lon>=west&&lon<=east){String dest=l.path("lt0").asString("");v.add(new Vehicle(p,code,dest,l.path("sl").asInt(0),lat,lon,x.path("ta").asString("")));}}}return new Fleet("ONLINE",root.path("hr").asString(""),v);}catch(Exception e){return new Fleet(error(e),null,List.of());}}
 public record OfficialStops(String status,List<Catalog.Stop> stops){}
 private List<Catalog.Stop> corridorStops=List.of(); private Instant corridorAt=Instant.EPOCH;
 public synchronized OfficialStops officialStops(double south,double west,double north,double east){try{if(corridorAt.plus(Duration.ofHours(6)).isBefore(Instant.now())){Map<String,Catalog.Stop> all=new HashMap<>();for(var c:get("/Corredor")){for(var p:get("/Parada/BuscarParadasPorCorredor?codigoCorredor="+c.path("cc").asInt(0))){String id=p.path("cp").asString("");double lat=p.path("py").asDouble(Double.NaN),lon=p.path("px").asDouble(Double.NaN);if(id.matches("[0-9]+")&&Double.isFinite(lat)&&Double.isFinite(lon))all.put(id,new Catalog.Stop(id,p.path("np").asString(""),p.path("ed").asString(""),lat,lon));}}corridorStops=List.copyOf(all.values());corridorAt=Instant.now();}return new OfficialStops("ONLINE",corridorStops.stream().filter(s->s.lat()>=south&&s.lat()<=north&&s.lon()>=west&&s.lon()<=east).toList());}catch(Exception e){return new OfficialStops(error(e),List.of());}}
 public Result officialArrivals(String id){if(!id.matches("[0-9]+"))return new Result("NO_VERIFIED_STOP",null,List.of());try{var root=get("/Previsao/Parada?codigoParada="+id);var p=root.path("p");if(!id.equals(p.path("cp").asString("")))return new Result("NO_VERIFIED_STOP",null,List.of());List<Arrival> a=new ArrayList<>();for(var l:p.path("l"))for(var x:l.path("vs"))a.add(new Arrival(l.path("c").asString(""),l.path("lt0").asString(""),l.path("sl").asInt(0),x.path("p").asString(""),x.path("t").asString(""),x.path("ta").asString("")));return new Result(a.isEmpty()?"NO_PREDICTION":"ONLINE",root.path("hr").asString(""),a);}catch(Exception e){return new Result(error(e),null,List.of());}}
 public Result arrivals(Catalog.Stop stop,Set<String> allowed){try{if(!stop.id().matches("[0-9]+"))return new Result("NO_VERIFIED_STOP",null,List.of());var root=get("/Previsao/Parada?codigoParada="+stop.id());var p=root.path("p");double lat=p.path("py").asDouble(Double.NaN),lon=p.path("px").asDouble(Double.NaN);if(!p.path("cp").asString("").equals(stop.id())||!Double.isFinite(lat)||!Double.isFinite(lon)||Catalog.distance(stop.lat(),stop.lon(),lat,lon)>25)return new Result("NO_VERIFIED_STOP",null,List.of());List<Arrival> a=new ArrayList<>();for(var l:p.path("l")){if(!allowed.contains(l.path("c").asString("")))continue;for(var x:l.path("vs")){String dest=l.path("lt0").asString("");a.add(new Arrival(l.path("c").asString(""),dest,l.path("sl").asInt(0),x.path("p").asString(""),x.path("t").asString(""),x.path("ta").asString("")));}}return new Result(a.isEmpty()?"NO_PREDICTION":"ONLINE",root.path("hr").asString(""),a);}catch(Exception e){return new Result(error(e),null,List.of());}}
 public java.util.Map<String,Object> diagnose(){var m=new java.util.LinkedHashMap<String,Object>();m.put("tokenConfigured",!token.isBlank());m.put("authenticated",authenticated);m.put("lastLoginStatus",loginStatus);m.put("lastLoginBody",loginBody);m.put("lastLoginAt",loginAt==null?null:loginAt.toString());m.put("lastError",lastError);m.put("cacheEntries",cache.size());m.put("generatedAt",Instant.now().toString());return m;}
}
