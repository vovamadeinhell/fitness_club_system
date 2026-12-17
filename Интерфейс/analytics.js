const reportMetrics=[
 {key:"total",label:"Всего клиентов",unit:"чел.",filters:[]},
 {key:"newClients",label:"Новые клиенты",unit:"чел.",filters:[]},
 {key:"active",label:"Действующие абонементы",unit:"шт.",filters:["tariff"]},
 {key:"sales",label:"Продажи абонементов",unit:"шт.",filters:["tariff"]},
 {key:"revenue",label:"Выручка",unit:"₽",filters:["tariff"]},
 {key:"check",label:"Средний чек",unit:"₽",filters:["tariff"]},
 {key:"visits",label:"Фактические визиты",unit:"шт.",filters:["tariff","room","trainer"]},
 {key:"classes",label:"Проведённые занятия",unit:"шт.",filters:["room","trainer"]},
 {key:"cancelledClasses",label:"Отменённые занятия",unit:"шт.",filters:["room","trainer"]},
 {key:"load",label:"Наполняемость занятий",unit:"%",filters:["room","trainer"]},
 {key:"use",label:"Использование времени залов",unit:"%",filters:["room"]},
 {key:"rating",label:"Средняя оценка тренеров",unit:"балл",filters:["trainer"]},
 {key:"ratings",label:"Число оценок тренеров",unit:"шт.",filters:["trainer"]}
];
function reportPeriods(f){
 requireThat(["start","end","baseStart","base"].every(key=>!Object.hasOwn(f,key)||f[key]),"Заполните даты выбранного и базового периодов.");
 const start=f.start||shift(demoDay,-13),end=f.end||demoDay,baseEnd=f.base||shift(start,-1);
 const length=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000)+1;
 const span=length(start,end),baseStart=f.baseStart||(span>=1&&span<=366?shift(baseEnd,1-span):baseEnd),baseSpan=length(baseStart,baseEnd);
 requireThat([start,end,baseStart,baseEnd].every(d=>/^\d{4}-\d{2}-\d{2}$/.test(d))&&span>=1&&span<=366&&baseSpan>=1&&baseSpan<=366&&baseEnd<start,"Проверьте даты. Периоды должны идти последовательно, от 1 до 366 дней каждый.");
 for(const [key,table,field] of [["room","rooms","id"],["trainer","trainers","id"],["tariff","tariffs","name"]]){
  requireThat(!f[key]||db[table].some(x=>String(x[field])===String(f[key])),"Указано неизвестное значение фильтра.");
 }
 return {start,end,baseStart,baseEnd,span,baseSpan};
}
function reportFor(f={}){
 return calculateReport(f,reportPeriods(f),enriched());
}
function requestReport(f){
 const permission=actor()?.enabled&&identity.role==="manager";
 let stage="Отказ в доступе";
 try{
  requireThat(permission,"Аналитический отчёт доступен только руководителю.");
  stage="Неверные параметры";
  const dates=reportPeriods(f);
  stage="Сбой чтения данных";
  const input=enriched();
  stage="Сбой расчёта";
  return calculateReport(f,dates,input);
 }catch(error){
  if(actor())recordEvent("Запрос аналитического отчёта","",stage);
  if(stage.startsWith("Сбой"))throw Error(stage+". Повторите запрос.");
  throw error;
 }
}
function calculateReport(f,dates,e){
 const tariffId=db.tariffs.find(t=>t.name===f.tariff)?.id;
 const byTariff=s=>!tariffId||s.tariffId===tariffId;
 const selected=["tariff","room","trainer"].filter(key=>f[key]);
 const applicable=Object.fromEntries(reportMetrics.map(m=>[m.key,selected.every(key=>m.filters.includes(key))]));
 const minutes=s=>Number(s.slice(0,2))*60+Number(s.slice(3));
 const ratio=(n,d)=>d?Math.round(n*1000/d)/10:null;
 function summary(a,b,span){
  const between=v=>v>=a&&v<=b;
  const matches=c=>(!f.room||c.room==f.room)&&(!f.trainer||c.trainer==f.trainer);
  const sold=e.sales.filter(s=>between(s.sold)&&byTariff(s));
  const lessons=e.classes.filter(c=>between(c.day)&&matches(c));
  const held=lessons.filter(c=>!c.cancelled&&c.confirmed);
  const heldIds=new Set(held.map(c=>c.id)),lessonsById=new Map(e.classes.map(c=>[c.id,c]));
  const tariffs=new Map(e.sales.map(s=>[s.id,s.tariffId]));
  const present=e.bookings.filter(x=>x.visit&&between(x.visit.visitedAt?.slice(0,10)||x.day)&&matches(x)&&(!tariffId||tariffs.get(x.sale)===tariffId));
  const series=Array(span).fill(0);
  for(const x of present)series[Math.round((Date.parse(x.visit.visitedAt?.slice(0,10)||x.day)-Date.parse(a))/86400000)]++;
  const occupancyVisits=e.bookings.filter(x=>x.visit&&heldIds.has(x.class_id));
  const halls=db.rooms.filter(r=>!f.room||r.id==f.room).map(room=>{
   const available=e.plans.filter(p=>p.room===room.id&&between(p.day)&&p.state==="open"&&p.approval==="approved");
   const sessions=held.filter(c=>c.room===room.id);
   return {name:room.name,seats:sessions.reduce((sum,c)=>sum+c.capacity,0),
    visits:occupancyVisits.filter(x=>x.room===room.id).length,
    open:available.reduce((sum,p)=>sum+minutes(p.end)-minutes(p.start),0),
    used:sessions.reduce((sum,c)=>sum+minutes(c.end)-minutes(c.start),0)};
  }).filter(h=>h.open||h.seats);
  const bookings=new Map(e.bookings.map(b=>[b.id,b]));
  const ratings=db.reviews.filter(r=>r.stars!=null&&between(r.day)).map(r=>({...r,trainer:r.trainer||lessonsById.get(r.session||bookings.get(r.booking)?.class_id)?.trainer})).filter(r=>r.trainer&&(!f.trainer||r.trainer==f.trainer));
  const rated=ratings.reduce((sum,r)=>sum+r.stars,0);
  const trainers=db.trainers.filter(t=>!f.trainer||t.id==f.trainer).map(t=>{
   const lessons=held.filter(c=>c.trainer===t.id),scores=ratings.filter(r=>r.trainer===t.id);
   return {name:t.name,classes:lessons.length,ratings:scores.length,rating:scores.length?scores.reduce((sum,r)=>sum+r.stars,0)/scores.length:null};
  });
  const active=e.sales.filter(s=>s.sold<=b&&s.start<=b&&s.end>=b&&(!s.cancelled||s.cancelled.slice(0,10)>b)&&byTariff(s));
  const clients=db.clients.filter(c=>c.joined<=b),seats=halls.reduce((sum,h)=>sum+h.seats,0),open=halls.reduce((sum,h)=>sum+h.open,0);
  const revenue=Math.round(sold.reduce((sum,x)=>sum+Math.round(x.price*100),0))/100;
  return {sales:sold.length,revenue,check:sold.length?Math.round(revenue*100/sold.length)/100:null,visits:present.length,
   classes:held.length,cancelledClasses:lessons.filter(c=>c.cancelled).length,load:ratio(occupancyVisits.length,seats),
   use:ratio(halls.reduce((sum,h)=>sum+h.used,0),open),ratings:ratings.length,rating:ratings.length?rated/ratings.length:null,
   halls,trainers,series,total:clients.length,newClients:clients.filter(c=>between(c.joined)).length,active:active.length,sold,held,present};
 }
 return {...dates,applicable,current:summary(dates.start,dates.end,dates.span),previous:summary(dates.baseStart,dates.baseEnd,dates.baseSpan)};
}
function thresholdText(report,key){
 const rule=db.rules.find(r=>r.metric===key);
 if(!rule||!report.applicable[key])return "";
 const value=report.current[key];
 if(value===null)return "Недостаточно данных";
 const match=rule.comparison==="<"?value<rule.threshold:rule.comparison===">"?value>rule.threshold:value===rule.threshold;
 return match?"Порог сработал":"Порог не сработал";
}
