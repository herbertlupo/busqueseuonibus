'use strict';
/* Horários da fonte, nunca o instante de recebimento do HTTP. */
function gpsTimestamp(value, now=Date.now()) {
  if (typeof value !== 'string' || !/T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && timestamp <= now + 15000 ? timestamp : null;
}

function referenceTimestamp(value, now=Date.now()) {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(value ?? ''));
  if (!match) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(now);
  const minutes = Number(parts.find(p=>p.type==='hour').value)*60 + Number(parts.find(p=>p.type==='minute').value);
  let delta = minutes - (Number(match[1])*60 + Number(match[2]));
  if (delta < -720) delta += 1440;
  if (delta > 720) delta -= 1440;
  if (delta < -1) return null;
  return Math.min(now, Math.floor(now/60000)*60000 - delta*60000);
}

function freshness(timestamp, now=Date.now(), thresholds=[60,180]) {
  if (!Number.isFinite(timestamp)) return {state:'warn',age:null,label:'Horário não informado'};
  const age = Math.max(0,Math.floor((now-timestamp)/1000));
  return age <= thresholds[0] ? {state:'ok',age,label:'Atualizado'}
    : age <= thresholds[1] ? {state:'warn',age,label:'Atualização lenta'}
    : {state:'bad',age,label:'Desatualizado'};
}

function ageLabel(seconds) {
  if (seconds === null) return 'horário desconhecido';
  if (seconds < 60) return seconds + ' s atrás';
  if (seconds < 3600) return Math.floor(seconds/60)+' min '+seconds%60+' s atrás';
  return Math.floor(seconds/3600)+' h '+Math.floor(seconds%3600/60)+' min atrás';
}

if (typeof module !== 'undefined' && module.exports) module.exports = { gpsTimestamp, referenceTimestamp, freshness, ageLabel };
