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
import java.util.*;
import java.util.concurrent.*;

public final class TripService extends Service implements LocationListener {
    static final String START="bso.trip.START",STOP="bso.trip.STOP",NEXT="bso.trip.NEXT";
    static final String TRACK="bso_trip_progress_v1", ALERT="bso_trip_alerts_v1", NEXT_STOP_ALERT="bso_next_stop_v2";
    private static final long[] ARRIVAL_VIBRATION={0,650,180,650,180,950};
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
    private long lastGood=-1, lastArrivalFix=-1, lastArrivalVibration=-1;
    private boolean active=false;
    private TripFleet fleet;
    private BusMatch matcher;
    private final List<BusMatch.Fix> history=new ArrayList<>();
    private final ExecutorService network=Executors.newSingleThreadExecutor();
    private int generation=0;
    private boolean fetching=false,synced=false,manualBoarded=false;
    private JSONArray fleetPositions=new JSONArray();
    private long verifiedAt=-1,lastReplay=-1,boardedAt=-1,progressAt=-1;
    private String syncStatus="Aguardando embarque";
    private final Runnable fleetTick=new Runnable(){public void run(){
        if(!active)return;
        pollFleet();handler.postDelayed(this,3000);
    }};
    private final Runnable heartbeat=new Runnable(){public void run(){
        if(!active)return;
        if(lastGood<0||SystemClock.elapsedRealtime()-lastGood>25000){gps="Aguardando GPS preciso";synced=false;matcher.gap();syncStatus="GPS indisponível · acompanhamento pausado";publish();}
        else if(phase.equals("riding")&&synced&&System.currentTimeMillis()-verifiedAt>90000){synced=false;matcher.gap();syncStatus="Acompanhando pelo GPS do celular";publish();}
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
            NotificationChannel nextStop=new NotificationChannel(NEXT_STOP_ALERT,"Chegada e desembarque",NotificationManager.IMPORTANCE_HIGH);
            // Versioned channel: pre-existing channel v1 had vibration disabled.
            // Let Android deliver vibration in foreground or with the screen off,
            // honoring system notification, vibration and Do Not Disturb settings.
            nextStop.enableVibration(true);nextStop.setVibrationPattern(ARRIVAL_VIBRATION);
            nextStop.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build());
            n.createNotificationChannel(nextStop);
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
    private void arrivalCue(String title,String text){
        channels(this);
        NotificationManager manager=getSystemService(NotificationManager.class);
        long now=SystemClock.elapsedRealtime();
        boolean repeatTooSoon=lastArrivalVibration>=0&&now-lastArrivalVibration<8000;
        Notification.Builder b=builder(this,Build.VERSION.SDK_INT>=26?NEXT_STOP_ALERT:ALERT)
            .setSmallIcon(R.drawable.bso_notification).setContentTitle(title)
            .setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
            .setContentIntent(openApp(this)).setAutoCancel(true).setCategory(Notification.CATEGORY_REMINDER)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setOnlyAlertOnce(repeatTooSoon);
        if(Build.VERSION.SDK_INT<26)b.setDefaults(Notification.DEFAULT_SOUND).setVibrate(ARRIVAL_VIBRATION);
        try{manager.notify(STOP_ALERT,b.build());if(!repeatTooSoon)lastArrivalVibration=now;}catch(SecurityException ignored){}
    }
    private void alertNextStop(){
        if(warned>=2||!phase.equals("riding"))return;
        warned=2;
        boolean next=progress.remaining()==1;
        message=(next?"Desça no próximo ponto: ":"Desembarque em breve: ")+targetName();
        arrivalCue(next?"Desça no próximo ponto!":"Desembarque em breve",targetName());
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
        switch(phase){case "waiting":return "Já embarquei";case "riding":return "";case "alight":return "Já desci";case "walking":return "Cheguei";default:return "";}
    }
    private boolean gpsFresh(){return lastGood>=0&&SystemClock.elapsedRealtime()-lastGood<=25000&&"GPS do celular ativo".equals(gps);}
    private String description(){
        switch(phase){
            case "waiting":return "Linha "+line()+" · Aguardando embarque";
            case "riding":return !gpsFresh()?"Linha "+line()+" · Localização indisponível":"Linha "+line()+" · próxima: "+stopName(Math.min(progress.last()+1,stops().length()-1))+" · "+progress.remaining()+" parada(s)";
            case "alight":return "Desembarque em "+targetName()+" e confirme quando sair.";
            case "walking":return "Caminhe até "+destination().optString("name");
            default:return "Viagem";
        }
    }
    private Notification notification(){
        String title=phase.equals("waiting")?"Aguardando embarque":phase.equals("alight")?"Ponto de desembarque":phase.equals("riding")&&!gpsFresh()?"Acompanhamento pausado":phase.equals("riding")&&warned>=2?(progress.remaining()==1?"Desça no próximo ponto!":"Desembarque em breve"):"Viagem em andamento";
        String text=description();
        Notification.Builder b=builder(this,TRACK).setSmallIcon(R.drawable.bso_notification)
            .setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
            .setContentIntent(openApp(this)).setOngoing(true).setOnlyAlertOnce(true).setCategory(Notification.CATEGORY_NAVIGATION)
            .setVisibility(Notification.VISIBILITY_PRIVATE);
        if(!actionLabel().isEmpty())b.addAction(new Notification.Action.Builder(null,actionLabel(),action(NEXT,5151)).build());
        return b.addAction(new Notification.Action.Builder(null,"Cancelar viagem",action(STOP,5152)).build()).build();
    }
    private void publish(){
        if(!active)return;
        try{
            JSONObject s=new JSONObject();s.put("active",true);s.put("phase",phase);s.put("legIndex",legIndex);
            s.put("boardedAt",boardedAt);s.put("progressAt",progressAt);s.put("last",progress.last());s.put("remaining",progress.remaining());s.put("gps",gps);
            s.put("message",message);s.put("description",description());s.put("plan",plan);
            s.put("gpsFresh",gpsFresh());s.put("synced",synced);s.put("manualBoarded",manualBoarded);s.put("fleet",fleetPositions);s.put("syncStatus",syncStatus);s.put("observedSeconds",matcher==null?0:Math.min(20,matcher.observed()/1000));s.put("vehicle",matcher==null||matcher.locked()==null?"":matcher.locked());
            snapshot=s.toString();
            getSystemService(NotificationManager.class).notify(ONGOING,notification());
        }catch(Exception e){Log.w("BSOTrip","Could not update journey",e);}
    }
    private void setLeg(int i){
        legIndex=i;JSONArray a=stops();double[] lat=new double[a.length()],lon=new double[a.length()];
        for(int j=0;j<a.length();j++){lat[j]=point(j).optDouble("lat");lon[j]=point(j).optDouble("lon");}
        JSONArray shape=leg().optJSONArray("points");double[] shapeLat=null,shapeLon=null;
        if(shape!=null&&shape.length()>=2&&shape.length()<=3000){
            shapeLat=new double[shape.length()];shapeLon=new double[shape.length()];
            for(int j=0;j<shape.length();j++){JSONArray xy=shape.optJSONArray(j);shapeLat[j]=xy==null?Double.NaN:xy.optDouble(0,Double.NaN);shapeLon[j]=xy==null?Double.NaN:xy.optDouble(1,Double.NaN);}
        }
        progress=new TripProgress(lat,lon,shapeLat,shapeLon);warned=0;arrivalHits=0;lastArrivalVibration=-1;phase="waiting";
        generation++;matcher=new BusMatch();history.clear();synced=false;manualBoarded=false;fleetPositions=new JSONArray();verifiedAt=-1;lastReplay=-1;boardedAt=-1;progressAt=-1;
        syncStatus=hasLive()?"Aguardando ônibus da linha":"Aguardando movimento pelo GPS do celular";
        message="O embarque será detectado automaticamente pelo GPS. Confirmação manual disponível se necessário.";
    }
    private boolean hasLive(){return "SPTrans".equals(leg().optString("source"))||("ARTESP".equals(leg().optString("source"))&&leg().optBoolean("regionalVerified"));}
    private void pollFleet(){
        if(!active||fetching||!hasLive()||!(phase.equals("waiting")||phase.equals("riding")))return;
        if(lastGood<0||SystemClock.elapsedRealtime()-lastGood>25000)return;
        final int seq=generation;final String code=line(),dest=leg().optString("destination"),source=leg().optString("source"),direction=leg().optString("direction");
        final boolean regionalVerified=leg().optBoolean("regionalVerified");
        fetching=true;
        network.execute(()->{
            List<BusMatch.Vehicle> buses=null;try{buses=fleet.fetch(code,dest,source,direction,regionalVerified);}catch(Exception ignored){}
            final List<BusMatch.Vehicle> result=buses;
            handler.post(()->{
                fetching=false;
                if(!active||seq!=generation||!(phase.equals("waiting")||phase.equals("riding")))return;
                if(result==null){matcher.gap();synced=false;syncStatus=phase.equals("riding")?"Acompanhando pelo GPS do celular":"Aguardando movimento pelo GPS do celular";publish();return;}
                long now=System.currentTimeMillis();
                JSONArray positions=new JSONArray();
                for(BusMatch.Vehicle v:result){if(positions.length()>=80)break;long age=now-v.fix.time;if(age<0||age>180000)continue;try{positions.put(new JSONObject().put("prefix",v.id).put("lat",v.fix.lat).put("lon",v.fix.lon).put("capturedAt",v.fix.time));}catch(JSONException ignored){}}
                fleetPositions=positions;
                JSONObject b=point(0);
                BusMatch.Match match=matcher.update(result,history,now,new BusMatch.Fix(b.optDouble("lat"),b.optDouble("lon"),now,0),progress);
                if(match==null){
                    synced=false;
                    if(phase.equals("waiting")){
                        long seconds=Math.min(20,matcher.observed()/1000);
                        syncStatus=seconds>0?"Confirmando movimento · "+seconds+"/20 s":"Aguardando correspondência com o ônibus";
                    }else syncStatus="Acompanhando pelo GPS do celular";
                    publish();return;
                }
                synced=true;verifiedAt=now;syncStatus="GPS sincronizado";
                int before=progress.remaining();
                if(match.boarding&&phase.equals("waiting")){phase="riding";boardedAt=match.from;progressAt=boardedAt;message="Embarque detectado automaticamente.";recoverInitialProgress(match.from,match.to);}
                for(BusMatch.Fix f:history){
                    if(f.time<match.from||f.time>match.to||f.time<=lastReplay)continue;
                    if(f.time>progressAt){boolean advanced=progress.update(f.lat,f.lon,f.accuracy,f.time);if(progress.updateAlongRoute(f.lat,f.lon,f.accuracy,f.time)||advanced)progressAt=f.time;}lastReplay=f.time;
                }
                // Compare the locked bus with the passenger fix at the same time.
                // A different vehicle (or an old bus position) cannot advance the trip.
                for(BusMatch.Vehicle v:result){
                    if(!match.id.equals(v.id)||v.fix.time!=match.to)continue;
                    BusMatch.Fix nearest=null;long delta=5001;
                    for(BusMatch.Fix f:history){long d=Math.abs(f.time-v.fix.time);if(d<delta&&f.accuracy<=45){nearest=f;delta=d;}}
                    if(nearest!=null&&progress.corroborate(nearest.lat,nearest.lon,nearest.accuracy,v.fix.lat,v.fix.lon,nearest.time))progressAt=nearest.time;
                    break;
                }
                notifyProgress(before);
                publish();
            });
        });
    }
    private void recoverInitialProgress(long from,long to){
        BusMatch.Fix first=null,last=null;
        for(BusMatch.Fix f:history){
            if(f.time<from||f.time>to||f.accuracy<=0||f.accuracy>45)continue;
            if(first==null)first=f;
            last=f;
        }
        if(first!=null&&last!=null&&last.time-first.time>=4000&&progress.initializeFromRoute(first.lat,first.lon,first.accuracy,last.lat,last.lon,last.accuracy))progressAt=last.time;
    }
    private void notifyProgress(int before){
        int remaining=progress.remaining();
        if(remaining<before){
            if(remaining==0){phase="alight";warned=3;message="Ponto de desembarque próximo. Confira a parada.";arrivalCue("Seu ponto de desembarque!",targetName());}
            else if(remaining==1&&warned<2){alertNextStop();}
            else if(remaining==2&&warned<1){warned=1;message="Prepare-se: faltam duas paradas.";}
            else message="Próxima parada: "+stopName(Math.min(progress.last()+1,stops().length()-1));
        }
        if(phase.equals("riding")&&remaining==1&&warned<2)alertNextStop();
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
            plan=validate(intent.getStringExtra("plan"));legs=plan.getJSONArray("legs");
            fleet=new TripFleet(intent.getStringExtra("token"));intent.removeExtra("token");setLeg(0);
            active=true;gps="Buscando localização";lastGood=-1;
            if(Build.VERSION.SDK_INT>=29)startForeground(ONGOING,notification(),ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(ONGOING,notification());
            locations=getSystemService(LocationManager.class);
            boolean enabled=false;
            for(String provider:new String[]{LocationManager.GPS_PROVIDER,LocationManager.NETWORK_PROVIDER}){
                if(locations.isProviderEnabled(provider)){locations.requestLocationUpdates(provider,1000,0f,this,Looper.getMainLooper());enabled=true;}
            }
            if(!enabled){finishTrip("Ative a localização para acompanhar a viagem.",false);return START_NOT_STICKY;}
            publish();handler.postDelayed(heartbeat,15000);handler.post(fleetTick);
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
        if(phase.equals("waiting")){
            manualBoarded=true;phase="riding";boardedAt=System.currentTimeMillis();progressAt=boardedAt;message="Embarque confirmado por você.";syncStatus="Acompanhando pelo GPS do celular";
            if(progress.remaining()==1)alertNextStop();
        }else if(phase.equals("alight")){
            getSystemService(NotificationManager.class).cancel(STOP_ALERT);
            if(legIndex+1<legs.length()){setLeg(legIndex+1);message="Baldeação: vá ao próximo ponto. O novo embarque será detectado automaticamente pelo GPS.";}
            else{generation++;phase="walking";synced=false;history.clear();message="Caminhe até o destino.";arrivalHits=0;lastArrivalFix=-1;}
        }else if(phase.equals("walking")){finishTrip("Viagem concluída!",true);return;}
        publish();
    }
    @Override public void onLocationChanged(Location l){
        if(!active)return;
        long fix=l.getElapsedRealtimeNanos()/1000000L,age=SystemClock.elapsedRealtime()-fix;
        if(age<0||age>15000||!l.hasAccuracy()||l.getAccuracy()<=0||l.getAccuracy()>60)return;
        if(lastGood>=0&&fix<=lastGood)return;boolean firstFix=lastGood<0;lastGood=fix;gps="GPS do celular ativo";
        double a=l.getLatitude(),b=l.getLongitude();
        if(phase.equals("waiting")||phase.equals("riding")){
            long wall=System.currentTimeMillis()-age;
            history.add(new BusMatch.Fix(a,b,wall,l.getAccuracy()));
            history.removeIf(f->wall-f.time>300000);
            if(phase.equals("waiting")&&progress.detectBoarding(a,b,l.getAccuracy(),fix,l.hasSpeed()&&(Build.VERSION.SDK_INT<26||!l.hasSpeedAccuracy()||l.getSpeedAccuracyMetersPerSecond()<=2)?l.getSpeed():-1)){
                phase="riding";boardedAt=wall;progressAt=wall;synced=false;
                message="Embarque detectado pelo GPS do celular.";syncStatus="Acompanhando pelo GPS do celular";
                int before=progress.remaining();
                recoverInitialProgress(wall-90000,wall);
                for(BusMatch.Fix f:history){if(wall-f.time<=90000){boolean advanced=progress.update(f.lat,f.lon,f.accuracy,f.time);if(progress.updateAlongRoute(f.lat,f.lon,f.accuracy,f.time)||advanced)progressAt=f.time;}}
                notifyProgress(before);
                if(phase.equals("riding")&&progress.remaining()==1)alertNextStop();
            }
            if(phase.equals("riding")){
                int before=progress.remaining();boolean advanced=progress.update(a,b,l.getAccuracy(),wall);
                if(progress.updateAlongRoute(a,b,l.getAccuracy(),wall)||advanced)progressAt=wall;
                notifyProgress(before);
                // A close, confirmed point on the last route segments can warn
                // before the stop counter has caught up. Never alert while waiting.
                if(phase.equals("riding")&&warned<2&&progress.approachingDestination(a,b,l.getAccuracy()))alertNextStop();
            }
            if(firstFix){handler.removeCallbacks(fleetTick);handler.post(fleetTick);}
        }else if(phase.equals("walking")){
            double dist=TripProgress.distance(a,b,destination().optDouble("lat"),destination().optDouble("lon"));
            if(fix-lastArrivalFix>25000)arrivalHits=0;
            lastArrivalFix=fix;
            if(dist<=Math.max(25,l.getAccuracy())&&++arrivalHits>=2){finishTrip("Você chegou ao destino!",true);return;}
            if(dist>Math.max(25,l.getAccuracy()))arrivalHits=0;
        }
        publish();
    }
    @Override public void onProviderDisabled(String provider){gps="GPS indisponível";synced=false;if(matcher!=null)matcher.gap();publish();}
    @Override public void onProviderEnabled(String provider){}
    @Override public void onStatusChanged(String provider,int status,Bundle extras){}
    private void finishTrip(String text,boolean completed){
        active=false;generation++;handler.removeCallbacks(heartbeat);handler.removeCallbacks(fleetTick);history.clear();
        if(locations!=null){try{locations.removeUpdates(this);}catch(Exception ignored){}locations=null;}
        NotificationManager n=getSystemService(NotificationManager.class);
        if(completed)arrivalCue("Viagem concluída",text);else n.cancel(STOP_ALERT);
        try{snapshot=new JSONObject().put("active",false).put("message",text).toString();}catch(JSONException ignored){snapshot="{\"active\":false}";}
        plan=null;legs=null;stopForeground(STOP_FOREGROUND_REMOVE);n.cancel(ONGOING);stopSelf();
    }
    @Override public IBinder onBind(Intent intent){return null;}
    @Override public void onDestroy(){
        if(active){getSystemService(NotificationManager.class).cancel(STOP_ALERT);active=false;snapshot="{\"active\":false,\"message\":\"Acompanhamento interrompido pelo Android.\"}";}
        handler.removeCallbacks(heartbeat);handler.removeCallbacks(fleetTick);network.shutdownNow();history.clear();
        if(locations!=null)try{locations.removeUpdates(this);}catch(Exception ignored){}
        getSystemService(NotificationManager.class).cancel(ONGOING);
        super.onDestroy();
    }
}
