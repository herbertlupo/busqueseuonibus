package br.com.lupotec.busqueseuonibus;
public class TripProgressCheck {
    static void check(boolean v){if(!v)throw new AssertionError("progress check");}
    public static void main(String[] args){
        double[] lat={-23.5,-23.501,-23.502,-23.503},lon={-46.6,-46.6,-46.6,-46.6};
        TripProgress p=new TripProgress(lat,lon);
        check(!p.update(-23.501,-46.6,90,1000));
        check(!p.update(-23.501,-46.6,10,2000));
        check(!p.update(-23.501,-46.6,10,2000));
        check(p.update(-23.501,-46.6,10,4000));check(p.last()==1&&p.remaining()==2);
        check(!p.update(-23.5,-46.6,10,6000));check(p.last()==1);
        check(!p.update(-23.502,-46.6,10,8000));
        check(!p.update(-23.502,-46.6,10,40000));
        check(p.update(-23.502,-46.6,10,42000));check(p.remaining()==1);
        check(!p.update(-23.503,-46.6,10,44000));
        check(p.update(-23.503,-46.6,10,46000));check(p.remaining()==0);
        TripProgress ambiguous=new TripProgress(new double[]{-23.5,-23.5001,-23.5002},new double[]{-46.6,-46.6,-46.6});
        check(!ambiguous.update(-23.50015,-46.6,25,1000));check(!ambiguous.update(-23.50015,-46.6,25,3000));check(ambiguous.last()==0);
        TripProgress crossing=new TripProgress(lat,lon);
        check(!crossing.update(-23.5006,-46.6,10,1000));
        check(crossing.update(-23.5014,-46.6,10,3000));check(crossing.last()==1);
        check(!crossing.update(-23.5016,-46.6,10,5000));
        check(crossing.update(-23.5024,-46.6,10,7000));check(crossing.last()==2);
        TripProgress wrongWay=new TripProgress(lat,lon);
        check(!wrongWay.update(-23.5014,-46.6,10,1000));
        check(!wrongWay.update(-23.5006,-46.6,10,3000));check(wrongWay.last()==0);
        TripProgress board=new TripProgress(lat,lon);
        check(!board.detectBoarding(-23.5,-46.6,10,1000));
        check(!board.detectBoarding(-23.50045,-46.6,10,5000));
        check(board.detectBoarding(-23.5009,-46.6,10,9000));
        double[] longLat=new double[25],longLon=new double[25];for(int i=0;i<25;i++){longLat[i]=-23.5-i*.001;longLon[i]=-46.6;}
        TripProgress startedInside=new TripProgress(longLat,longLon);
        check(startedInside.initializeFromRoute(-23.5172,-46.6,10,-23.5178,-46.6,10));check(startedInside.last()==17);
        TripProgress wrongDirection=new TripProgress(longLat,longLon);
        check(!wrongDirection.initializeFromRoute(-23.5178,-46.6,10,-23.5172,-46.6,10));
        TripProgress walk=new TripProgress(lat,lon);
        check(!walk.detectBoarding(-23.5,-46.6,10,1000));
        for(int i=1;i<=12;i++)check(!walk.detectBoarding(-23.5-i*.00006,-46.6,10,1000+i*4000));
        TripProgress noStop=new TripProgress(lat,lon);
        check(!noStop.detectBoarding(-23.501,-46.6,35,1000,5));
        check(!noStop.detectBoarding(-23.5014,-46.6,35,5000,5));
        check(!noStop.detectBoarding(-23.5018,-46.6,35,9000,5));
        check(noStop.detectBoarding(-23.5022,-46.6,35,13000,5));
        TripProgress frequent=new TripProgress(lat,lon);
        boolean boarded=false;
        for(int i=0;i<=40;i++){if(frequent.detectBoarding(-23.5-i*.00004,-46.6,10,1000+i*1000,4.4f)){boarded=true;break;}}
        check(boarded);
        TripProgress insideFrequent=new TripProgress(longLat,longLon);boarded=false;
        for(int i=0;i<=50;i++){if(insideFrequent.detectBoarding(-23.510-i*.000035,-46.6,12,1000+i*1000,3.9f)){boarded=true;break;}}
        check(boarded);
        TripProgress walkingFrequent=new TripProgress(lat,lon);
        for(int i=0;i<=80;i++)check(!walkingFrequent.detectBoarding(-23.5-i*.000012,-46.6,10,1000+i*1000,1.3f));
        TripProgress traffic=new TripProgress(lat,lon);
        check(!traffic.detectBoarding(-23.5,-46.6,15,1000,0));
        check(!traffic.detectBoarding(-23.5003,-46.6,15,9000,4));
        check(!traffic.detectBoarding(-23.5003,-46.6,15,19000,0));
        check(traffic.detectBoarding(-23.5007,-46.6,15,27000,4));
        TripProgress skipped=new TripProgress(lat,lon);
        check(!skipped.updateAlongRoute(-23.5023,-46.6,10,1000));
        check(skipped.updateAlongRoute(-23.5025,-46.6,10,3000));check(skipped.last()==2);
        TripProgress fast=new TripProgress(lat,lon);
        check(!fast.updateAlongRoute(-23.5008,-46.6,8,1000));
        check(fast.updateAlongRoute(-23.5012,-46.6,8,3000));check(fast.last()==1);
        TripProgress multi=new TripProgress(lat,lon);
        check(!multi.updateAlongRoute(-23.5008,-46.6,8,1000));
        check(multi.updateAlongRoute(-23.5022,-46.6,8,6000));check(multi.last()==2);
        TripProgress reverse=new TripProgress(lat,lon);
        check(!reverse.updateAlongRoute(-23.5012,-46.6,8,1000));
        check(!reverse.updateAlongRoute(-23.5008,-46.6,8,3000));check(reverse.last()==0);
        TripProgress curved=new TripProgress(new double[]{-23.5,-23.501,-23.502},new double[]{-46.6,-46.6,-46.6},
          new double[]{-23.5,-23.5005,-23.501,-23.5012,-23.5016,-23.502},new double[]{-46.6,-46.601,-46.6,-46.6005,-46.601,-46.6});
        check(!curved.updateAlongRoute(-23.5008,-46.6004,8,1000));
        check(curved.updateAlongRoute(-23.5012,-46.6005,8,5000));check(curved.last()==1);
        TripProgress wrongBoard=new TripProgress(lat,lon);
        check(!wrongBoard.detectBoarding(-23.5,-46.6,10,1000));
        for(int i=1;i<=5;i++)check(!wrongBoard.detectBoarding(-23.5+i*.0004,-46.6,10,1000+i*4000));
        TripProgress paired=new TripProgress(lat,lon);
        check(!paired.corroborate(-23.5023,-46.6,10,-23.5,-46.6,1000));
        check(!paired.corroborate(-23.5023,-46.6,10,-23.5023,-46.6,2000));
        check(!paired.corroborate(-23.5023,-46.6,10,-23.5023,-46.6,2000));
        check(paired.corroborate(-23.5025,-46.6,10,-23.5025,-46.6,4000));
        check(paired.last()==2);
        // A proximity alert may only use the last ordered route sections, with
        // sufficiently accurate GPS; never the final stop on an earlier loop.
        TripProgress arrival=new TripProgress(lat,lon);
        check(!arrival.approachingDestination(-23.5025,-46.6,8));
        arrival.update(-23.501,-46.6,8,1000);arrival.update(-23.501,-46.6,8,3000);
        check(arrival.remaining()==2);
        check(arrival.approachingDestination(-23.5021,-46.6,8));
        check(!arrival.approachingDestination(-23.5021,-46.6,60));
        check(!arrival.approachingDestination(-23.5021,-46.601,8));
        System.out.println("TripProgressCheck OK");
    }
}
