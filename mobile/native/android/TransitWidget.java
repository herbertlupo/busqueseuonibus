package br.com.lupotec.busqueseuonibus;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import java.text.DateFormat;
import java.util.Date;

public class TransitWidget extends AppWidgetProvider {
    private static final String PREF="bso.widget";
    static void save(Context c,String title,String rows,String stopId){
        c.getSharedPreferences(PREF,Context.MODE_PRIVATE).edit().putString("title",title.substring(0,Math.min(title.length(),120))).putString("rows",rows.substring(0,Math.min(rows.length(),500))).putString("stop",stopId).putLong("stamp",System.currentTimeMillis()).apply();
        AppWidgetManager m=AppWidgetManager.getInstance(c);new TransitWidget().onUpdate(c,m,m.getAppWidgetIds(new ComponentName(c,TransitWidget.class)));
    }
    @Override public void onUpdate(Context c,AppWidgetManager m,int[] ids){
        SharedPreferences p=c.getSharedPreferences(PREF,Context.MODE_PRIVATE);
        long stamp=p.getLong("stamp",0);
        for(int id:ids){
            RemoteViews v=new RemoteViews(c.getPackageName(),R.layout.bso_widget);
            v.setTextViewText(R.id.bso_widget_title,p.getString("title","BusqueSeuÔnibus"));
            v.setTextViewText(R.id.bso_widget_rows,p.getString("rows","Abra um ponto favorito no aplicativo."));
            v.setTextViewText(R.id.bso_widget_time,stamp>0?"Consulta salva: "+DateFormat.getDateTimeInstance(DateFormat.SHORT,DateFormat.SHORT).format(new Date(stamp))+" · toque para atualizar":"Toque para abrir");
            Intent i=c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
            if(i!=null){i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);v.setOnClickPendingIntent(R.id.bso_widget_root,PendingIntent.getActivity(c,id,i,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE));}
            m.updateAppWidget(id,v);
        }
    }
}
