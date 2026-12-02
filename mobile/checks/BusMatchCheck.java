package br.com.lupotec.busqueseuonibus;
import java.util.*;
public class BusMatchCheck {
    static void check(boolean v){if(!v)throw new AssertionError("bus match check");}
    static BusMatch.Fix p(double x,long t){return new BusMatch.Fix(-23.5+x,-46.6,t,10);}
    static List<BusMatch.Vehicle> bus(double x,long t){return Arrays.asList(new BusMatch.Vehicle("123",-23.5+x,-46.6,t));}
    public static void main(String[] args){
        BusMatch m=new BusMatch();long t=1000000;BusMatch.Fix origin=p(0,t);
        List<BusMatch.Fix> history=new ArrayList<>();
        for(int i=0;i<=2;i++){
            long at=t+i*30000;double x=i*.0005;history.add(p(x,at));
            BusMatch.Match r=m.update(bus(x,at),history,at+1000,origin);
            check((i==2)==(r!=null));if(r!=null){check(r.boarding&&r.from==t&&r.to==at);}
        }
        check("123".equals(m.locked()));
        long next=t+150000;history.add(p(.01,next));
        check(m.update(bus(.0025,next),history,next+1000,origin)==null);
        m.gap();history.add(p(.003,t+180000));
        check(m.update(bus(.003,t+180000),history,t+181000,origin)==null);
        history.add(p(.0035,t+210000));
        check(m.update(bus(.0035,t+210000),history,t+211000,origin)!=null);
        BusMatch already=new BusMatch();history.clear();
        TripProgress route=new TripProgress(new double[]{-23.5,-23.495,-23.49,-23.485},new double[]{-46.6,-46.6,-46.6,-46.6});
        for(int i=0;i<3;i++){long at=t+i*10000;double x=.007+i*.0004;history.add(p(x,at));BusMatch.Match m2=already.update(bus(x,at),history,at+1000,origin,route);check((i==2)==(m2!=null));}
        check("123".equals(already.locked()));
        BusMatch stationary=new BusMatch();history.clear();
        for(int i=0;i<=5;i++){long at=t+i*30000;history.add(p(0,at));check(stationary.update(bus(0,at),history,at+1000,origin)==null);}
        BusMatch crossing=new BusMatch();history.clear();
        for(int i=0;i<=5;i++){long at=t+i*30000;history.add(p(0,at));check(crossing.update(bus(i*.0005,at),history,at+1000,origin)==null);}
        BusMatch stale=new BusMatch();history.clear();history.add(origin);
        check(stale.update(bus(0,t),history,t+61000,origin)==null);
        for(int i=0;i<10;i++)check(stale.update(bus(0,t),history,t+1000,origin)==null);
        System.out.println("BusMatchCheck OK");
    }
}
