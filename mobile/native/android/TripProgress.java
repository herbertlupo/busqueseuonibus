package br.com.lupotec.busqueseuonibus;

final class TripProgress {
    private final double[] lat, lon;
    private int last=0, candidate=-1, hits=0;
    private long lastFix=-1;
    private double previousLat,previousLon;
    private float previousAccuracy;
    private long boardingNear=-1, boardingFix=-1;
    private double boardingAlong, boardingLat, boardingLon;
    private int movingHits;
    // A GPS-only fallback: see the passenger near the boarding stop first, then
    // require sustained motorized movement in the direction of the first stops.
    boolean detectBoarding(double a,double b,float accuracy,long fix){
        if(!Double.isFinite(a)||!Double.isFinite(b)||!Float.isFinite(accuracy)||accuracy<=0||accuracy>30||fix<=boardingFix)return false;
        double origin=distance(a,b,lat[0],lon[0]);
        if(boardingFix>=0&&fix-boardingFix>20000){boardingNear=-1;movingHits=0;}
        double best=Double.MAX_VALUE,along=0,total=0;
        for(int i=0;i<Math.min(3,lat.length-1);i++){
            double scale=Math.cos(Math.toRadians(lat[i]));
            double x=(b-lon[i])*scale*111195,y=(a-lat[i])*111195;
            double u=(lon[i+1]-lon[i])*scale*111195,v=(lat[i+1]-lat[i])*111195;
            double length=Math.hypot(u,v);if(length<1)continue;
            double t=Math.max(0,Math.min(1,(x*u+y*v)/(length*length)));
            double off=Math.hypot(x-t*u,y-t*v);
            if(off<best){best=off;along=total+t*length;}total+=length;
        }
        if(origin<=40){boardingNear=fix;movingHits=0;}
        else if(boardingNear>=0&&fix-boardingNear<=120000&&boardingFix>=0&&fix-boardingFix>=1000&&best<=Math.max(25,accuracy)){
            double seconds=(fix-boardingFix)/1000.0;
            double speed=distance(a,b,boardingLat,boardingLon)/seconds;
            if(speed>=4&&speed<=35&&(along-boardingAlong)/seconds>=3)movingHits++;
            else movingHits=0;
        }else movingHits=0;
        boardingFix=fix;boardingLat=a;boardingLon=b;boardingAlong=along;
        return boardingNear>=0&&fix-boardingNear>=8000&&fix-boardingNear<=120000&&movingHits>=3&&origin>=75&&along>=80;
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
