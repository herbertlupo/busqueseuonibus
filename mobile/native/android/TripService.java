package br.com.lupotec.busqueseuonibus;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.*;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.*;
import android.util.Log;
import org.json.*;

public final class TripService extends Service implements LocationListener {
    static final String START="bso.trip.START",STOP="bso.trip.STOP",NEXT="bso.trip.NEXT";
    static final String TRACK="bso_trip_progress_v1", ALERT="bso_trip_alerts_v1";
    static final int ONGOING=5101, STOP_ALERT=5102, BUS_ALERT=5103;
    private static volatile String snapshot="{\"active\":false}";
    static String state(){return snapshot;}
    private final Handler handler=new Handler(Looper.getMainLooper());
    private LocationManager locations;
    private JSONObject plan;
    private JSONArray legs;
    private TripProgress progress;
    private int legIndex=0, arrivalHits=0, warned=0;
    private String phase="waiting", gps="Buscando localização", message="";
    private long lastGood=-1, lastArrivalFix=-1;
    private boolean active=false;
    private final Runnable heartbeat=new Runnable(){public void run(){
        if(!active)return;
        if(lastGood<0||SystemClock.elapsedRealtime()-lastGood>25000){gps="Aguardando GPS preciso";publish();}
        handler.postDelayed(this,15000);
    }};
    static void channels(Context c){
        NotificationManager n=c.getSystemService(NotificationManager.class);
        if(Build.VERSION.SDK_INT>=26){
            NotificationChannel tracking=new NotificationChannel(TRACK,"Viagem em andamento",NotificationManager.IMPORTANCE_LOW);
            tracking.setSound(null,null);tracking.enableVibration(false);n.createNotificationChannel(tracking);
            NotificationChannel alerts=new NotificationChannel(ALERT,"Avisos de ônibus e desembarque",NotificationManager.IMPORTANCE_HIGH);
            alerts.enableVibration(true);alerts.setVibrationPattern(new long[]{0,350,150,350});
            alerts.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build());
            n.createNotificationChannel(alerts);
        }
    }
    static PendingIntent openApp(Context c){
        Intent i=new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        i.putExtra("bso_trip_open",true);
        return PendingIntent.getActivity(c,5150,i,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    private static Notification.Builder builder(Context c,String channel){
        if(Build.VERSION.SDK_INT>=26)return new Notification.Builder(c,channel);
        Notification.Builder b=new Notification.Builder(c).setPriority(channel.equals(ALERT)?Notification.PRIORITY_HIGH:Notification.PRIORITY_LOW);
        if(channel.equals(ALERT))b.setDefaults(Notification.DEFAULT_SOUND|Notification.DEFAULT_VIBRATE);
        return b;
    }
    static void alert(Context c,int id,String title,String text){
        channels(c);
        Notification n=builder(c,ALERT).setSmallIcon(R.drawable.bso_notification)
            .setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
            .setContentIntent(openApp(c)).setAutoCancel(true).setCategory(Notification.CATEGORY_REMINDER).setVisibility(Notification.VISIBILITY_PRIVATE).build();
        try{c.getSystemService(NotificationManager.class).notify(id,n);}catch(SecurityException ignored){}
    }
    private JSONObject leg(){return legs.optJSONObject(legIndex);}
    private JSONArray stops(){return leg().optJSONArray("stops");}
    private JSONObject point(int i){return stops().optJSONObject(i);}
    private JSONObject destination(){return plan.optJSONObject("dest");}
    private String line(){return leg().optString("line");}
    private String stopName(int i){return point(i).optString("name");}
    private String targetName(){return stopName(stops().length()-1);}
    private PendingIntent action(String action,int id){
        Intent i=new Intent(this,TripService.class).setAction(action);
        if(NEXT.equals(action)){i.putExtra("phase",phase);i.putExtra("legIndex",legIndex);i.setData(android.net.Uri.parse("bso://trip/"+legIndex+"/"+phase));}
        return PendingIntent.getService(this,id,i,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    private String actionLabel(){
        switch(phase){case "waiting":return "Embarquei";case "riding":case "alight":return "Já desci";case "walking":return "Cheguei";default:return "";}
    }
    private String description(){
        switch(phase){
            case "waiting":return "Linha "+line()+" · embarque em "+stopName(0);
            case "riding":return "Linha "+line()+" · "+progress.remaining()+" parada(s) estimadas · desça em "+targetName();
            case "alight":return "Desembarque em "+targetName()+" e confirme quando sair.";
            case "walking":return "Caminhe até "+destination().optString("name");
            default:return "Viagem";
        }
    }
    private Notification notification(){
        String title=phase.equals("alight")?"Ponto de desembarque":phase.equals("riding")&&warned>=2?"Desça no próximo ponto!":"Viagem em andamento";
        String text=description()+" · "+gps;
        return builder(this,TRACK).setSmallIcon(R.drawable.bso_notification)
            .setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
            .setContentIntent(openApp(this)).setOngoing(true).setOnlyAlertOnce(true).setCategory(Notification.CATEGORY_NAVIGATION)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .addAction(new Notification.Action.Builder(null,actionLabel(),action(NEXT,5151)).build())
            .addAction(new Notification.Action.Builder(null,"Cancelar viagem",action(STOP,5152)).build()).build();
    }
    private void publish(){
        if(!active)return;
        try{
            JSONObject s=new JSONObject();s.put("active",true);s.put("phase",phase);s.put("legIndex",legIndex);
            s.put("last",progress.last());s.put("remaining",progress.remaining());s.put("gps",gps);
            s.put("message",message);s.put("description",description());s.put("plan",plan);
            snapshot=s.toString();
            getSystemService(NotificationManager.class).notify(ONGOING,notification());
        }catch(Exception e){Log.w("BSOTrip","Could not update journey",e);}
    }
    private void setLeg(int i){
        legIndex=i;JSONArray a=stops();double[] lat=new double[a.length()],lon=new double[a.length()];
        for(int j=0;j<a.length();j++){lat[j]=point(j).optDouble("lat");lon[j]=point(j).optDouble("lon");}
        progress=new TripProgress(lat,lon);warned=0;arrivalHits=0;phase="waiting";message="Confirme quando estiver no ônibus.";
    }
    @Override public void onCreate(){super.onCreate();channels(this);}
    @Override public int onStartCommand(Intent intent,int flags,int startId){
        if(intent==null){stopSelf();return START_NOT_STICKY;}
        String action=intent.getAction();
        if(STOP.equals(action)){finishTrip("Viagem cancelada.",false);return START_NOT_STICKY;}
        if(NEXT.equals(action)){if(active&&phase.equals(intent.getStringExtra("phase"))&&legIndex==intent.getIntExtra("legIndex",-1))next();else if(!active)stopSelf();return START_NOT_STICKY;}
        if(!START.equals(action)){stopSelf();return START_NOT_STICKY;}
        if(active){publish();return START_NOT_STICKY;}
        try{
            plan=validate(intent.getStringExtra("plan"));legs=plan.getJSONArray("legs");setLeg(0);
            active=true;gps="Buscando localização";lastGood=-1;
            if(Build.VERSION.SDK_INT>=29)startForeground(ONGOING,notification(),ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(ONGOING,notification());
            locations=getSystemService(LocationManager.class);
            boolean enabled=false;
            for(String provider:new String[]{LocationManager.GPS_PROVIDER,LocationManager.NETWORK_PROVIDER}){
                if(locations.isProviderEnabled(provider)){locations.requestLocationUpdates(provider,2000,0f,this,Looper.getMainLooper());enabled=true;}
            }
            if(!enabled){finishTrip("Ative a localização para acompanhar a viagem.",false);return START_NOT_STICKY;}
            publish();handler.postDelayed(heartbeat,15000);
        }catch(Exception e){Log.w("BSOTrip","Start failed",e);finishTrip("Não foi possível iniciar a localização. Confira as permissões.",false);}
        return START_NOT_STICKY;
    }
    static JSONObject validate(String json)throws JSONException{
        if(json==null||json.length()>450000)throw new JSONException("Plano inválido");
        JSONObject p=new JSONObject(json);JSONArray a=p.getJSONArray("legs");
        if(a.length()<1||a.length()>3)throw new JSONException("Trechos inválidos");
        validatePoint(p.getJSONObject("dest"));
        for(int i=0;i<a.length();i++){
            JSONObject l=a.getJSONObject(i);if(l.getString("line").isEmpty())throw new JSONException("Linha inválida");
            JSONArray ss=l.getJSONArray("stops");if(ss.length()<2||ss.length()>600)throw new JSONException("Paradas inválidas");
            for(int j=0;j<ss.length();j++)validatePoint(ss.getJSONObject(j));
        }return p;
    }
    private static void validatePoint(JSONObject p)throws JSONException{
        double lat=p.getDouble("lat"),lon=p.getDouble("lon");p.getString("name");
        if(!Double.isFinite(lat)||!Double.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw new JSONException("Coordenadas inválidas");
    }
    private void next(){
        if(phase.equals("waiting")){phase="riding";message="Acompanhando paradas pelo GPS. Confirme o desembarque.";arrivalHits=0;}
        else if(phase.equals("riding")||phase.equals("alight")){
            getSystemService(NotificationManager.class).cancel(STOP_ALERT);
            if(legIndex+1<legs.length()){setLeg(legIndex+1);message="Baldeação: vá ao próximo ponto e confirme o embarque.";}
            else{phase="walking";message="Caminhe até o destino.";arrivalHits=0;lastArrivalFix=-1;}
        }else if(phase.equals("walking")){finishTrip("Viagem concluída!",true);return;}
        publish();
    }
    @Override public void onLocationChanged(Location l){
        if(!active)return;
        long fix=l.getElapsedRealtimeNanos()/1000000L,age=SystemClock.elapsedRealtime()-fix;
        if(age<0||age>15000||!l.hasAccuracy()||l.getAccuracy()<=0||l.getAccuracy()>60)return;
        if(lastGood>=0&&fix<=lastGood)return;lastGood=fix;gps="GPS ativo · paradas estimadas";
        double a=l.getLatitude(),b=l.getLongitude();
        if(phase.equals("riding")){
            if(progress.update(a,b,l.getAccuracy(),fix)){
                int remaining=progress.remaining();
                if(remaining==0){phase="alight";warned=3;message="Ponto de desembarque próximo. Confira e desça com segurança.";alert(this,STOP_ALERT,"Seu ponto de desembarque!",targetName());}
                else if(remaining==1&&warned<2){warned=2;message="Desça no próximo ponto: "+targetName();alert(this,STOP_ALERT,"Desça no próximo ponto!",targetName());}
                else if(remaining==2&&warned<1){warned=1;message="Prepare-se: faltam duas paradas.";alert(this,STOP_ALERT,"Prepare-se para desembarcar","Faltam aproximadamente duas paradas · "+targetName());}
            }
        }else if(phase.equals("walking")){
            double dist=TripProgress.distance(a,b,destination().optDouble("lat"),destination().optDouble("lon"));
            if(fix-lastArrivalFix>25000)arrivalHits=0;
            lastArrivalFix=fix;
            if(dist<=Math.max(25,l.getAccuracy())&&++arrivalHits>=2){finishTrip("Você chegou ao destino!",true);return;}
            if(dist>Math.max(25,l.getAccuracy()))arrivalHits=0;
        }
        publish();
    }
    @Override public void onProviderDisabled(String provider){gps="GPS indisponível";publish();}
    @Override public void onProviderEnabled(String provider){}
    @Override public void onStatusChanged(String provider,int status,Bundle extras){}
    private void finishTrip(String text,boolean completed){
        active=false;handler.removeCallbacks(heartbeat);
        if(locations!=null){try{locations.removeUpdates(this);}catch(Exception ignored){}locations=null;}
        NotificationManager n=getSystemService(NotificationManager.class);n.cancel(STOP_ALERT);
        if(completed)alert(this,STOP_ALERT,"Viagem concluída",text);
        try{snapshot=new JSONObject().put("active",false).put("message",text).toString();}catch(JSONException ignored){snapshot="{\"active\":false}";}
        plan=null;legs=null;stopForeground(STOP_FOREGROUND_REMOVE);n.cancel(ONGOING);stopSelf();
    }
    @Override public IBinder onBind(Intent intent){return null;}
    @Override public void onDestroy(){
        if(active){getSystemService(NotificationManager.class).cancel(STOP_ALERT);active=false;snapshot="{\"active\":false,\"message\":\"Acompanhamento interrompido pelo Android.\"}";}
        handler.removeCallbacks(heartbeat);
        if(locations!=null)try{locations.removeUpdates(this);}catch(Exception ignored){}
        getSystemService(NotificationManager.class).cancel(ONGOING);
        super.onDestroy();
    }
}
