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
        System.out.println("TripProgressCheck OK");
    }
}
