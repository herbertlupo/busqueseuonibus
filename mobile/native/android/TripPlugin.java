package br.com.lupotec.busqueseuonibus;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import org.json.JSONObject;

@CapacitorPlugin(name="BsoTrip",permissions={@Permission(alias="notifications",strings={Manifest.permission.POST_NOTIFICATIONS})})
public class TripPlugin extends Plugin {
    private boolean notificationsAllowed(){
        return getContext().getSystemService(NotificationManager.class).areNotificationsEnabled() &&
          (Build.VERSION.SDK_INT<33||ContextCompat.checkSelfPermission(getContext(),Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED);
    }
    @PluginMethod public void ensureNotifications(PluginCall call){
        if(Build.VERSION.SDK_INT>=33&&getPermissionState("notifications")!=PermissionState.GRANTED){
            requestPermissionForAlias("notifications",call,"notificationResult");return;
        }notificationResult(call);
    }
    @PermissionCallback private void notificationResult(PluginCall call){
        TripService.channels(getContext());JSObject r=new JSObject();r.put("allowed",notificationsAllowed());call.resolve(r);
    }
    @PluginMethod public void start(PluginCall call){
        try{
            if(!notificationsAllowed()){call.reject("Autorize as notificações para acompanhar a viagem.");return;}
            if(ContextCompat.checkSelfPermission(getContext(),Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){call.reject("Autorize a localização precisa.");return;}
            if(new JSONObject(TripService.state()).optBoolean("active")){call.reject("Já existe uma viagem em andamento.");return;}
            String json=call.getString("plan");TripService.validate(json);
            Intent i=new Intent(getContext(),TripService.class).setAction(TripService.START).putExtra("plan",json).putExtra("token",call.getString("token",""));
            ContextCompat.startForegroundService(getContext(),i);call.resolve();
        }catch(Exception e){call.reject("Não foi possível iniciar a viagem.",e);}
    }
    @PluginMethod public void state(PluginCall call){
        JSObject r=new JSObject();r.put("json",TripService.state());call.resolve(r);
    }
    @PluginMethod public void advance(PluginCall call){command(call,TripService.NEXT);}
    @PluginMethod public void cancel(PluginCall call){command(call,TripService.STOP);}
    private void command(PluginCall call,String action){
        try{if(new JSONObject(TripService.state()).optBoolean("active")){Intent i=new Intent(getContext(),TripService.class).setAction(action);if(TripService.NEXT.equals(action)){i.putExtra("phase",call.getString("phase"));i.putExtra("legIndex",call.getInt("legIndex",-1));}getContext().startService(i);}call.resolve();}
        catch(Exception e){call.reject("Não foi possível alterar a viagem.",e);}
    }
    @PluginMethod public void saveWidget(PluginCall call){
        String title=call.getString("title","BusqueSeuÔnibus"),rows=call.getString("rows","Abra o aplicativo para consultar.");
        TransitWidget.save(getContext(),title,rows,call.getString("stopId",""));call.resolve();
    }
    @PluginMethod public void arrivalAlert(PluginCall call){
        boolean allowed=notificationsAllowed();if(allowed)TripService.alert(getContext(),TripService.BUS_ALERT,"Seu ônibus está chegando",call.getString("message","Confira a previsão."));
        JSObject r=new JSObject();r.put("delivered",allowed);call.resolve(r);
    }
}
