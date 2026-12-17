
"use strict";
let directoryTab="rooms",saleFilter="all",reviewFilter="",planRoom="",auditDay="",auditOperation="";
const dirLabels={rooms:"Залы",trainers:"Тренеры",tariffs:"Виды абонементов",kinds:"Виды занятий",institutions:"Медучреждения"};
const approvalNames={approved:"Согласован",pending:"Требует подтверждения",rejected:"Отклонён"};
function showLogin(){
 if(dialog.open)dialog.close();
 $("#app").innerHTML=`<main class="entry"><aside class="entryArt">${wordmark()}</aside><section class="entryForm">
 <div class="entryTitle"><h1>Вход в систему</h1><p>Введите данные учётной записи.</p></div>
 <form id="loginForm"><div class="formgrid">${field("Логин","login","text","","autocomplete='username'")}${field("Пароль","password","password","","autocomplete='current-password'")}</div>
 <div class="error" role="alert"></div><div class="entryActions"><button class="btn primary" type="submit">Войти</button></div></form>
 <details class="extra-actions"><summary>Учебные учётные записи</summary><p class="detail">Начальный пароль для исходных учётных записей — demo.</p>
 ${table(["Роль","Логин"],Object.entries(roleNames).map(([role,label])=>[esc(label),role]))}</details></section></main>`;
}
function periodStatus(s){return s.cancelled?"Отменён":s.start>S.today?"Ожидает начала":s.end<S.today?"Истёк":"Действует"}
function smsSimulation(){return '<label class="toggle wide"><input type="checkbox" name="smsFailure" value="yes"> Учебная проверка: смоделировать сбой передачи SMS</label>'}
function showAccessResult(result){
 const body=result.sms?`<p>${esc(result.sms)} · ${esc(result.phone)}</p>`:"";
 const credentials=result.plain?`<p class="detail">Логин: <b>${esc(result.login)}</b><br>Начальный пароль: <b>${esc(result.plain)}</b></p>`:"";
 const hint=result.sms?(result.plain?"Данные показаны в окне учебного SMS-шлюза.":"Повторите выдачу в карточке договора до первого входа."):"Передайте данные сотруднику лично. Пароль показан один раз.";
 modal(result.sms?"Результат выдачи доступа":"Учётная запись создана",body+credentials+`<p class="detail">${esc(hint)}</p><div class="dialog-actions">${btn("Закрыть","close")}</div>`);
}
function filteredSales(){
 const labels={all:"Все абонементы",active:"Действует",future:"Ожидает начала",expired:"Истёк",cancelled:"Отменён"};
 const list=S.sales.filter(s=>includesSearch(s.name,s.number,s.tariff)).filter(s=>saleFilter==="all"||periodStatus(s)===labels[saleFilter]);
 return panel("Абонементы и продажи",pagedList("sales",list,saleTable),`<select id="saleFilter" aria-label="Состояние абонемента">${selectOpts(Object.entries(labels),saleFilter)}</select>`);
}
function documentsFor(c){
 const consents=db.consents.filter(x=>x.client===c.id).slice().reverse();
 const docs=db.certificates.filter(x=>x.client===c.id).sort((a,b)=>b.start.localeCompare(a.start)||b.id-a.id);
 const show=validConsent(c.id)||validConsent(c.id,"attendance")||validConsent(c.id,"program");
 return `<h3>Согласия на обработку данных</h3>${table(["Документ","Подписано","Действует до","Состояние"],consents.map(x=>[esc(x.document),esc(x.signed),esc(x.until||"Бессрочно"),badge(x.revoked?"Отозвано "+x.revoked:x.until&&x.until<S.today?"Истекло":"Действует")]))}<h3>Медицинские справки</h3>`+(show?table(["Номер и учреждение","Срок","Допуск","Ограничения"],docs.map(x=>[esc(x.number)+"<br>"+esc(item("institutions",x.institution)?.name),esc(x.start)+" — "+esc(x.end),badge(x.admitted?x.limits?"С ограничениями":"Допущен":"Без допуска",x.admitted?"":"warn"),esc(x.limits||"Не указаны")])):empty("Просмотр медицинских сведений приостановлен."));
}
let parentDialog=null;

function returnToParentDialog(){
 if(!parentDialog||!dialog.querySelector("#entry"))return false;
 const {type,id}=parentDialog;
 if(type==="profile")profile(id);else roster(id);
 return true;
}
const screenHelp={
 report:"Укажите даты обоих периодов и нужные фильтры. Результат включает значения, сравнение и проверку сохранённых порогов.",
 rules:"Выберите показатель, условие сравнения и порог в единицах этого показателя.",
 plans:"Укажите дату и зал. Внесите согласованный интервал работы или закрытия. Перед изменением интервала перенесите или отмените затронутые занятия.",
 schedule:"Выберите день недели или дату в календаре. В расписании администратора доступен справочник видов занятий.",
 clients:"Введите имя, затем откройте карточку. Здесь доступны договор, документы, назначение тренера и допуск к виду занятия.",
 sales:"Найдите клиента или номер договора. Первый договор открывает кабинет. Продажа доступна по действующему договору.",
 bookings:"Выберите день и запись. Визит подтверждают с начала занятия при фактическом присутствии. Запись можно отменить до начала.",
 trainerSchedule:"Откройте «Участники» и подтвердите фактическое присутствие. После окончания можно подтвердить проведение.",
 coaching:"Выберите закреплённого клиента. Для замеров и программ требуется действующее согласие.",
 programs:"Сохраните черновик, затем опубликуйте его. Предыдущая опубликованная версия того же вида перейдёт в архив.",
 cabinet:"Срок и статус абонемента, договоры и история доступны в кабинете. Сведения о здоровье видны при действующем согласии.",
 reviews:"Оставьте отзыв о клубе, тренере или посещённом занятии. Оценку можно пропустить.",
 accounts:"Сотруднику назначается одна роль. Начальный пароль показывается один раз после создания записи.",
 directory:"Выберите справочник и откройте нужную запись.",
 audit:"Фильтры по дате и операции помогают найти действие и его результат."
};
function showHelp(){
 const links=navs[S.role],current=links.find(([id])=>id===page);
 const currentHelp=`<h3>${esc(current[1])}</h3><p class="detail">${esc(screenHelp[page])}</p>`;
 const others=links.filter(([id])=>id!==page).map(([id,label])=>`<details class="help-topic"><summary>${esc(label)}</summary><p class="detail">${esc(screenHelp[id])}</p>${btn("Открыть раздел","page",{page:id},"tiny")}</details>`).join("");
 modal("Помощь · "+S.roles[S.role],currentHelp+others);
}
function profile(id){
 const c=S.clients.find(c=>c.id==id);if(!c)return;
 parentDialog={type:"profile",id};
 modal(c.name,`<p class="detail">${esc(c.phone)} · В клубе с ${esc(c.joined)}</p><p>Ответственный тренер · <b>${esc(c.trainer_name)}</b></p><div class="actions">${btn("Оформить договор","contract",{client:id})}${S.contracts.some(x=>x.client===c.id&&contractActive(x))?btn("Продать абонемент","sale",{client:id},"primary"):""}</div><details class="extra-actions"><summary>Данные и доступ</summary><div class="actions">${btn("Изменить контакты","editClient",{client:id})}${btn("Назначить тренера","assignment",{client:id})}${btn("Внести документ","document",{client:id})}${btn("Добавить медучреждение","catalogue",{table:"institutions"})}${validConsent(c.id,"attendance")?btn("Подтвердить допуск к виду","admission",{client:id}):""}</div></details><hr><h3>Договоры</h3>${contractTable(S.contracts.filter(x=>x.client===c.id))}<h3>Абонементы</h3>${saleTable(S.sales.filter(x=>x.client===c.id))}${documentsFor(c)}<h3>Записи и посещения</h3>${table(["Дата","Занятие","Статус"],S.bookings.filter(x=>x.client===c.id).map(x=>[esc(x.day),esc(x.name),badge(bookingStatus(x))]))}`);
 dialog.classList.add("large");
}
function planScreen(){
 const data=S.plans.filter(p=>p.day===selectedDay&&(!planRoom||p.room==planRoom)).sort((a,b)=>a.start.localeCompare(b.start));
 const room=`<select id="planRoom" aria-label="Зал">${selectOpts([["","Все залы"],...opts(S.rooms)],planRoom)}</select>`;
 return head("План работы залов","Согласованные интервалы доступности и закрытия.",btn("Новый интервал","plan",{},"primary"))+weekPicker()+
 panel("Интервалы на "+date(selectedDay,true),table(["Зал","Время","Назначение","Состояние","Согласование","Действие"],data.map(p=>[esc(p.name),p.start+"–"+p.end,esc(p.purpose||"Групповые занятия"),badge(p.state==="open"?"Открыт":"Закрыт"),badge(approvalNames[p.approval]||"Согласован"),p.day>=S.today?btn("Изменить","editPlan",{id:p.id},"tiny"):"—"])),room);
}
function planForm(kind,id){
 const roomId=S.rooms[0].id;
 let day=selectedDay>=S.today?selectedDay:S.today;
 if(!id)while(S.plans.some(p=>p.room===roomId&&p.day===day&&p.approval!=="rejected"&&interval(p.start,p.end,"07:00","22:00")))day=shift(day,1);
 const p=id?findRow("plans",id):{day,start:"07:00",end:"22:00",room:roomId,state:"open"};
 form(kind==="plan"?"Новый интервал зала":"Изменить интервал",kind,choice("Зал","room",opts(S.rooms),p.room)+field("Дата","day","date",p.day)+field("Начало","start","time",p.start)+field("Окончание","end","time",p.end)+choice("Доступность","state",[["open","Открыт"],["closed","Закрыт"]],p.state)+field("Назначение","purpose","text",p.purpose||"Групповые занятия"),id?{id}:{},"Сохранить согласованный интервал");
}
function classForm(kind,id){
 const c=id?findRow("classes",id):{start:"14:00",end:"14:50"};
 const available=S.plans.filter(p=>p.day>=S.today&&p.state==="open"&&p.approval==="approved");
 if(!available.length){notice("Сначала внесите согласованный открытый интервал.");return;}
 form(id?"Перенести занятие":"Новое занятие",kind,choice("Зал и интервал плана","plan",available.map(p=>[p.id,p.day+" · "+p.name+" · "+p.start+"–"+p.end]),c.plan||available.find(p=>p.day===selectedDay)?.id)+choice("Тренер","trainer",opts(S.trainers),c.trainer)+choice("Вид занятия","kind",opts(db.kinds),c.kind)+field("Название занятия","name","text",c.name||db.kinds[0].name)+field("Начало","start","time",c.start)+field("Окончание","end","time",c.end)+field("Число мест","capacity","number",c.capacity||item("rooms",available.find(p=>p.id===(c.plan||available.find(p=>p.day===selectedDay)?.id))?.room||available[0].room).capacity,'min="1" step="1"'),id?{id}:{});
 const f=$("#entry");
 f.elements.plan.addEventListener("change",()=>{const p=findRow("plans",f.elements.plan.value);f.elements.capacity.value=item("rooms",p.room).capacity;});
 f.elements.kind.addEventListener("change",()=>{f.elements.name.value=findRow("kinds",f.elements.kind.value).name;});
}
function trainerScreen(){
 const list=S.schedule.filter(c=>c.day===selectedDay);
 return head("Моё расписание",S.user+" · Занятия и списки участников.")+weekPicker()+panel("Занятия тренера",table(["Время","Занятие","Зал","Участников","Действия"],list.map(c=>[c.start+"–"+c.end,esc(c.name),esc(c.room_name),num(c.occupied),`<div class="actions">${btn("Участники","roster",{id:c.id},"tiny")}${c.confirmed?badge("Проведение подтверждено"):!later(c.day,c.end)?btn("Подтвердить проведение","completeClass",{id:c.id},"tiny"):""}</div>`])));
}
function roster(id){
 const c=S.schedule.find(x=>x.id==id),list=S.bookings.filter(b=>b.class_id==id);
 parentDialog={type:"roster",id};
 modal(c.name,`<p class="detail">${esc(c.day)} · ${esc(c.start)} · ${esc(c.room_name)}</p>`+table(["Клиент","Запись","Отметка"],list.map(b=>[esc(b.client_name),badge(statuses[b.status]),b.status==="booked"&&!b.classCancelled&&!future(b)?btn("Подтвердить визит","attendance",{id:b.id},"tiny"):"—"])));
}
function admissionDescription(client,session){
 if(!client)return "Выберите клиента, чтобы проверить допуск.";
 try{
  const cert=allowHealth(client,session.day);
  return cert.limits?(admissionFor(client,session,cert)?"Допуск к виду подтверждён.":"Нужен актуальный допуск к виду занятия."):"Допуск по справке действует без ограничений.";
 }catch(error){return error.message}
}
function bookingLimits(){
 const box=$("#bookingLimits"),form=$("#entry");
 if(box)box.textContent=admissionDescription(Number(form.elements.client.value),S.schedule.find(c=>c.id==form.elements.class_id.value));
}
function reviewScreen(){
 const list=db.reviews.map(r=>{
  const booking=db.bookings.find(b=>b.id===r.booking),lesson=item("classes",r.session||booking?.class_id),client=item("clients",r.client||booking?.client);
  return {...r,clientName:client?.name,subject:lesson?.name||item("trainers",r.trainer)?.name||"Клуб"};
 }).filter(r=>(!reviewFilter||r.stars==reviewFilter)&&includesSearch(r.clientName,r.subject,r.comment));
 return head("Отзывы","Отзывы о клубе, тренерах и занятиях.",btn("Внести отзыв","review",{},"primary")+searchBox("Имя, занятие или текст"))+
 panel("Отзывы",pagedList("reviews",list,items=>table(["Дата","Клиент","Отзыв о","Оценка","Текст","Внёс","Канал"],items.map(r=>[esc(r.day),esc(r.clientName),esc(r.subject),r.stars==null?"—":num(r.stars),esc(r.comment),esc(r.author),r.channel==="staff"?"Ресепшен":"Кабинет"]))),`<select id="reviewFilter" aria-label="Фильтр оценок">${selectOpts([["","Все оценки"],...[5,4,3,2,1].map(n=>[n,n])],reviewFilter)}</select>`);
}
function usersScreen(){
 return head("Пользователи и роли","Учётные записи, привязка к клиенту или тренеру и доступ к системе.",btn("Создать пользователя","user",{},"primary"))+
 panel("Учётные записи",table(["Имя и логин","Роли","Состояние","Действия"],db.users.filter(u=>matches(u)||u.login.toLowerCase().includes(search.toLowerCase())).map(u=>[esc(u.name)+"<br><small>"+esc(u.login)+"</small>",u.roles.map(k=>badge(roleNames[k])).join(" "),badge(u.enabled?"Активен":"Заблокирован",u.enabled?"":"warn"),`<div class="actions">${u.client?"":btn("Изменить","user",{id:u.id},"tiny")}${u.id!==identity.id?btn(u.enabled?"Блокировать":"Разблокировать","account",{id:u.id,enabled:u.enabled?0:1},"tiny"):""}</div>`])),searchBox());
}
function userForm(id){
 const user=id?findRow("users",id):{};
 form(id?"Редактирование сотрудника":"Новый сотрудник","user",field("Логин","login","text",user.login)+choice("Служебная роль","role",Object.entries(roleNames).filter(([role])=>role!=="client"),user.roles?.[0])+'<div class="wide" id="userLinks"></div>',id?{id}:{});
 const f=$("#entry");
 const links=()=>{
  $("#userLinks").innerHTML=f.elements.role.value==="trainer"?choice("Профиль тренера","linkTrainer",opts(db.trainers),user.trainer):field("ФИО сотрудника","name","text",user.name);
 };
 links();f.elements.role.addEventListener("change",links);
}
function catalogForm(d){
 const row=d.id?findRow(d.table,d.id):{},k=d.table;
 const extra=k==="rooms"?field("Вместимость","capacity","number",row.capacity,'min="1"'):
  k==="institutions"?field("Адрес","address","text",row.address):
  k==="tariffs"?field("Цена, ₽","price","number",row.price,'min="0.01" step="0.01"')+field("Длительность, дней","duration","number",row.duration||30,d.id?'readonly':'min="1" step="1"'):
  k==="kinds"?area("Описание нагрузки","load",row.load||""):
  k==="trainers"?field("Специализация","specialization","text",row.specialization||"Групповые занятия"):"";
 form(dirLabels[k]+" · "+(d.id?"редактирование":"новая запись"),"catalogue",field("Название","name","text",row.name)+extra,{table:k,...(d.id?{id:d.id}:{})});
}
function kindsTable(){
 return table(["Вид занятия","Нагрузка","Версия нагрузки","Действия"],db.kinds.map(k=>[esc(k.name),esc(k.load),num(k.revision),btn("Изменить","catalogue",{table:"kinds",id:k.id},"tiny")]));
}
function directoryScreen(){
 const key=directoryTab,rows=db[key];
 return head("Справочники","Залы, специалисты и условия обслуживания.",btn("Добавить запись","catalogue",{table:key},"primary"))+
 `<div class="tabstrip">${Object.entries(dirLabels).filter(([k])=>k!=="kinds").map(([k,n])=>btn(n,"dirTab",{tab:k},k===key?"active":"")).join("")}</div>`+
 panel(dirLabels[key],key==="kinds"?kindsTable():table(["Название",...(key==="rooms"?["Вместимость"]:key==="institutions"?["Адрес"]:key==="trainers"?["Специализация"]:key==="tariffs"?["Стоимость","Длительность, дней"]:[]),""],rows.map(x=>[esc(x.name),...(key==="rooms"?[num(x.capacity)]:key==="institutions"?[esc(x.address)]:key==="trainers"?[esc(x.specialization||"—")]:key==="tariffs"?[money(x.price),num(x.duration)]:[]),btn("Изменить","catalogue",{table:key,id:x.id},"tiny")])));
}
function auditScreen(){
 const events=db.audit.slice().reverse().filter(r=>(!auditDay||r.day===auditDay)&&(!auditOperation||r.event===auditOperation)&&includesSearch(r.name,r.target,r.event,r.day,r.result));
 const history=pagedList("audit",events,rows=>table(["Дата и время","Пользователь","Действие","Объект","Результат"],rows.map(r=>[esc(r.time||r.day),esc(r.name),esc(r.event),esc(r.target||"—"),esc(r.result||"Выполнено")]),"Событий по запросу нет."));
 const filters=`<div class="actions list-filters">${searchBox("Пользователь или объект")}<input type="date" id="auditDay" aria-label="Дата события" value="${esc(auditDay)}"><select id="auditOperation" aria-label="Операция">${selectOpts([["","Все операции"],...Array.from(new Set(db.audit.map(r=>r.event))).sort().map(x=>[x,x])],auditOperation)}</select></div>`;
 return head("Журнал действий","Операции и результаты их выполнения.")+panel("События",history,filters);
}
function rulesScreen(){
 return head("Правила анализа","Порог проверяется по значению текущего периода.",btn("Задать правило","analysisRule",{},"primary"))+
 panel("Пороги показателей",table(["Показатель","Сравнение","Порог","Единица","Действие"],db.rules.map(rule=>{
  const m=reportMetrics.find(x=>x.key===rule.metric);
  return [esc(m.label),esc(rule.comparison),num(rule.threshold),esc(m.unit),btn("Изменить","analysisRule",{id:rule.id},"tiny")];
 }),"Правила ещё не заданы."));
}
function fullReport(){
 const heading=head("Аналитический отчёт","Текущий и базовый периоды",btn(R?"Параметры отчёта":"Сформировать отчёт","filters",{},"primary"));
 if(!R)return heading+empty("Укажите периоды и фильтры для расчёта.");
 const metricValue=(metric,period)=>!R.applicable[metric.key]?"Фильтр неприменим":R[period][metric.key]===null?"Нет данных":num(Math.round(R[period][metric.key]*100)/100);
 const rows=reportMetrics.map(m=>[esc(m.label+" · "+m.unit),metricValue(m,"current"),metricValue(m,"previous"),difference(R,m),thresholdText(R,m.key)||"—"]);
 const dates=`<p class="detail">Текущий период: ${esc(R.start)} — ${esc(R.end)}. Базовый: ${esc(R.baseStart)} — ${esc(R.baseEnd)}.</p>`;
 const breakdown=panel("По залам",table(["Период","Зал","Наполняемость, %","Использование времени, %"],["current","previous"].flatMap((key,i)=>R[key].halls.map(h=>[i?"Базовый":"Текущий",esc(h.name),R.applicable.load?h.seats?num(Math.round(h.visits*1000/h.seats)/10):"Нет данных":"Фильтр неприменим",R.applicable.use?h.open?num(Math.round(h.used*1000/h.open)/10):"Нет данных":"Фильтр неприменим"]))))+
 panel("По тренерам",table(["Период","Тренер","Занятия","Средняя оценка","Число оценок"],["current","previous"].flatMap((key,i)=>R[key].trainers.map(t=>[i?"Базовый":"Текущий",esc(t.name),R.applicable.classes?num(t.classes):"Фильтр неприменим",R.applicable.rating?t.rating===null?"Нет данных":num(Math.round(t.rating*100)/100):"Фильтр неприменим",R.applicable.ratings?num(t.ratings):"Фильтр неприменим"]))));
 return heading+dates+panel("Показатели двух периодов",table(["Показатель","Текущий период","Базовый период","Изменение","Порог"],rows))+
 panel("Динамика визитов",R.applicable.visits?graph():empty("Фильтр неприменим"))+breakdown;
}
function extendedAction(a,d){
 switch(a){
 case "help":showHelp();break;
 case "logout":identity=null;R=null;filters={};showLogin();break;
 case "profile":profile(d.client);break;
 case "editClient":{const c=findRow("clients",d.client);form("Изменить контакты",a,field("Фамилия и имя","name","text",c.name)+field("Телефон","phone","tel",c.phone)+field("Электронная почта","email","email",c.email||""),{client:c.id});$("#entry").elements.email.required=false;break}
 case "user":userForm(d.id);break;
 case "account":form("Изменить доступ",a,"",{id:d.id,enabled:d.enabled},"Подтвердить",(d.enabled==="1"?"Разблокировать":"Заблокировать")+" профиль «"+findRow("users",d.id).name+"»?");break;
 case "dirTab":directoryTab=d.tab;renderPage();break;
 case "catalogue":catalogForm(d);break;
 case "kinds":modal("Виды занятий",btn("Добавить вид","catalogue",{table:"kinds"},"primary")+kindsTable());break;
 case "analysisRule":{
  const rule=d.id?findRow("rules",d.id):{};
  form("Правило анализа",a,choice("Показатель","metric",reportMetrics.map(m=>[m.key,m.label+" · "+m.unit]),rule.metric)+choice("Сравнение","comparison",[["<","Ниже порога"],[">","Выше порога"],["=","Равно порогу"]],rule.comparison)+field("Порог","threshold","number",rule.threshold,'step="any"'),{},"Сохранить правило");break;
 }
 case "plan":case "editPlan":planForm(a,d.id);break;
 case "class":case "editClass":classForm(a,d.id);break;
 case "cancelClass":form("Отменить занятие?",a,"",{id:d.id},"Отменить занятие","Записи участников получат статус отмены.");break;
 case "roster":roster(d.id);break;
 case "completeClass":form("Подтвердить проведение занятия?",a,"",{id:d.id},"Подтвердить");break;
 default:return false;
 }
 return true;
}
document.addEventListener("change",e=>{
 const id=e.target.id;
 switch(id){
 case "attendanceClass":attendanceClass=e.target.value;listPages.delete("attendance");break;
 case "saleFilter":saleFilter=e.target.value;listPages.delete("sales");break;
 case "planRoom":planRoom=e.target.value;break;
 case "auditDay":auditDay=e.target.value;listPages.delete("audit");break;
 case "auditOperation":auditOperation=e.target.value;listPages.delete("audit");break;
 case "reviewFilter":reviewFilter=e.target.value;listPages.delete("reviews");break;
 default:return;
 }
 renderPage();document.getElementById(id).focus();
});
document.addEventListener("submit",async e=>{
 if(e.target.id!=="loginForm")return;
 e.preventDefault();
 const form=e.target,fields=new FormData(form),button=form.querySelector("[type=submit]");
 button.disabled=true;
 try{
  await loginWithPassword(String(fields.get("login")),String(fields.get("password")));
  R=null;filters={};saleFilter="all";reviewFilter="";planRoom="";bookingFrom="";bookingTo="";auditDay="";auditOperation="";
  await load(true);window.scrollTo(0,0);
 }catch(error){form.querySelector(".error").textContent=error.message}
 finally{button.disabled=false}
});
window.addEventListener("storage",e=>{
 if(e.key!==stateKey&&e.key!==null)return;
 refreshSavedData();
 if(identity&&(!actor()?.enabled||!actor().roles.includes(identity.role))){
  identity=null;showLogin();notice("Доступ профиля изменился. Выберите доступную учётную запись.");
 }else if(document.querySelector(".side")){load()}
 else if(identity&&!dialog.open){load()}
});
showLogin();

