
"use strict";
const demoDay="2026-11-20", demoClock="12:00";
const roleNames={manager:"Руководитель",staff:"Администратор клуба",trainer:"Тренер",client:"Клиент",system:"Системный администратор"};
const stateKey="fitness-club-interface-v1";
function initialData(){
 const data={};
 for(const [table,entries] of Object.entries(fixture)){
   data[table]=entries.rows.map(row=>Object.fromEntries(entries.columns.map((col,i)=>[col,row[i]])));
 }
 return migrateData(data);
}
function migrateData(data){
 data.admissions??=[];
 data.rules??=[{id:1,metric:"load",comparison:"<",threshold:50,updatedBy:1}];
 data.visits??=data.bookings.filter(b=>b.status==="visited").map((b,i)=>({id:i+1,booking:b.id,confirmedBy:null}));
 for(const contract of data.contracts){
  contract.validFrom??=contract.start;
  contract.signed??=contract.start;
  delete contract.end;
 }
 for(const user of data.users)user.roles=user.roles.slice(0,1);
 let userId=data.users.reduce((max,u)=>Math.max(max,u.id),0);
 const clientAccounts=new Set(data.users.filter(u=>u.client).map(u=>u.client));
 for(const clientId of new Set(data.contracts.map(c=>c.client))){
  if(clientAccounts.has(clientId))continue;
  const client=data.clients.find(c=>c.id===clientId);
  if(!client)continue;
  let login="client"+client.id;
  while(data.users.some(u=>u.login.toLowerCase()===login.toLowerCase()))login+="-club";
  data.users.push({id:++userId,name:client.name,login,roles:["client"],client:clientId,trainer:null,enabled:1,sms:"Учебная запись"});
 }
 for(const tariff of data.tariffs){tariff.duration??=30;delete tariff.quota}
 for(const kind of data.kinds){kind.revision??=1;kind.load??="Групповая нагрузка по программе тренера"}
 for(const lesson of data.classes){
  lesson.kind??=data.kinds.find(k=>k.name===lesson.name)?.id;
  const plan=data.plans.find(p=>p.id===lesson.plan);
  lesson.confirmed??=Boolean(plan&&!lesson.cancelled&&(plan.day<demoDay||plan.day===demoDay&&lesson.end<=demoClock));
 }

 for(const cert of data.certificates)cert.revision??=1;
 for(const sale of data.sales){sale.tariffId??=data.tariffs.find(t=>t.name===sale.tariff)?.id;delete sale.quota}
 for(const program of data.programs)program.certificateRevision??=1;
 const latest=new Set();
 for(const program of data.programs.slice().sort((a,b)=>b.version-a.version)){
  if(!program.published)continue;
  const key=program.client+":"+program.kind;
  program.archived??=latest.has(key);
  latest.add(key);
 }
 return data;
}
function parseSavedData(saved){return migrateData(JSON.parse(saved))}
let lastSaved=null;
function readData(){
 try{lastSaved=localStorage.getItem(stateKey);if(lastSaved)return parseSavedData(lastSaved)}catch{}
 return initialData();
}
function refreshSavedData(){
 let saved;
 try{saved=localStorage.getItem(stateKey)}catch{return}
 if(saved!==lastSaved){db=saved?parseSavedData(saved):initialData();lastSaved=saved}
}
let db=readData(),identity=null;
function requireThat(test,message){if(!test)throw Error(message)}
function item(table,id){return db[table].find(x=>x.id===Number(id))}
function findRow(table,id){const r=item(table,id);requireThat(r,"Запись не найдена.");return r}
function add(table,values){const id=db[table].reduce((max,r)=>Math.max(max,r.id),0)+1;const r={...values,id};db[table].push(r);return r}
function actor(){return identity&&item("users",identity.id)}
function signIn(id,role){const u=findRow("users",id);requireThat(u.enabled&&u.roles.includes(role),"Для этого пользователя роль недоступна.");identity={id:u.id,role}}
function later(day,start){return day>demoDay||day===demoDay&&start>demoClock}
function interval(a,b,c,d){return a<d&&b>c}
function validConsent(id,purpose){
 return db.consents.some(x=>x.client===id&&!x.revoked&&x.signed<=demoDay&&(!x.until||x.until>=demoDay)&&(!purpose||!x.purpose||x.purpose==="health"||x.purpose===purpose));
}
function contractActive(contract,day=demoDay){return contract.validFrom<=day&&(!contract.terminated||contract.terminated>day)}
const demoMoment=()=>demoDay+" "+demoClock;
function admissionFor(client,session,cert){
 const kind=item("kinds",session.kind);
 if(!kind)return;
 return db.admissions.find(a=>a.client===client&&a.kind===kind.id&&a.loadRevision===kind.revision&&a.cert===cert.id&&a.certRevision===cert.revision);
}
async function passwordHash(password,salt){
 const material=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
 const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:120000,hash:"SHA-256"},material,256);
 return Array.from(new Uint8Array(bits),b=>b.toString(16).padStart(2,"0")).join("");
}
async function newCredentials(password){
 const values=crypto.getRandomValues(new Uint8Array(16));
 const salt=Array.from(values,b=>b.toString(16).padStart(2,"0")).join("");
 const plain=password||Array.from(crypto.getRandomValues(new Uint8Array(9)),b=>b.toString(36).padStart(2,"0")).join("");
 return {plain,salt,hash:await passwordHash(plain,salt)};
}
async function validPassword(user,password){
 return user.hash ? await passwordHash(password,user.salt)===user.hash : password==="demo";
}
function journal(event,target="",result="Выполнено"){
 if(!actor())return;
 add("audit",{day:demoDay,time:demoMoment(),userId:actor().id,name:actor().name,event,target,result});
}
function persistState(){
 try{const snapshot=JSON.stringify(db);localStorage.setItem(stateKey,snapshot);lastSaved=snapshot;return true}catch{return false}
}
function recordEvent(event,target,result){
 refreshSavedData();
 journal(event,target,result);
 persistState();
}
async function loginWithPassword(login,password){
 const authenticate=async()=>{
  refreshSavedData();
  const user=db.users.find(u=>u.enabled&&u.login.toLowerCase()===login.trim().toLowerCase());
  requireThat(user&&await validPassword(user,password),"Проверьте логин, пароль и состояние профиля.");
  signIn(user.id,user.roles[0]);
  if(!user.firstLogin){user.firstLogin=demoMoment();journal("Первый вход",user.login);persistState()}
 };
 return globalThis.navigator?.locks?navigator.locks.request(stateKey,authenticate):authenticate();
}
function certificate(client,when){
 const recent=new Map();
 for(const x of db.certificates.filter(x=>x.client===client)){
  const key=x.institution+":"+x.number;
  if(!recent.has(key)||recent.get(key).revision<x.revision)recent.set(key,x);
 }
 return [...recent.values()].filter(x=>x.start<=when&&x.end>=when).sort((a,b)=>b.start.localeCompare(a.start)||b.id-a.id)[0];
}
function allowHealth(client,when,purpose="attendance"){requireThat(validConsent(client,purpose),"Требуется действующее согласие клиента.");const c=certificate(client,when);requireThat(c&&c.admitted,"На эту дату отсутствует допуск по справке.");return c}
function enriched(){
 const names=Object.fromEntries(db.clients.map(c=>[c.id,c.name]));
 const plans=db.plans.map(x=>({...x,name:item("rooms",x.room).name,approval:x.approval||"approved"}));
 const planById=new Map(plans.map(x=>[x.id,x]));
 const trainers=new Map(db.trainers.map(t=>[t.id,t.name]));
 const occupied={},cancelled=new Set(db.classes.filter(c=>c.cancelled).map(c=>c.id));
 for(const b of db.bookings){
  if(b.status!=="cancelled"&&!cancelled.has(b.class_id))occupied[b.class_id]=(occupied[b.class_id]||0)+1;
 }
 const classes=db.classes.map(c=>{const p=planById.get(c.plan);return {...c,day:p.day,room:p.room,room_name:p.name,capacity:c.capacity||item("rooms",p.room).capacity,trainer_name:trainers.get(c.trainer),occupied:occupied[c.id]||0}}).sort((a,b)=>a.day.localeCompare(b.day)||a.start.localeCompare(b.start));
 const classById=new Map(classes.map(c=>[c.id,c]));
 const contracts=db.contracts.map(c=>({...c,name:names[c.client]}));
 const contractById=new Map(contracts.map(c=>[c.id,c]));
 const sales=db.sales.map(s=>{const c=contractById.get(s.contract);return {...s,client:c.client,name:c.name,number:c.number}}).sort((a,b)=>b.sold.localeCompare(a.sold)||b.id-a.id);
 const visits=new Map(db.visits.map(v=>[v.booking,v]));
 const bookings=db.bookings.map(b=>{const c=classById.get(b.class_id);return {...b,visit:visits.get(b.id),classCancelled:Boolean(c.cancelled),kind:c.kind,day:c.day,start:c.start,end:c.end,name:c.name,trainer:c.trainer,room:c.room,trainer_name:c.trainer_name,room_name:c.room_name,client_name:names[b.client]}}).sort((a,b)=>b.day.localeCompare(a.day)||b.start.localeCompare(a.start)||b.id-a.id);
 return {plans,classes,bookings,sales,contracts};
}
function sessionView(){
 const u=actor(),role=identity.role,e=enriched();
 const visible=c=>role==="client"?c.id===u.client:role==="trainer"?c.trainer===u.trainer:role==="staff";
 const clients=db.clients.filter(visible).map(c=>{
  const consent=validConsent(c.id),cert=consent?certificate(c.id,demoDay):null;
  return {...c,trainer_name:item("trainers",c.trainer)?.name,consent,cert_end:cert?.admitted?cert.end:null};
 }).sort((a,b)=>a.name.localeCompare(b.name,"ru"));
 const ids=new Set(clients.map(c=>c.id)),own=x=>ids.has(x.client);
 const medical=x=>own(x)&&validConsent(x.client,"program");
 const addAuthor=x=>({...x,name:item("clients",x.client).name,author:item("trainers",x.trainer).name});
 return {role,user:u.name,roles:roleNames,today:demoDay,trainers:db.trainers,rooms:db.rooms,kinds:db.kinds.map(k=>k.name),tariffs:Object.fromEntries(db.tariffs.map(t=>[t.name,t.price])),clients,
 schedule:e.classes.filter(c=>!c.cancelled&&(role!=="trainer"||c.trainer===u.trainer)),plans:e.plans,
 bookings:e.bookings.filter(b=>role==="trainer"?b.trainer===u.trainer:own(b)),sales:e.sales.filter(own),contracts:e.contracts.filter(own).reverse(),
 measurements:db.measurements.filter(medical).map(addAuthor).sort((a,b)=>b.day.localeCompare(a.day)||b.id-a.id),
 programs:db.programs.filter(p=>medical(p)&&(p.published&&!p.archived||role==="trainer"&&(p.published||p.trainer===u.trainer))).map(addAuthor).reverse()};
}
const permissions={
 manager:["analysisRule"],staff:["client","editClient","assignment","contract","terminateContract","sale","cancelPass","document","admission","reissue","book","cancel","review","attendance","plan","editPlan","class","editClass","cancelClass","catalogue"],
 trainer:["attendance","measure","program","publish","completeClass"],client:["book","cancel","review","password"],
 system:["user","account","catalogue"]
};
const operationNames={client:"Создана карточка клиента",editClient:"Обновлены контакты",assignment:"Назначен тренер",contract:"Оформлен договор",sale:"Продан абонемент",document:"Изменены документы клиента",book:"Зарегистрирована запись",cancel:"Запись отменена",review:"Зарегистрирован отзыв",attendance:"Обновлена посещаемость",plan:"Подготовлен план зала",editPlan:"Изменён план зала",class:"Создано занятие",editClass:"Изменено занятие",cancelClass:"Занятие отменено",completeClass:"Подтверждено проведение",measure:"Зарегистрирован замер",program:"Создана версия программы",publish:"Опубликована программа",user:"Обновлена учётная запись",account:"Изменён доступ",catalogue:"Изменён справочник"};
async function saveAction(data){
 const session=identity;
 const run=async()=>{
  refreshSavedData();
  const input={...data};
  if(input.action==="password"){
   requireThat(actor()&&await validPassword(actor(),input.current),"Текущий пароль неверен.");
   requireThat(input.password.length>=8&&input.password===input.repeat,"Введите новый пароль от 8 символов и повторите его.");
  }
  if(input.action==="password"||input.action==="reissue"||input.action==="contract"||input.action==="user"&&!input.id){
   input.credentials=await newCredentials(input.action==="password"?input.password:null);
  }
  requireThat(identity===session,"Сеанс изменился. Откройте операцию заново.");
  const result=commitAction(input);
  if(data.result)Object.assign(data.result,result);
  return result.persisted;
 };
 return globalThis.navigator?.locks?navigator.locks.request(stateKey,run):run();
}
function commitAction(data){
 refreshSavedData();
 const action=data.action,role=identity?.role;
 requireThat(actor()?.enabled&&actor().roles.includes(role),"Доступ профиля изменился. Войдите снова.");
 requireThat(permissions[role]?.includes(action),"Операция недоступна для выбранной роли.");
 const old=db;db=JSON.parse(JSON.stringify(old));
 try{
  const result=applyChange(action,data);
  if(typeof result==="object")data.receipt=result;
  journal(operationNames[action],typeof result==="string"?result:result?.target);
  if(data.receipt?.sms)journal("Передача SMS",data.receipt.target,data.receipt.sms);
 }
 catch(err){db=old;throw err}
 return {persisted:persistState(),...data.receipt};
}
function bookingPass(session,client,bookings,sales){
 requireThat(session&&!session.cancelled&&later(session.day,session.start)&&session.occupied<session.capacity,"Запись завершена или нет свободных мест.");
 const cert=allowHealth(client,session.day);
 requireThat(!cert.limits||admissionFor(client,session,cert),"Нужен подтверждённый допуск к виду занятия.");
 requireThat(!bookings.some(b=>b.client===client&&b.status!=="cancelled"&&!b.classCancelled&&b.class_id===session.id),"У клиента уже есть действующая запись на это занятие.");
 const pass=sales.filter(s=>s.client===client&&s.start<=session.day&&s.end>=session.day&&!s.cancelled).sort((a,b)=>a.end.localeCompare(b.end))[0];
 requireThat(pass,"Нужен абонемент, действующий на дату занятия.");
 return pass;
}
function bookingBlockReason(session,client,bookings,sales){
 try{bookingPass(session,client,bookings,sales);return ""}
 catch(error){return error.message}
}
function previewAction(data){
 const original=db;
 db=JSON.parse(JSON.stringify(original));
 try{
  applyChange(data.action,data);
  return "";
 }catch(error){
  return error.message;
 }finally{
  db=original;
 }
}
function applyChange(action,d){
 const u=actor(),role=identity.role,client=role==="client"?u.client:Number(d.client);
 const val=k=>{const s=String(d[k]??"").trim();requireThat(s,"Заполните обязательные поля.");return s};
 const positive=k=>{const n=Number(val(k));requireThat(Number.isFinite(n)&&n>0,"Введите положительное число.");return n};
 const channel=role==="client"?"cabinet":"staff";
 const e=enriched();
 if(["measure","program","publish"].includes(action)){
  requireThat(findRow("clients",client).trainer===u.trainer&&validConsent(client,"program"),"Проверьте назначение тренера и согласие клиента.");
 }
 switch(action){
 case "client":add("clients",{name:val("name"),phone:val("phone"),email:String(d.email||"").trim(),joined:demoDay,trainer:d.trainer?findRow("trainers",d.trainer).id:null});break;
 case "editClient":{const c=findRow("clients",client);Object.assign(c,{name:val("name"),phone:val("phone"),email:String(d.email||"").trim()});const account=db.users.find(x=>x.client===client);if(account)account.name=c.name;break}
 case "assignment":findRow("clients",client).trainer=findRow("trainers",d.trainer).id;break;
 case "contract":{
  const c=findRow("clients",client),number=val("number"),signed=d.signed||demoDay,validFrom=d.validFrom||demoDay;
  requireThat(!db.contracts.some(x=>x.number===number),"Номер договора уже используется.");
  requireThat(signed<=demoDay&&validFrom>=signed,"Проверьте даты подписания и начала действия договора.");
  const existing=db.users.find(u=>u.client===client);
  if(!existing)requireThat(String(c.phone||"").trim(),"Укажите телефон клиента для выдачи доступа.");
  add("contracts",{number,client,signed,validFrom,start:validFrom,terms:val("terms"),author:u.name,enteredBy:u.id});
  if(!existing){
   const login=uniqueLogin("client"+client);
   const user=add("users",{name:c.name,login,roles:["client"],client,trainer:null,enabled:1});
   return issueClientAccess(user,c,d);
  }
  break;
 }
 case "terminateContract":{
  const contract=findRow("contracts",d.id);
  requireThat(!contract.terminated,"Договор уже расторгнут.");
  contract.terminated=demoDay;break;
 }
 case "sale":{
  const c=findRow("contracts",d.contract),t=db.tariffs.find(t=>t.name===d.tariff);
  requireThat(t&&contractActive(c)&&/^\d{4}-\d{2}-\d{2}$/.test(d.start)&&d.start>=c.validFrom,"Оформить абонемент можно только по действующему договору.");
  const end=shift(d.start,t.duration-1),price=d.price?positive("price"):t.price;
  add("sales",{contract:c.id,tariff:t.name,tariffId:t.id,sold:demoDay,start:d.start,end,price,userId:u.id});break;
 }
 case "cancelPass":{
  const sale=findRow("sales",d.id);
  requireThat(!sale.cancelled&&sale.end>=demoDay,"Абонемент уже завершён или отменён.");
  sale.cancelled=demoMoment();break;
 }
 case "reissue":{
  const c=findRow("clients",client),user=db.users.find(x=>x.client===client);
  requireThat(user&&!user.firstLogin&&user.sms==="Сбой передачи","Повторная выдача доступна после сбоя SMS до первого входа.");
  requireThat(String(c.phone||"").trim(),"Укажите телефон клиента.");
  return issueClientAccess(user,c,d);
 }
 case "password":{
  requireThat(d.password&&d.password.length>=8&&d.password===d.repeat,"Введите новый пароль от 8 символов и повторите его.");
  if(d.credentials)Object.assign(u,{hash:d.credentials.hash,salt:d.credentials.salt});
  return u.login;
 }
 case "admission":{
  const c=allowHealth(client,demoDay),kind=findRow("kinds",d.kind);
  requireThat(c.limits,"Для справки без ограничений отдельный допуск не требуется.");
  requireThat(!admissionFor(client,{kind:kind.id},c),"Для текущих версий допуск уже подтверждён.");
  add("admissions",{client,kind:kind.id,loadRevision:kind.revision,cert:c.id,certRevision:c.revision,approvedBy:u.id,approvedAt:demoMoment()});break;
 }
 case "analysisRule":{
  const metric=reportMetrics.find(m=>m.key===d.metric),threshold=Number(d.threshold);
  requireThat(metric&&["<",">","="].includes(d.comparison)&&String(d.threshold).trim()&&Number.isFinite(threshold),"Проверьте показатель, знак и значение порога.");
  const rule=db.rules.find(x=>x.metric===d.metric),values={metric:d.metric,comparison:d.comparison,threshold,updatedBy:u.id};
  if(rule)Object.assign(rule,values);else add("rules",values);break;
 }
 case "document":{
  if(d.mode==="revoke"){
   const consent=findRow("consents",d.consent),when=String(d.withdrawn||"").replace("T"," ");
   requireThat(consent.client===client&&!consent.revoked&&when>=consent.signed&&when<=demoMoment(),"Проверьте согласие и дату отзыва.");
   consent.revoked=when;
  }
  else if(d.mode==="consent"){const signed=d.signed||demoDay;requireThat(!validConsent(client,d.purpose),"Согласие для этой цели уже действует.");requireThat(signed<=demoDay&&(!d.until||d.until>=signed),"Проверьте сроки согласия.");add("consents",{client,signed,until:d.until||null,purpose:d.purpose||"health",text:val("text"),document:val("number"),revoked:null})}
  else{
   requireThat(validConsent(client),"Сначала зарегистрируйте письменное согласие.");
   requireThat(d.start<=demoDay&&d.end>=d.start,"Проверьте даты документа.");
   const institution=findRow("institutions",d.institution).id,number=val("number"),limits=String(d.limits||"").trim(),admitted=Number(d.admitted);
   requireThat([0,1].includes(admitted),"Укажите решение о допуске.");
   const prior=db.certificates.filter(c=>c.client===client&&c.institution===institution&&c.number===number);
   requireThat(!prior.some(c=>c.start===d.start&&c.end===d.end&&c.admitted===admitted&&c.limits===limits),"Такая версия справки уже зарегистрирована.");
   const revision=Math.max(0,...prior.map(c=>c.revision))+1;
   add("certificates",{client,institution,number,start:d.start,end:d.end,admitted,revision,limits});
  }
  break;
 }
 case "plan":case "editPlan":{
  const existing=action==="editPlan"?findRow("plans",d.id):null,room=findRow("rooms",d.room).id;
  requireThat(d.day>=demoDay&&d.start<d.end,"Проверьте дату и время интервала.");
  requireThat(!db.plans.some(p=>p!==existing&&p.room===room&&p.day===d.day&&p.approval!=="rejected"&&interval(p.start,p.end,d.start,d.end)),"План пересекается с другим интервалом зала.");
  requireThat(!existing||!db.classes.some(c=>c.plan===existing.id&&!c.cancelled),"Сначала перенесите или отмените занятия этого интервала.");
  const p={day:d.day,room,start:d.start,end:d.end,state:d.state,purpose:d.purpose?.trim()||"Занятия клуба",approval:"approved",updatedBy:u.id};
  if(existing)Object.assign(existing,p);else add("plans",p);break;
 }
 case "class":case "editClass":{
  const c=action==="editClass"?findRow("classes",d.id):null,p=findRow("plans",d.plan),trainer=findRow("trainers",d.trainer).id;
  if(c){
   const old=e.classes.find(lesson=>lesson.id===c.id);
   requireThat(!old.cancelled&&!old.confirmed&&later(old.day,old.start),"Изменить можно только предстоящее занятие.");
  }
  requireThat(p.state==="open"&&(!p.approval||p.approval==="approved")&&p.start<=d.start&&d.start<d.end&&p.end>=d.end&&later(p.day,d.start),"Выберите будущее время внутри согласованного открытого интервала.");
  requireThat(!e.classes.some(other=>other.id!==c?.id&&!other.cancelled&&other.day===p.day&&(other.room===p.room||other.trainer===trainer)&&interval(d.start,d.end,other.start,other.end)),"Зал или тренер заняты.");
  const room=item("rooms",p.room),kind=d.kind?findRow("kinds",d.kind):db.kinds.find(k=>k.name===d.name),capacity=d.capacity?positive("capacity"):room.capacity;
  requireThat(kind&&Number.isInteger(capacity)&&capacity<=room.capacity,"Проверьте вид занятия и вместимость зала.");
  const values={plan:p.id,trainer,kind:kind.id,name:val("name"),start:d.start,end:d.end,capacity,confirmed:false};
  if(c){
   const moved=e.bookings.filter(b=>b.class_id===c.id&&b.status==="booked");
   requireThat(moved.length<=capacity,"Число мест меньше числа действующих записей.");
   const remaining=e.bookings.filter(b=>b.class_id!==c.id);
   const target={...values,id:c.id,day:p.day,occupied:0};
   for(const booking of moved){
    try{
     bookingPass(target,booking.client,remaining,e.sales.filter(s=>s.id===booking.sale));
    }catch(error){throw Error("Перенос для клиента «"+booking.client_name+"» недоступен. "+error.message)}
   }
   Object.assign(c,values);
  }else add("classes",values);break;
 }
 case "cancelClass":{
  const c=e.classes.find(c=>c.id===Number(d.id));requireThat(c&&!c.cancelled&&later(c.day,c.start),"Занятие уже началось.");
  findRow("classes",c.id).cancelled=true;break;
 }
 case "completeClass":{
  const c=e.classes.find(c=>c.id===Number(d.id));requireThat(c&&!c.cancelled&&!c.confirmed&&c.trainer===u.trainer&&!later(c.day,c.end),"Занятие ещё не завершилось.");findRow("classes",c.id).confirmed=true;break;
 }
 case "book":{
  const c=e.classes.find(c=>c.id===Number(d.class_id));
  const s=bookingPass(c,client,e.bookings,e.sales);
  const cert=allowHealth(client,c.day);
  add("bookings",{class_id:c.id,client,sale:s.id,status:"booked",channel,author:u.name,createdBy:u.id,bookedAt:demoMoment(),admission:admissionFor(client,c,cert)?.id});break;
 }
 case "review":{
  const b=d.booking?e.bookings.find(x=>x.id===Number(d.booking)):null;
  const author=b?.client||client;
  findRow("clients",author);
  requireThat(role!=="client"||author===u.client,"Можно оставить отзыв только от своего имени.");
  const session=d.session?findRow("classes",d.session).id:b?.class_id||null;
  const trainer=!session&&d.trainer?findRow("trainers",d.trainer).id:null;
  requireThat(!session||!d.trainer,"Выберите связь с занятием или с тренером.");
  const stars=d.stars?Number(d.stars):null;
  requireThat(stars===null||Number.isInteger(stars)&&stars>=1&&stars<=5,"Оценка должна быть от 1 до 5.");
  const comment=val("comment");
  requireThat(!db.reviews.some(r=>r.client===author&&r.session===session&&r.trainer===trainer&&r.stars===stars&&r.comment===comment&&r.day===demoDay),"Такой отзыв уже сохранён.");
  add("reviews",{client:author,booking:b?.id||null,session,trainer,stars,comment,channel,author:u.name,enteredBy:u.id,day:demoDay,time:demoMoment()});break;
 }
 case "cancel":case "attendance":{
  const b=e.bookings.find(b=>b.id===Number(d.booking));
  requireThat(b&&(role!=="client"||u.client===b.client)&&(role!=="trainer"||b.trainer===u.trainer),"Запись недоступна.");
  requireThat(b.status==="booked"&&!b.classCancelled&&!b.visit,"Запись уже обработана или занятие отменено.");
  const row=findRow("bookings",b.id);
  if(action==="cancel"){
   requireThat(later(b.day,b.start),"Занятие уже началось.");
   row.status="cancelled";row.cancelledAt=demoMoment();break;
  }
  requireThat(!later(b.day,b.start),"Занятие ещё не началось.");
  const cert=allowHealth(b.client,b.day),sale=e.sales.find(x=>x.id===b.sale);
  requireThat(sale&&sale.start<=b.day&&sale.end>=b.day&&!sale.cancelled,"Абонемент недействителен.");
  requireThat(!cert.limits||admissionFor(b.client,b,cert),"Нужен актуальный допуск к виду занятия.");
  add("visits",{booking:b.id,confirmedBy:u.id,visitedAt:demoMoment()});
  row.status="visited";break;
 }
 case "measure":requireThat(d.day<=demoDay,"Дата замера в будущем.");add("measurements",{client,trainer:u.trainer,day:d.day,weight:positive("weight"),height:positive("height")});break;
 case "program":{
  const c=allowHealth(client,demoDay,"program"),m=findRow("measurements",d.measurement);
  requireThat(m.client===client,"Замер принадлежит другому клиенту.");
  requireThat(!c.limits||d.checked==="yes","Подтвердите соответствие программы ограничениям справки.");
  const versions=db.programs.filter(p=>p.client===client&&p.kind===d.kind).map(p=>p.version);
  add("programs",{client,trainer:u.trainer,measurement:m.id,certificate:c.id,certificateRevision:c.revision,limitsChecked:!c.limits||d.checked==="yes",kind:d.kind,content:val("content"),version:Math.max(0,...versions)+1,published:null});break;
 }
 case "publish":{
  const p=findRow("programs",d.id),cert=allowHealth(client,demoDay,"program");
  requireThat(!p.published&&p.client===client&&p.trainer===u.trainer&&cert.id===p.certificate&&cert.revision===p.certificateRevision&&(!cert.limits||p.limitsChecked)&&findRow("measurements",p.measurement).client===client,"Основания программы изменились. Подготовьте новую версию.");
  db.programs.filter(x=>x.client===client&&x.kind===p.kind&&x.published&&!x.archived).forEach(x=>x.archived=true);
  p.published=demoDay;break;
 }
 case "account":{const a=findRow("users",d.id);requireThat(a.id!==u.id,"Нельзя заблокировать текущий профиль.");a.enabled=Number(d.enabled);return `${a.name} · ${a.login}`}
 case "user":{
  const current=d.id?findRow("users",d.id):null,role=d.role;
  requireThat(roleNames[role]&&role!=="client"&&(!current||!current.client),"Выберите одну служебную роль.");
  requireThat(!current||current.id!==u.id||role==="system","Сохраните системную роль текущего пользователя.");
  const trainer=role==="trainer"?findRow("trainers",d.linkTrainer):null;
  requireThat(!trainer||!db.users.some(x=>x!==current&&x.trainer===trainer.id),"Для этого тренера уже есть учётная запись.");
  const values={name:trainer?.name||val("name"),login:uniqueLogin(val("login"),current?.id),roles:[role],client:null,trainer:trainer?.id||null,enabled:current?.enabled??1};
  if(current){Object.assign(current,values);return values.name+" · "+values.login}
  if(d.credentials)Object.assign(values,{hash:d.credentials.hash,salt:d.credentials.salt});
  add("users",values);
  return {target:values.name+" · "+values.login,login:values.login,plain:d.credentials?.plain};
 }
 case "catalogue":{
  const key=d.table;
  requireThat(role==="system"?key!=="kinds":key==="kinds"||key==="institutions","Справочник недоступен для этой роли.");
  requireThat(["rooms","trainers","tariffs","kinds","institutions"].includes(key),"Неизвестный справочник.");
  const row=d.id?findRow(key,d.id):null,name=val("name");
  requireThat(!db[key].some(x=>x!==row&&x.name.toLowerCase()===name.toLowerCase()),"Название уже используется.");
  const values={name};
  if(key==="rooms"){values.capacity=positive("capacity");requireThat(Number.isInteger(values.capacity),"Вместимость должна быть целым числом.");requireThat(!row||!e.classes.some(c=>c.room===row.id&&later(c.day,c.start)&&c.occupied>values.capacity),"В зале есть группы большего размера.");
}
  if(key==="tariffs"){
   values.price=positive("price");values.duration=d.duration?positive("duration"):row?.duration||30;
   requireThat(Number.isInteger(values.duration)&&(!row||row.duration===values.duration),"Для другой длительности создайте новый вид абонемента.");
  }
  if(key==="kinds"){
   values.load=val("load");values.revision=(row?.revision||1)+(row&&row.load!==values.load?1:0);
  }
  if(key==="institutions")values.address=val("address");
  if(key==="trainers")values.specialization=val("specialization");
  if(row)Object.assign(row,values);else add(key,values);break;
 }
 default:throw Error("Операция недоступна.");
 }
}
function uniqueLogin(value,except){const login=String(value||"").trim();requireThat(login&&!db.users.some(u=>u.id!==except&&u.login.toLowerCase()===login.toLowerCase()),"Укажите уникальный логин.");return login}


Object.assign(operationNames,{terminateContract:"Договор расторгнут",cancelPass:"Абонемент отменён",reissue:"Данные кабинета выданы повторно",password:"Пароль изменён",admission:"Подтверждён допуск к виду занятия",analysisRule:"Сохранено правило анализа"});
function issueClientAccess(user,client,data){
 const credentials=data.credentials;
 if(credentials)Object.assign(user,{hash:credentials.hash,salt:credentials.salt});
 user.sms=data.smsFailure==="yes"?"Сбой передачи":"Передано в учебный шлюз";
 return {target:user.login,login:user.login,phone:client.phone,sms:user.sms,plain:data.smsFailure==="yes"?undefined:credentials?.plain};
}
