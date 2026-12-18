package br.com.lupotec.busqueseuonibus;

import java.util.*;

final class BusMatch {
    static final long CONFIRM_MS=20000, MAX_GAP=75000, MAX_AGE=60000;
    static final class Fix {
        final double lat,lon; final long time; final float accuracy;
        Fix(double lat,double lon,long time,float accuracy){this.lat=lat;this.lon=lon;this.time=time;this.accuracy=accuracy;}
    }
    static final class Vehicle {
        final String id; final Fix fix;
        Vehicle(String id,double lat,double lon,long time){this.id=id;this.fix=new Fix(lat,lon,time,0);}
    }
    static final class Match {
        final String id; final long from,to; final boolean boarding;
        Match(String id,long from,long to,boolean boarding){this.id=id;this.from=from;this.to=to;this.boarding=boarding;}
    }
    private static final class Track {
        Fix first,phone,bus; long start; int samples=1; double moved=0;
        Track(Fix p,Fix b){first=phone=p;bus=b;start=b.time;}
    }
    private final Map<String,Track> tracks=new HashMap<>();
    private String locked=null;
    private long lastVerified=-1,observed=0;
    String locked(){return locked;}
    long observed(){return observed;}
    long lastVerified(){return lastVerified;}
    static double dist(Fix a,Fix b){return TripProgress.distance(a.lat,a.lon,b.lat,b.lon);}
    private static Fix at(List<Fix> history,long time){
        Fix best=null;long delta=Long.MAX_VALUE;
        for(Fix f:history){long d=Math.abs(f.time-time);if(f.accuracy>0&&f.accuracy<=40&&d<delta){delta=d;best=f;}}
        return delta<=5000?best:null;
    }
    private static boolean aligned(Fix a,Fix b,Fix c,Fix d){
        double bus=dist(a,b),phone=dist(c,d);
        if(bus<20&&phone<20)return true;
        if(bus<12||phone<12||Math.abs(bus-phone)>Math.max(40,bus*.45))return false;
        double scale=Math.cos(Math.toRadians((c.lat+d.lat)/2));
        double x=(b.lon-a.lon)*scale,y=b.lat-a.lat,u=(d.lon-c.lon)*scale,v=d.lat-c.lat;
        double denom=Math.hypot(x,y)*Math.hypot(u,v);
        return denom>0&&(x*u+y*v)/denom>=.8;
    }
    Match update(List<Vehicle> fleet,List<Fix> history,long now,Fix boarding){return update(fleet,history,now,boarding,null);}
    Match update(List<Vehicle> fleet,List<Fix> history,long now,Fix boarding,TripProgress route){
        observed=0;Set<String> nearby=new HashSet<>();List<String> ready=new ArrayList<>();
        for(Vehicle v:fleet){
            if(locked!=null&&!locked.equals(v.id))continue;
            long age=now-v.fix.time;if(age<0||age>MAX_AGE)continue;
            Fix p=at(history,v.fix.time);
            if(p==null||dist(p,v.fix)>50||(route!=null&&!route.onItinerary(p.lat,p.lon,p.accuracy))){tracks.remove(v.id);continue;}
            nearby.add(v.id);Track t=tracks.get(v.id);
            if(t!=null&&v.fix.time<=t.bus.time)continue; // duplicates do not count
            if(t==null||v.fix.time-t.bus.time>MAX_GAP||!aligned(t.bus,v.fix,t.phone,p)){
                if(locked!=null||route!=null||dist(p,boarding)<=200)tracks.put(v.id,new Track(p,v.fix));else tracks.remove(v.id);
                continue;
            }
            if(v.fix.time-t.bus.time<8000)continue;
            t.moved+=dist(t.bus,v.fix);t.bus=v.fix;t.phone=p;t.samples++;
            if(locked!=null){
                long from=lastVerified>=0&&lastVerified>=t.start-MAX_GAP?Math.max(lastVerified,t.start):t.start;
                lastVerified=v.fix.time;return new Match(v.id,from,v.fix.time,false);
            }
            observed=Math.max(observed,v.fix.time-t.start);
            if(t.samples>=3&&v.fix.time-t.start>=CONFIRM_MS&&t.moved>=65&&dist(t.first,p)>=50)ready.add(v.id);
        }
        tracks.keySet().retainAll(nearby);
        if(locked==null&&nearby.size()==1&&ready.size()==1){
            locked=ready.get(0);Track t=tracks.get(locked);lastVerified=t.bus.time;
            return new Match(locked,t.start,t.bus.time,true);
        }
        return null;
    }
    void gap(){tracks.clear();observed=0;} // never silently switch to another bus
}
