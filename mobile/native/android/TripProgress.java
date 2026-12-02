package br.com.lupotec.busqueseuonibus;

final class TripProgress {
    private final double[] lat, lon;
    private int last=0, candidate=-1, hits=0;
    private long lastFix=-1;
    private double previousLat,previousLon;
    private float previousAccuracy;
    private long boardingFix=-1, anchorFix=-1, nearFix=-1, movingFix=-1;
    private double boardingAlong, boardingLat, boardingLon, anchorAlong, anchorLat, anchorLon;
    private int movingHits, routeCandidate=-1, routeHits;
    private double routePrevious=-1;
    private long routeFix=-1;
    private static final class Projection {
        double off=Double.MAX_VALUE,along=0; int segment=-1;
    }
    private Projection project(double a,double b,int from,int to){
        Projection p=new Projection();double total=0;
        for(int i=0;i<lat.length-1;i++){
            double scale=Math.cos(Math.toRadians(lat[i]));
            double x=(b-lon[i])*scale*111195,y=(a-lat[i])*111195;
            double u=(lon[i+1]-lon[i])*scale*111195,v=(lat[i+1]-lat[i])*111195;
            double length=Math.hypot(u,v);if(length<1)continue;
            if(i>=from&&i<=to){
                double t=Math.max(0,Math.min(1,(x*u+y*v)/(length*length)));
                double off=Math.hypot(x-t*u,y-t*v);
                if(off<p.off){p.off=off;p.along=total+t*length;p.segment=i;}
            }
            total+=length;
        }return p;
    }
    boolean onItinerary(double a,double b,float accuracy){
        Projection q=project(a,b,0,lat.length-2);
        return q.segment>=0&&q.off<=Math.max(45,accuracy+20);
    }
    // After corroborated boarding, recover the current segment even far beyond stop 12.
    // Require two forward, unambiguous positions before advancing the initial index.
    boolean initializeFromRoute(double a,double b,float accuracy,double c,double d,float secondAccuracy){
        if(accuracy<=0||secondAccuracy<=0||accuracy>45||secondAccuracy>45)return false;
        Projection p=project(a,b,0,lat.length-2),q=project(c,d,0,lat.length-2);
        if(p.segment<0||q.segment<0||q.segment<=last||p.off>Math.max(30,accuracy)||q.off>Math.max(30,secondAccuracy)||q.along<p.along+12)return false;
        Projection earlier=project(c,d,0,q.segment-2),later=project(c,d,q.segment+2,lat.length-2);
        if(Math.min(earlier.off,later.off)<q.off+12)return false;
        last=q.segment;candidate=-1;hits=0;routeCandidate=-1;routeHits=0;return true;
    }
    boolean detectBoarding(double a,double b,float accuracy,long fix){return detectBoarding(a,b,accuracy,fix,-1);}
    boolean detectBoarding(double a,double b,float accuracy,long fix,float measuredSpeed){
        if(!Double.isFinite(a)||!Double.isFinite(b)||!Float.isFinite(accuracy)||accuracy<=0||accuracy>60||fix<=boardingFix)return false;
        Projection q=project(a,b,0,lat.length-2);
        if(distance(a,b,lat[0],lon[0])<=Math.max(70,accuracy+25))nearFix=fix;
        boolean nearRoute=q.off<=Math.max(65,accuracy+25);
        if(!nearRoute||anchorFix<0||fix-anchorFix>90000||(boardingFix>=0&&fix-boardingFix>30000)||q.along<anchorAlong-45){
            anchorFix=fix;anchorAlong=q.along;anchorLat=a;anchorLon=b;movingHits=0;movingFix=-1;
        }else if(boardingFix>=0&&fix-boardingFix>=1000){
            double seconds=(fix-boardingFix)/1000.0;
            double forward=q.along-boardingAlong,delta=distance(a,b,boardingLat,boardingLon),speed=delta/seconds;
            if(forward>=Math.max(7,seconds*1.8)&&speed<=35&&((measuredSpeed>=3.2&&measuredSpeed<=35)||(speed>=3.8&&delta>=Math.max(12,accuracy*.55)))){movingHits++;movingFix=fix;}
            if(forward<-35||speed>45){anchorFix=fix;anchorAlong=q.along;anchorLat=a;anchorLon=b;movingHits=0;movingFix=-1;}
        }
        boardingFix=fix;boardingLat=a;boardingLon=b;boardingAlong=q.along;
        boolean near=nearFix>=0&&fix-nearFix<=180000;double required=near?65:110;
        return nearRoute&&fix-anchorFix>=8000&&movingHits>=2&&movingFix>=0&&fix-movingFix<=25000&&q.along-anchorAlong>=required&&distance(a,b,anchorLat,anchorLon)>=required*.7;
    }
    // Match consecutive passenger positions against the ordered itinerary. Mark
    // all intermediate stops passed even if GPS never sampled their exact point.
    boolean updateAlongRoute(double a,double b,float accuracy,long fix){
        if(fix<=routeFix||!Double.isFinite(a)||!Double.isFinite(b)||accuracy<=0||accuracy>45||remaining()==0)return false;
        if(routeFix>=0&&fix-routeFix>30000){routeHits=0;routeCandidate=-1;routePrevious=-1;}routeFix=fix;
        Projection q=project(a,b,Math.max(0,last-1),Math.min(lat.length-2,last+12));
        if(q.segment<0||q.off>Math.max(25,accuracy)||q.segment<=last){routeCandidate=-1;routeHits=0;routePrevious=q.along;return false;}
        // Reject ambiguous crossings / overlapping sections.
        Projection alternate=project(a,b,0,Math.max(-1,q.segment-2));
        Projection later=project(a,b,q.segment+2,lat.length-2);
        if(Math.min(alternate.off,later.off)<q.off+12||routePrevious>=0&&q.along<routePrevious-10){routeCandidate=-1;routeHits=0;routePrevious=q.along;return false;}
        routePrevious=q.along;
        if(routeCandidate!=q.segment){routeCandidate=q.segment;routeHits=1;return false;}
        if(++routeHits<2)return false;
        last=q.segment;candidate=-1;hits=0;routeHits=0;routeCandidate=-1;return true;
    }
    boolean corroborate(double phoneLat,double phoneLon,float accuracy,double busLat,double busLon,long fix){
        if(accuracy<=0||accuracy>45||distance(phoneLat,phoneLon,busLat,busLon)>50)return false;
        Projection phone=project(phoneLat,phoneLon,Math.max(0,last-1),Math.min(lat.length-2,last+12));
        Projection bus=project(busLat,busLon,Math.max(0,last-1),Math.min(lat.length-2,last+12));
        if(phone.segment<0||bus.segment<0||Math.abs(phone.segment-bus.segment)>1||bus.off>45||Math.abs(phone.along-bus.along)>75)return false;
        return updateAlongRoute(phoneLat,phoneLon,accuracy,fix);
    }
    TripProgress(double[] lat,double[] lon) {
        if(lat.length<2||lat.length!=lon.length)throw new IllegalArgumentException("Invalid stops");
        this.lat=lat.clone();this.lon=lon.clone();
    }
    int last(){return last;}
    int remaining(){return lat.length-1-last;}
    static double distance(double a,double b,double c,double d){
        double x=Math.toRadians(c-a),y=Math.toRadians(d-b);
        double h=Math.sin(x/2)*Math.sin(x/2)+Math.cos(Math.toRadians(a))*Math.cos(Math.toRadians(c))*Math.sin(y/2)*Math.sin(y/2);
        return 6371000*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
    }
    private boolean crossedNext(double a,double b,float accuracy,long fix){
        if(lastFix<0||fix-lastFix>10000||previousAccuracy>35||accuracy>35||remaining()==0)return false;
        int n=last+1;
        double scale=Math.cos(Math.toRadians(lat[n]));
        double x=(previousLon-lon[n])*scale*111195,y=(previousLat-lat[n])*111195;
        double u=(b-previousLon)*scale*111195,v=(a-previousLat)*111195;
        double length=Math.hypot(u,v);
        if(length<15||length>180)return false;
        double t=-(x*u+y*v)/(length*length);
        if(t<.12||t>.88||Math.hypot(x+t*u,y+t*v)>Math.max(12,Math.min(25,accuracy)))return false;
        double east=(lon[n]-lon[last])*scale*111195,north=(lat[n]-lat[last])*111195;
        double forward=Math.hypot(east,north);
        if(forward<25||(u*east+v*north)/(length*forward)<.65)return false;
        for(int i=Math.max(0,n-2);i<=Math.min(lat.length-1,n+2);i++){
            if(i!=n&&distance(lat[n],lon[n],lat[i],lon[i])<45)return false;
        }
        return true;
    }
    boolean update(double a,double b,float accuracy,long fix){
        if(fix<=lastFix||!Double.isFinite(a)||!Double.isFinite(b)||!Float.isFinite(accuracy)||accuracy<=0||accuracy>60)return false;
        if(lastFix>=0&&fix-lastFix>25000){hits=0;candidate=-1;}
        boolean crossed=crossedNext(a,b,accuracy,fix);
        lastFix=fix;previousLat=a;previousLon=b;previousAccuracy=accuracy;
        if(remaining()==0)return false;
        if(crossed){last++;hits=0;candidate=-1;return true;}
        double radius=Math.max(30,Math.min(75,accuracy+20)),best=Double.MAX_VALUE,second=Double.MAX_VALUE;
        int nearest=-1;
        for(int i=last;i<=Math.min(last+4,lat.length-1);i++){
            double d=distance(a,b,lat[i],lon[i]);
            if(d<best){second=best;best=d;nearest=i;}else if(d<second)second=d;
        }
        if(nearest<=last||best>radius||second-best<Math.max(12,accuracy*.35)){hits=0;candidate=-1;return false;}
        if(candidate!=nearest){candidate=nearest;hits=1;return false;}
        if(++hits<2)return false;
        last=nearest;hits=0;candidate=-1;return true;
    }
}
