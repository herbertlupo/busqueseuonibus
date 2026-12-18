package br.com.busqueseuonibus;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

class OlhoVivoPolicyTest {
 @Test void differentEndpointTtls(){
  assertEquals(15L,OlhoVivo.ttl("/Posicao/Linha?codigoLinha=1"));
  assertEquals(30L,OlhoVivo.ttl("/Previsao/Parada?codigoParada=1"));
  assertEquals(21600L,OlhoVivo.ttl("/Corredor"));
 }
 @Test void metricEndpointNeverContainsParameters(){
  assertEquals("/Login/Autenticar",OlhoVivo.endpoint("/Login/Autenticar?token=fake"));
  assertEquals("/Posicao/Linha",OlhoVivo.endpoint("/Posicao/Linha?codigoLinha=123"));
 }
 @Test void emptyMetricsWithoutNetwork(){
  var live=new OlhoVivo("",JsonMapper.builder().build());
  var m=live.metrics();
  assertEquals(0L,m.get("total"));
  assertEquals(0L,m.get("errors"));
  assertFalse(live.diagnose().containsKey("tokenHint"));
 }
}
