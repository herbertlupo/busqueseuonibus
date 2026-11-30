package br.com.lupotec.busqueseuonibus;

/** Conservative, monotonic stop matching. Never infers boarding from GPS. */
final class TripProgress {
    private final double[] lat, lon;
    private int last=0, candidate=-1, hits=0;
    private long lastFix=-1;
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
    boolean update(double a,double b,float accuracy,long fix){
        if(fix<=lastFix||!Double.isFinite(a)||!Double.isFinite(b)||!Float.isFinite(accuracy)||accuracy<=0||accuracy>60)return false;
        if(lastFix>=0&&fix-lastFix>25000){hits=0;candidate=-1;}
        lastFix=fix;
        if(remaining()==0)return false;
        double radius=Math.max(30,Math.min(75,accuracy+20)),best=Double.MAX_VALUE,second=Double.MAX_VALUE;
        int nearest=-1;
        // Search only a small forward window. A remote/parallel stop cannot jump the entire route.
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
