
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {webcrypto} from "node:crypto";

const source = file => readFileSync(new URL(file,import.meta.url),"utf8");
const model = ["demo-data.js","store.js","analytics.js"].map(source).join("\n");
const sharedDates = source("../app.js").split("\n").find(line=>line.startsWith("const shift="));

function scenario(run){
 const memory=new Map();
 const sandbox=vm.createContext({assert,crypto:webcrypto,TextEncoder,notice:()=>{},localStorage:{
  getItem:key=>memory.get(key)??null,setItem:(key,value)=>memory.set(key,value)
 }});
 vm.runInContext([sharedDates,model,`
 const login=role=>signIn(db.users.find(u=>u.roles.includes(role)).id,role);
 const change=(action,data)=>saveAction({action,...data});
 const reject=async(action,data,expected)=>{
  const before=JSON.stringify(db);
  await assert.rejects(async()=>change(action,data),expected);
  assert.equal(JSON.stringify(db),before);
 };
 `].join("\n"),sandbox);
 return vm.runInContext("("+run.toString()+")()",sandbox);
}

test("Продажа, договор, историческая цена и восстановление данных",()=>scenario(async()=>{
 login("staff");
 const before=reportFor({}).current;
 await change("client",{name:"Учебный клиент",phone:"000",trainer:1});const c=db.clients.at(-1);
 await change("contract",{client:c.id,number:"Т-001",signed:demoDay,validFrom:demoDay,terms:"Группа"});
 const contract=db.contracts.at(-1).id;
 await reject("contract",{client:c.id,number:"Т-001",signed:demoDay,validFrom:demoDay,terms:"Группа"},/Номер/);
 await reject("sale",{contract,tariff:"Стандарт",start:"2026-01-01"},/действующему договору/);
 await change("sale",{contract,tariff:"Стандарт",start:demoDay});
 login("system");
 const tariff=db.tariffs.find(x=>x.name==="Стандарт");
 await change("catalogue",{table:"tariffs",id:tariff.id,name:tariff.name,price:100});
 db=readData();
 const after=reportFor({}).current;
 assert.equal(after.sales,before.sales+1);assert.equal(after.revenue,before.revenue+3900);
 assert.equal(after.total,before.total+1);assert.equal(after.active,before.active+1);
 assert.equal(db.sales.at(-1).price,3900);
}));

test("Пересечения, согласование, перенос занятия и освобождение места",()=>scenario(async()=>{
 login("staff");const day=shift(demoDay,1);
 const plan={day,room:1,start:"07:00",end:"22:00",state:"open"};
 await reject("plan",plan,/пересекается/);
 await reject("catalogue",{},/недоступен/);
 login("system");await change("catalogue",{table:"rooms",name:"Тестовая студия",capacity:1});
 login("staff");await change("plan",{...plan,room:db.rooms.at(-1).id});
 const p=db.plans.at(-1).id,lesson={plan:p,name:"Пилатес",trainer:1,start:"13:00",end:"13:50"};
 assert.equal(db.plans.at(-1).approval,"approved");
 await change("class",lesson);const id=db.classes.at(-1).id;
 await reject("class",lesson,/заняты/);
 await change("editClass",{...lesson,id,start:"13:05"});
 login("client");await change("book",{class_id:id});const first=db.bookings.at(-1);
 await reject("book",{class_id:id},/мест/);
 await change("cancel",{booking:first.id});await change("book",{class_id:id});
 login("staff");await change("cancelClass",{id});
 assert.equal(enriched().classes.find(c=>c.id===id).occupied,0);
 assert.ok(enriched().bookings.filter(b=>b.class_id===id).every(b=>b.classCancelled));
 assert.equal(enriched().bookings.length,db.bookings.length);
}));

test("Посещение попадает в отдельный журнал и в показатели один раз",()=>scenario(async()=>{
 login("staff");
 const pending=sessionView().bookings.filter(b=>b.day===demoDay&&b.status==="booked"&&!later(b.day,b.end));
 assert.ok(pending.length>=2);
 const b=pending[0],start=reportFor({}).current;
 await change("attendance",{booking:b.id,status:"visited"});
 await reject("attendance",{booking:b.id,status:"visited"},/обработана/);
 const end=reportFor({}).current;
 assert.equal(db.visits.at(-1).confirmedBy,actor().id);assert.equal(end.visits,start.visits+1);
 assert.equal(end.series.reduce((a,b)=>a+b),end.visits);
}));

test("Оценка относится к дате отзыва, включая отзыв о занятии прошлого периода",()=>scenario(async()=>{
 login("client");
 const b=sessionView().bookings.find(b=>b.day<shift(demoDay,-14)&&b.visit);
 assert.ok(b);
 const rating=(date)=>reportFor({start:date,end:date}).current.trainers.find(t=>t.name===b.trainer_name)?.ratings||0;
 const prev=rating(b.day),now=rating(demoDay);
 await change("review",{booking:b.id,stars:5,comment:"Спасибо за занятие"});
 await reject("review",{booking:b.id,stars:5,comment:"Спасибо за занятие"},/уже сохранён/);
 assert.equal(rating(demoDay),now+1);assert.equal(rating(b.day),prev);
}));

test("Черновик доступен автору, публикация клиенту, смена тренера сохраняет авторство",()=>scenario(async()=>{
 login("trainer");
 await change("measure",{client:1,day:demoDay,weight:61,height:170});
 const measurement=db.measurements.at(-1).id;
 await change("program",{client:1,measurement,kind:"Питание",content:"Учебная программа"});
 const draft=db.programs.at(-1).id;
 login("client");assert.ok(!sessionView().programs.some(p=>p.id===draft));
 login("staff");await change("assignment",{client:1,trainer:2});
 login("trainer");assert.ok(!sessionView().clients.some(c=>c.id===1));
 login("system");await change("user",{name:"Тренер два",login:"test-trainer",role:"trainer",linkTrainer:2});
 signIn(db.users.at(-1).id,"trainer");
 assert.ok(!sessionView().programs.some(p=>p.id===draft));
 assert.equal(sessionView().measurements.find(m=>m.id===measurement).trainer,1);
 login("staff");await change("assignment",{client:1,trainer:1});
 login("trainer");await change("publish",{client:1,id:draft});
 login("client");assert.ok(sessionView().programs.find(p=>p.id===draft).published);
 login("trainer");await change("program",{client:1,measurement,kind:"Питание",content:"Следующая версия"});
 const replacement=db.programs.at(-1).id;
 await change("publish",{client:1,id:replacement});
 assert.equal(item("programs",draft).archived,true);
 login("client");
 assert.deepEqual(sessionView().programs.filter(p=>p.kind==="Питание").map(p=>p.id),[replacement]);
}));

test("Справка с ограничениями, проверка сотрудником и отзыв согласия",()=>scenario(async()=>{
 login("staff");const c=sessionView().schedule.find(c=>c.day===demoDay&&later(c.day,c.start));
 await change("document",{client:1,mode:"certificate",institution:1,number:"СП-1",start:demoDay,end:shift(demoDay,30),admitted:1,limits:"По согласованию"});
 login("client");await reject("book",{class_id:c.id},/допуск/);
 login("staff");await reject("book",{class_id:c.id,client:1,checked:"yes"},/допуск/);
 await change("admission",{client:1,kind:c.kind});
 login("client");await change("book",{class_id:c.id});
 assert.ok(db.bookings.at(-1).admission);
 login("staff");await change("catalogue",{table:"kinds",id:c.kind,name:item("kinds",c.kind).name,load:"Нагрузка изменена"});
 login("client");await change("cancel",{booking:db.bookings.at(-1).id});await reject("book",{class_id:c.id},/допуск/);
 login("staff");await change("document",{client:1,mode:"revoke",consent:db.consents.find(c=>c.client===1&&!c.revoked).id,withdrawn:demoMoment()});
 login("client");await reject("book",{class_id:c.id},/согласие/);assert.equal(sessionView().measurements.length,0);
 login("trainer");await reject("measure",{client:1,day:demoDay,weight:60,height:170},/согласие/);
 login("staff");await change("document",{client:1,mode:"consent",number:"СГ-2",purpose:"health",text:"Занятия и персональное сопровождение"});
 await change("document",{client:1,mode:"certificate",institution:1,number:"СП-2",start:demoDay,end:shift(demoDay,30),admitted:0});
 login("client");await reject("book",{class_id:c.id},/допуск/);
}));

test("Первый договор, сбой SMS, повторная выдача, пароль и блокировка",()=>scenario(async()=>{
 login("staff");
 await change("client",{name:"Учебный клиент",phone:"+70000000001"});
 const client=db.clients.at(-1).id;
 const signed={client,number:"СД-1",signed:demoDay,validFrom:shift(demoDay,1),terms:"Групповые занятия"};
 const failure={};await change("contract",{...signed,smsFailure:"yes",result:failure});
 const user=db.users.find(u=>u.client===client);
 assert.ok(user.hash);
 assert.equal(user.roles.length,1);
 assert.equal(failure.sms,"Сбой передачи");
 assert.equal(failure.plain,undefined);
 await reject("sale",{contract:db.contracts.at(-1).id,tariff:"Стандарт",start:shift(demoDay,2)},/действующему договору/);
 await change("contract",{...signed,number:"СД-2"});
 assert.equal(db.users.filter(u=>u.client===client).length,1);
 const receipt={};await change("reissue",{client,result:receipt});
 assert.equal(receipt.sms,"Передано в учебный шлюз");
 assert.ok(!JSON.stringify(db).includes(receipt.plain));
 await loginWithPassword(user.login,receipt.plain);
 await change("password",{current:receipt.plain,password:"УчебныйПароль42",repeat:"УчебныйПароль42"});
 await assert.rejects(()=>loginWithPassword(user.login,receipt.plain),/логин/);
 await loginWithPassword(user.login,"УчебныйПароль42");
 login("staff");await reject("reissue",{client},/до первого входа/);
 login("system");await change("account",{id:user.id,enabled:0});
 await assert.rejects(()=>loginWithPassword(user.login,"УчебныйПароль42"),/профиля/);
 assert.equal(db.audit.at(-1).event,"Изменён доступ");
}));

test("Пустой, однодневный и отфильтрованный отчёты",()=>scenario(async()=>{
 const period={start:"2025-01-01",end:"2025-01-07"};
 const none=reportFor(period).current;
 assert.equal(none.revenue,0);assert.equal(none.check,null);assert.equal(none.load,null);
 assert.throws(()=>reportFor({start:demoDay,end:shift(demoDay,-1)}),/даты/);
 const data=reportFor({start:demoDay,end:demoDay,room:1,trainer:1,tariff:"Стандарт"}).current;
 assert.equal(data.series.length,1);
 assert.ok(data.held.every(c=>c.room===1&&c.trainer===1));
 assert.equal(data.visits,data.present.length);assert.equal(data.revenue,data.sold.reduce((s,x)=>s+x.price,0));
 assert.ok(data.sold.every(s=>s.tariff==="Стандарт"));
 login("manager");
 const combined=requestReport({start:demoDay,end:demoDay,room:1,trainer:1,tariff:"Стандарт"});
 assert.equal(combined.applicable.revenue,false);
 assert.equal(combined.applicable.visits,true);
 assert.equal(combined.applicable.load,false);
 await change("analysisRule",{metric:"check",comparison:">",threshold:100});
 assert.equal(thresholdText(reportFor(period),"check"),"Недостаточно данных");
 assert.throws(()=>requestReport({start:demoDay,end:shift(demoDay,-1)}),/даты/);
 assert.equal(db.audit.at(-1).result,"Неверные параметры");
 login("client");assert.throws(()=>requestReport({}),/только руководителю/);
 assert.equal(db.audit.at(-1).result,"Отказ в доступе");
}));


test("Предварительная проверка формы не сохраняет данные, а запись использует те же ограничения",()=>scenario(async()=>{
 login("staff");
 await change("contract",{client:1,number:"ПРО-001",end:"2027-11-20",terms:"Группа"});
 const stored=localStorage.getItem(stateKey),visible=JSON.stringify(db);
 const data={action:"contract",client:1,number:"ПРО-001",end:"2027-11-20",terms:"Группа"};
 assert.match(previewAction(data),/Номер договора уже используется/);
 assert.equal(previewAction({...data,number:"ПРО-002"}),"");
 assert.equal(JSON.stringify(db),visible);
 assert.equal(localStorage.getItem(stateKey),stored);
 login("client");
 const view=sessionView(),client=actor().client;
 const classForBooking=view.schedule.find(c=>c.day===demoDay&&later(c.day,c.start)&&c.occupied<c.capacity);
 assert.ok(classForBooking);
 assert.equal(bookingBlockReason(classForBooking,client,view.bookings,view.sales),"");
 const noPass=bookingBlockReason(classForBooking,client,view.bookings,[]);
 assert.match(noPass,/абонемент/);
 const pass=bookingPass(classForBooking,client,view.bookings,view.sales);
 await change("book",{class_id:classForBooking.id});
 assert.equal(db.bookings.at(-1).sale,pass.id);
}));

test("Старые данные сохраняются, а запись зависит от срока действия абонемента",()=>scenario(async()=>{
 login("client");
 const old=JSON.parse(JSON.stringify(db));
 old.sales.forEach(s=>s.quota=0);
 old.tariffs.forEach(t=>t.quota=0);
 localStorage.setItem(stateKey,JSON.stringify(old));
 db=readData();
 assert.equal(db.bookings.length,old.bookings.length);
 assert.ok(db.sales.every(s=>!("quota" in s)));
 assert.ok(db.tariffs.every(t=>!("quota" in t)));
 const open=sessionView().schedule.filter(c=>c.day===demoDay&&later(c.day,c.start)&&c.occupied<c.capacity);
 assert.ok(open.length>=2);
 for(const c of open.slice(0,2))await change("book",{class_id:c.id});
 const client=actor().client;
 assert.equal(db.bookings.filter(b=>b.client===client&&open.slice(0,2).some(c=>c.id===b.class_id)&&b.status==="booked").length,2);
 db.sales.forEach(s=>{if(item("contracts",s.contract).client===client)s.end=shift(demoDay,-1)});
 const unused=open.find(c=>!db.bookings.some(b=>b.client===client&&b.class_id===c.id));
 assert.ok(unused);
 assert.match(bookingBlockReason(unused,client,sessionView().bookings,sessionView().sales),/действующий на дату/);
}));
