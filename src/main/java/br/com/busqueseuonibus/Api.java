package br.com.busqueseuonibus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import java.time.ZonedDateTime;
import java.util.*;
@RestController @RequestMapping("/api/v1")
public class Api {
 final Catalog catalog; final OlhoVivo live;
 Api(Catalog c,OlhoVivo l){catalog=c;live=l;}
 @GetMapping("/catalog") public Object catalog(){return catalog.stats();}
 @GetMapping("/status") public Object status(){return live.health();}
 @GetMapping("/metrics") public Object metrics(){return live.metrics();}
 @org.springframework.beans.factory.annotation.Value("${diagnostics.enabled:false}") boolean diagnosticsEnabled;
 @GetMapping("/diagnose") public Object diagnose(){if(!diagnosticsEnabled)throw new ResponseStatusException(HttpStatus.NOT_FOUND);return live.diagnose();}
 @GetMapping("/stops/nearby") public Object nearby(@RequestParam double lat,@RequestParam double lon){bounds(lat,lon,lat,lon);return catalog.nearby(lat,lon,2);}
 @GetMapping("/lines") public Object search(@RequestParam(defaultValue="") String query){return catalog.search(query);}
 @GetMapping("/stops") public Object stops(@RequestParam double south,@RequestParam double west,@RequestParam double north,@RequestParam double east,@RequestParam(required=false) String line){bounds(south,west,north,east);if(north-south>.15||east-west>.15)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Aproxime o mapa");return catalog.viewport(south,west,north,east,line);}
 @GetMapping("/stops/{id}") public Object stop(@PathVariable String id){return Map.of("stop",find(id),"lines",catalog.stopLines(id,ZonedDateTime.now(Catalog.ZONE)));}
 @GetMapping("/stops/{id}/arrivals") public Object arrivals(@PathVariable String id){return live.arrivals(find(id),catalog.routesAtStop.getOrDefault(id,Set.of()));}
 @GetMapping("/lines/{id}/route") public Object path(@PathVariable String id,@RequestParam(defaultValue="false") boolean withStops){return withStops?catalog.itineraries(id):catalog.paths(id);}
 @GetMapping("/vehicles") public Object vehicles(@RequestParam(required=false) String line,@RequestParam(required=false) String prefix,@RequestParam(defaultValue="-90") double south,@RequestParam(defaultValue="-180") double west,@RequestParam(defaultValue="90") double north,@RequestParam(defaultValue="180") double east){bounds(south,west,north,east);return live.vehicles(line,prefix,south,west,north,east);}
 @GetMapping("/official-stops") public Object officialStops(@RequestParam double south,@RequestParam double west,@RequestParam double north,@RequestParam double east){bounds(south,west,north,east);return live.officialStops(south,west,north,east);}
 @GetMapping("/official-stops/{id}/arrivals") public Object officialArrivals(@PathVariable String id){return live.officialArrivals(id);}
 private Catalog.Stop find(String id){var s=catalog.stops.get(id);if(s==null)throw new ResponseStatusException(HttpStatus.NOT_FOUND);return s;}
 private void bounds(double s,double w,double n,double e){if(!Double.isFinite(s)||!Double.isFinite(w)||!Double.isFinite(n)||!Double.isFinite(e)||s>n||w>e||s< -90||n>90||w< -180||e>180)throw new ResponseStatusException(HttpStatus.BAD_REQUEST);}
}
