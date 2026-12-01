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
        check(!board.detectBoarding(-23.5009,-46.6,10,9000));
        check(board.detectBoarding(-23.50135,-46.6,10,13000));
        TripProgress walk=new TripProgress(lat,lon);
        check(!walk.detectBoarding(-23.5,-46.6,10,1000));
        for(int i=1;i<=12;i++)check(!walk.detectBoarding(-23.5-i*.00006,-46.6,10,1000+i*4000));
        TripProgress noStop=new TripProgress(lat,lon);
        for(int i=1;i<=5;i++)check(!noStop.detectBoarding(-23.501-i*.0002,-46.6,10,i*2000));
        TripProgress wrongBoard=new TripProgress(lat,lon);
        check(!wrongBoard.detectBoarding(-23.5,-46.6,10,1000));
        for(int i=1;i<=5;i++)check(!wrongBoard.detectBoarding(-23.5+i*.0004,-46.6,10,1000+i*4000));
        System.out.println("TripProgressCheck OK");
    }
}
