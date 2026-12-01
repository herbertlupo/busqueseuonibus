package br.com.lupotec.busqueseuonibus;

import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.text.SimpleDateFormat;
import java.util.*;
import org.json.*;

/** Official SPTrans Olho Vivo. Session is in memory only. */
final class TripFleet {
    private static final String BASE="https://api.olhovivo.sptrans.com.br/v2.1";
    private final String token;
    private final CookieManager cookies=new CookieManager(null,CookiePolicy.ACCEPT_ORIGINAL_SERVER);
    private boolean logged=false;
    private Integer lineCode;
    private String lineKey="";
    private long retryAfter=0;
    TripFleet(String token){this.token=token==null?"":token;}
    static String norm(String s){return Normalizer.normalize(s==null?"":s,Normalizer.Form.NFD).replaceAll("\\p{M}","").toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]+"," ").trim();}
    static long timestamp(String value){
        try{
            if(!value.matches("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{1,9})?(Z|\\+00:00)"))return -1;
            SimpleDateFormat fmt=new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss",Locale.ROOT);
            fmt.setTimeZone(TimeZone.getTimeZone("UTC"));fmt.setLenient(false);
            long base=fmt.parse(value.substring(0,19)).getTime();
            if(value.charAt(19)=='.'){String digits=value.substring(20).replaceFirst("[^0-9].*$","");base+=Integer.parseInt((digits+"000").substring(0,3));}
            return base;
        }catch(Exception e){return -1;}
    }
    private static final class Unauthorized extends IOException {}
    private String request(String path,boolean post)throws Exception{
        if(System.currentTimeMillis()<retryAfter)throw new IOException("Aguardando limite de consultas");
        URL url=new URL(BASE+path);URI uri=url.toURI();
        HttpURLConnection c=(HttpURLConnection)url.openConnection();
        try{
            c.setInstanceFollowRedirects(false);c.setConnectTimeout(8000);c.setReadTimeout(10000);
            c.setRequestProperty("Accept","application/json");
            for(Map.Entry<String,List<String>> e:cookies.get(uri,Collections.emptyMap()).entrySet())
                if(e.getKey()!=null)c.setRequestProperty(e.getKey(),String.join("; ",e.getValue()));
            if(post){c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/x-www-form-urlencoded");c.setFixedLengthStreamingMode(0);try(OutputStream out=c.getOutputStream()){}}
            int status=c.getResponseCode();cookies.put(uri,c.getHeaderFields());
            if(status==429){retryAfter=System.currentTimeMillis()+300000;throw new IOException("Limite de consultas");}
            if(status==401||status==403)throw new Unauthorized();
            if(status!=200)throw new IOException("Olho Vivo indisponível");
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buf=new byte[8192];int n;
                while((n=in.read(buf))!=-1){out.write(buf,0,n);if(out.size()>6000000)throw new IOException("Resposta excessiva");}
                return new String(out.toByteArray(),StandardCharsets.UTF_8);
            }
        }finally{c.disconnect();}
    }
    private void login()throws Exception{
        if(logged)return;if(token.isEmpty())throw new IOException("Chave SPTrans ausente");
        String response=request("/Login/Autenticar?token="+URLEncoder.encode(token,"UTF-8"),true).trim();
        if(!response.equals("true")&&!response.equals("\"true\""))throw new IOException("Autenticação recusada");logged=true;
    }
    private String get(String path)throws Exception{
        login();try{return request(path,false);}catch(Unauthorized e){logged=false;cookies.getCookieStore().removeAll();login();return request(path,false);}
    }
    private static List<BusMatch.Vehicle> vehicles(JSONArray a){
        List<BusMatch.Vehicle> result=new ArrayList<>();if(a==null)return result;
        for(int i=0;i<a.length();i++){
            JSONObject v=a.optJSONObject(i);if(v==null)continue;
            double lat=v.optDouble("py"),lon=v.optDouble("px");long time=timestamp(v.optString("ta"));String id=v.optString("p");
            if(!id.isEmpty()&&time>0&&Double.isFinite(lat)&&Double.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180)
                result.add(new BusMatch.Vehicle(id,lat,lon,time));
        }return result;
    }
    List<BusMatch.Vehicle> fetch(String line,String destination)throws Exception{
        String key=norm(line)+"|"+norm(destination);
        if(!key.equals(lineKey)){lineKey=key;lineCode=null;}
        // The full position response identifies the destination and official direction.
        // Resolve once per leg, then use the smaller line-specific official endpoint.
        if(lineCode==null){
            JSONArray list=new JSONObject(get("/Posicao")).optJSONArray("l");
            JSONObject found=null;if(list!=null)for(int i=0;i<list.length();i++){
                JSONObject l=list.optJSONObject(i);if(l==null)continue;
                if(norm(line).equals(norm(l.optString("c")))&&!norm(destination).isEmpty()&&norm(destination).equals(norm(l.optString("lt0")))){
                    if(found!=null)return Collections.emptyList();found=l;
                }
            }
            if(found==null||found.optInt("cl",-1)<0)return Collections.emptyList();
            lineCode=found.optInt("cl");return vehicles(found.optJSONArray("vs"));
        }
        return vehicles(new JSONObject(get("/Posicao/Linha?codigoLinha="+lineCode)).optJSONArray("vs"));
    }
}
