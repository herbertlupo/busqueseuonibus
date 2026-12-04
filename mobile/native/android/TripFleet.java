package br.com.lupotec.busqueseuonibus;

import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.text.SimpleDateFormat;
import java.util.*;
import org.json.*;

final class TripFleet {
    private static final String BASE="https://api.olhovivo.sptrans.com.br/v2.1";
    private final String token;
    private final CookieManager cookies=new CookieManager(null,CookiePolicy.ACCEPT_ORIGINAL_SERVER);
    private boolean logged=false;
    private Integer lineCode;
    private String lineKey="";
    private long retryAfter=0;
    private String regionalKey="";
    private long regionalAt=0,regionalRetry=0,ccmRetry=0;
    private boolean regionalDenied=false,ccmDenied=false;
    private List<BusMatch.Vehicle> regionalCache=Collections.emptyList();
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
    // Regional reads are anonymous, same public endpoints as the foreground client.
    // Never reuse cookies or SPTrans credentials across providers.
    private JSONObject regionalRequest(String url,boolean primary)throws Exception{
        long now=System.currentTimeMillis();
        if(primary?(regionalDenied||now<regionalRetry):(ccmDenied||now<ccmRetry))return null;
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();
        try{
            c.setInstanceFollowRedirects(false);c.setConnectTimeout(6000);c.setReadTimeout(8000);
            c.setRequestProperty("Accept","application/json");c.setRequestProperty("User-Agent","BusqueSeuOnibus/1.0 (+https://busqueseuonibus.com)");
            int status=c.getResponseCode();
            if(status==401||status==403){if(primary)regionalDenied=true;else ccmDenied=true;return null;}
            if(status==429){if(primary)regionalRetry=now+300000;else ccmRetry=now+300000;return null;}
            if(status!=200)return null;
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buf=new byte[8192];int n;
                while((n=in.read(buf))!=-1){out.write(buf,0,n);if(out.size()>6000000)throw new IOException("Resposta excessiva");}
                return new JSONObject(new String(out.toByteArray(),StandardCharsets.UTF_8));
            }
        }finally{c.disconnect();}
    }
    private static JSONObject uniqueLine(JSONObject root,String code){
        if(root==null)return null;JSONArray rows=root.optJSONArray("linhas");if(rows==null)return null;
        JSONObject match=null;for(int i=0;i<rows.length();i++){JSONObject row=rows.optJSONObject(i);if(row!=null&&code.equals(row.optString("codigo"))){if(match!=null)return null;match=row;}}
        return match;
    }
    private static boolean sameDestination(String a,String b){
        String x=norm(a),y=norm(b);return !x.isEmpty()&&!y.isEmpty()&&(x.equals(y)||(y.length()>=8&&x.endsWith(" "+y)));
    }
    private static void addRegional(List<BusMatch.Vehicle> result,String provider,String id,double lat,double lon,long stamp,long now){
        if(!id.isEmpty()&&stamp>0&&stamp<=now&&now-stamp<=90000&&Double.isFinite(lat)&&Double.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180&&(lat!=0||lon!=0))
            result.add(new BusMatch.Vehicle(provider+":"+id,lat,lon,stamp));
    }
    private List<BusMatch.Vehicle> regional(String code,String dest,String direction)throws Exception{
        if(!code.matches("[0-9]{1,5}[A-Za-z0-9]*")||!direction.matches("[01]"))return Collections.emptyList();
        String key=code+"|"+dest+"|"+direction;long now=System.currentTimeMillis();
        if(key.equals(regionalKey)&&now-regionalAt<30000)return regionalCache;
        regionalKey=key;regionalAt=now;regionalCache=Collections.emptyList();
        String encoded=URLEncoder.encode(code,"UTF-8");
        List<BusMatch.Vehicle> result=new ArrayList<>();
        try{
            JSONObject line=uniqueLine(regionalRequest("https://rest-emtu.noxxonsat.com.br/rest/lineDetails?linha="+encoded,true),code);
            if(line!=null){
                JSONArray routes=line.optJSONArray("rotas"),vehicles=line.optJSONArray("veiculos");Set<Long> eligible=new HashSet<>();
                if(routes!=null)for(int i=0;i<routes.length();i++){JSONObject r=routes.optJSONObject(i);if(r==null)continue;
                    String sense=r.optString("sentido");boolean compatible=sense.equals("circular")||sense.equals(direction.equals("0")?"ida":"volta");
                    if(compatible&&sameDestination(r.optString("destino"),dest)&&r.optLong("id",-1)>0)eligible.add(r.optLong("id"));
                }
                if(eligible.size()==1&&vehicles!=null)for(int i=0;i<vehicles.length();i++){JSONObject v=vehicles.optJSONObject(i);
                    if(v==null||!code.equals(v.optString("codigoLinha"))||!eligible.contains(v.optLong("idRota",-1))||v.optBoolean("alertaNaoTransmitiuCiclo")||!v.optBoolean("dentroRota",true))continue;
                    addRegional(result,"EMTU",v.optString("prefixo"),v.optDouble("latitude"),v.optDouble("longitude"),v.optLong("dataUltimaTransmissao",-1),System.currentTimeMillis());
                }
            }
        }catch(Exception ignored){}
        // CCM has no route ID in its contract. A unique catalog code and explicit
        // direction are prerequisites; BusMatch still verifies movement on the route.
        if(result.isEmpty())try{
            JSONObject root=regionalRequest("https://ccm.artesp.sp.gov.br/onibus/ao-vivo/posicoes/?linhas="+encoded,false);
            JSONObject line=uniqueLine(root,code);
            if(line!=null&&line.optBoolean("disponivel")){
                long reference=timestamp(root.optString("atualizado_em"));
                // CCM may return ISO offsets; reject unsupported timestamp rather than guessing.
                if(reference<=0)try{String iso=root.optString("atualizado_em");SimpleDateFormat fmt=new SimpleDateFormat(iso.contains(".")?"yyyy-MM-dd'T'HH:mm:ss.SSSXXX":"yyyy-MM-dd'T'HH:mm:ssXXX",Locale.ROOT);fmt.setLenient(false);reference=fmt.parse(iso).getTime();}catch(Exception ignored){}
                JSONArray vehicles=line.optJSONArray("onibus");
                if(reference>0&&reference<=now+15000&&vehicles!=null)for(int i=0;i<vehicles.length();i++){JSONObject v=vehicles.optJSONObject(i);
                    if(v==null||!v.optString("sentido").equals(direction.equals("0")?"ida":"volta"))continue;
                    double age=v.optDouble("idade_s");if(!Double.isFinite(age)||age<0||age>90)continue;
                    addRegional(result,"CCM",v.optString("prefixo"),v.optDouble("lat"),v.optDouble("lng"),reference-(long)(age*1000),System.currentTimeMillis());
                }
            }
        }catch(Exception ignored){}
        regionalCache=result;return result;
    }
    List<BusMatch.Vehicle> fetch(String line,String destination,String source,String direction,boolean regionalVerified)throws Exception{
        if("ARTESP".equals(source))return regionalVerified?regional(line.trim(),destination,direction):Collections.emptyList();
        if(!"SPTrans".equals(source))return Collections.emptyList();
        return fetch(line,destination);
    }
    List<BusMatch.Vehicle> fetch(String line,String destination)throws Exception{
        String key=norm(line)+"|"+norm(destination);
        if(!key.equals(lineKey)){lineKey=key;lineCode=null;}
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
