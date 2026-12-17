
const $ = (s,root=document)=>root.querySelector(s)
const esc = value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))
const num = n=>n==null?"—":Number(n).toLocaleString("ru-RU")
const money = n=>n==null?"—":num(n)+" ₽"
const date = (s,long=false)=>new Date(s+"T12:00:00").toLocaleDateString("ru-RU",{day:"numeric",month:long?"long":"short"})
const shift=(s,n)=>{const d=new Date(s+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
const glyphs={
 pulse:"M2 12h5l3-8 4 16 3-8h5",overview:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",chart:"M3 3v18h18 M7 16l4-6 4 3 6-8",calendar:"M4 6h16v15H4z M4 10h16 M8 3v5 M16 3v5",wallet:"M3 6h17v14H3z M3 6l12-3v3 M15 11h6v5h-6z",users:"M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M2 21v-2a7 7 0 0 1 14 0v2 M16 5a4 4 0 0 1 0 7 M19 15q3 2 3 6",layers:"m12 3 10 5-10 5L2 8z M2 12l10 5 10-5 M2 16l10 5 10-5",switch:"m6 9 6-5 6 5 M6 15l6 5 6-5",filter:"M3 6h10m4 0h4 M3 12h3m4 0h11 M3 18h12m4 0h2 M13 3v6 M7 9v6 M16 15v6",file:"M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8 M8 16h6",check:"m4 12 5 5 11-11",clock:"M12 3a9 9 0 1 0 .01 0 M12 6v6l4 2",door:"M4 21h16 M6 21V4h12v17 M14 13h1",star:"m12 3 3 6 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z"}
const icon=k=>`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[k]||glyphs.file}"/></svg>`
const navs={
 manager:[["report","Аналитический отчёт"],["rules","Правила анализа"]],
 staff:[["clients","Клиенты"],["sales","Договоры и абонементы"],["plans","План работы залов"],["schedule","Расписание"],["bookings","Записи и посещения"],["reviews","Отзывы"]],
 trainer:[["trainerSchedule","Моё расписание"],["coaching","Мои клиенты"],["programs","Программы"]],
 client:[["cabinet","Личный кабинет"],["schedule","Расписание"],["bookings","Мои записи"],["programs","Мои программы"]],
 system:[["accounts","Пользователи и роли"],["directory","Справочники"],["audit","Журнал действий"]]
}
const statuses={booked:"Записан",visited:"Посетил",cancelled:"Отмена",absent:"Визит не подтверждён"}
let S,R,page,filters={},selectedDay="",scheduleDate="",modalOpener,clickedControl,search="",person=0,attendanceClass="",noticeTimer
const dialog=$("#dialog")
const badge=(s,type="")=>`<span class="badge ${type}">${esc(s)}</span>`
const btn=(label,action,data={},cls="")=>`<button type="button" class="btn ${cls}" data-action="${action}" ${Object.entries(data).map(([k,v])=>`data-${k}="${esc(v)}"`).join(" ")}>${esc(label)}</button>`
const empty=s=>`<p class="empty">${esc(s)}</p>`
const table=(heads,body,none="Пока нет записей.")=>body.length
 ? `<div class="tablebox"><table role="table"><thead role="rowgroup"><tr role="row">${heads.map(h=>`<th role="columnheader" scope="col">${esc(h||"Действия")}</th>`).join("")}</tr></thead><tbody role="rowgroup">${body.map(r=>`<tr role="row">${r.map((x,i)=>`<td role="cell"><span class="mobile-cell-label" aria-hidden="true">${esc(heads[i]||"Действия")}</span><div class="cell-value">${x??"—"}</div></td>`).join("")}</tr>`).join("")}</tbody></table></div>`
 : empty(none)
const listPages=new Map()
function pagedList(key,items,render){
 const size=15,last=Math.max(0,Math.ceil(items.length/size)-1)
 const index=Math.max(0,Math.min(listPages.get(key)||0,last))
 listPages.set(key,index)
 if(!last)return render(items)
 const start=index*size,end=Math.min(start+size,items.length)
 return render(items.slice(start,end))+`<nav class="list-pages" aria-label="Страницы списка">
 <span role="status">${start+1}–${end} из ${items.length}</span>
 ${index?btn("Предыдущие","listPage",{key,index:index-1},"tiny"):""}
 ${index<last?btn("Следующие","listPage",{key,index:index+1},"tiny"):""}
 </nav>`
}
const panel=(title,content,action="",anchor="")=>`<section class="panel"><div class="panelhead"><h2${anchor?` id="${esc(anchor)}" tabindex="-1"`:""}>${esc(title)}</h2>${action}</div>${content}</section>`
const head=(title,sub,action="")=>`<div class="heading"><div><h1>${esc(title)}</h1>${sub?`<p>${esc(sub)}</p>`:""}</div><div class="actions">${action}</div></div>`
const opts=(items,key="id",label="name")=>items.map(x=>[x[key],x[label]])
const selectOpts=(items,value)=>items.map(([id,name])=>`<option value="${esc(id)}"${String(id)===String(value)?" selected":""}>${esc(name)}</option>`).join("")
function notice(msg){$("#notice").textContent=msg;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$("#notice").textContent="",4500)}
async function load(reset=false){S=sessionView();if(reset||!navs[S.role].some(x=>x[0]===page)){page=navs[S.role][0][0];selectedDay=S.today;scheduleDate=S.today;search="";person=0;attendanceClass="";listPages.clear();history.replaceState({role:S.role,page},"")}draw()}
function wordmark(){
 return '<div class="brand">Фитнес клуб</div>'
}
function draw(){
 const nav=navs[S.role],mainCount=S.role==="client"?3:2
 const navItem=([id,label],extra=false)=>`<button class="nav ${id===page?"on":""} ${extra?"nav-extra":""}" data-action="page" data-page="${id}" ${id===page?'aria-current="page"':""}>${esc(label)}</button>`
 const additional=nav.slice(mainCount)
 const more=additional.length?`<details class="nav-more"><summary class="nav ${additional.some(([id])=>id===page)?"on":""}">Ещё</summary><div>${additional.map(item=>navItem(item)).join("")}</div></details>`:""
 $("#app").innerHTML=`<div class="app"><aside class="side">${wordmark()}<nav aria-label="Разделы">${nav.map((item,index)=>navItem(item,index>=mainCount)).join("")}${more}</nav><div class="sidefoot"><button class="role" data-action="roles" title="Учётная запись" aria-label="Учётная запись"><span><b>${esc(S.user)}</b><small>${esc(S.roles[S.role])}</small></span>${icon("switch")}</button></div></aside><main class="main"><header class="top"><span>Демо · ${date(S.today,true)} ${S.today.slice(0,4)}</span>${btn("Помощь","help",{},"tiny")}</header><div class="content" id="content"></div></main></div>`
 renderPage()
}
function renderPage(){const views={report:fullReport,rules:rulesScreen,schedule,plans:planScreen,sales,clients,bookings,coaching,programs,cabinet,accounts:usersScreen,trainerSchedule:trainerScreen,directory:directoryScreen,audit:auditScreen,reviews:reviewScreen};$("#content").innerHTML=views[page]()}
function difference(report,metric){
 const a=report.current[metric.key],b=report.previous[metric.key];
 if(!report.applicable[metric.key])return "Фильтр неприменим";
 if(a===null||b===null||metric.unit!=="%"&&b===0)return "Не рассчитывается";
 const delta=metric.unit==="%"?a-b:(a-b)*100/b;
 const rounded=Math.round(Math.abs(delta)*10)/10;
 return (delta<0?"−":rounded>0?"+":"")+num(rounded)+(metric.unit==="%"?" п. п.":" %");
}
function chartValues(i){
 const point=(start,series)=>i<series.length?`${date(shift(start,i),true)} — ${num(series[i])} визитов`:"За пределами периода";
 return point(R.start,R.current.series)+" · "+point(R.baseStart,R.previous.series);
}
function graph(height=246){
 const a=R.current.series,b=R.previous.series,w=620,h=height,left=35,right=10,top=10,bottom=35,ph=h-top-bottom,length=Math.max(a.length,b.length),step=(w-left-right)/Math.max(1,length-1),max=Math.max(4,Math.ceil(Math.max(...a,...b)/4)*4)
 const x=i=>left+(length===1?(w-left-right)/2:i*step),y=v=>top+ph-v/max*ph
 const line=arr=>arr.map((v,i)=>(i?"L":"M")+x(i).toFixed(1)+" "+y(v).toFixed(1)).join(" ")
 const ticks=[...new Set(Array.from({length:Math.min(5,a.length)},(_,i)=>Math.round(i*(a.length-1)/Math.max(1,Math.min(5,a.length)-1))))]
 return `<div class="legend"><span><i class="key"></i>Выбранный период</span><span><i class="key prev"></i>Базовый период</span></div><svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="Посещения по дням за выбранный и базовый периоды">${[0,1,2,3,4].map(i=>`<line x1="${left}" x2="${w-right}" y1="${y(max*i/4)}" y2="${y(max*i/4)}" stroke="var(--line)" /><text x="${left-9}" y="${y(max*i/4)+4}" text-anchor="end">${num(max*i/4)}</text>`).join("")}<path d="${line(b)}" stroke="var(--chart-reference)" fill="none" stroke-width="2" stroke-dasharray="5 5"/><path d="${line(a)}" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round" fill="none"/>${a.map((v,i)=>`<circle data-chart-point="${i}" cx="${x(i)}" cy="${y(v)}" r="${a.length<32?3:1.5}" fill="var(--accent)"><title>${date(shift(R.start,i))} · ${v} посещ.</title></circle>`).join("")}${ticks.map((i,j)=>`<text x="${x(i)}" y="${h-8}" text-anchor="${ticks.length===1?"middle":j===0?"start":j===ticks.length-1?"end":"middle"}">${date(shift(R.start,i))}</text>`).join("")}<circle id="selectedChartPoint" cx="${x(a.length-1)}" cy="${y(a.at(-1))}" r="6" fill="var(--accent)" stroke="var(--paper)" stroke-width="2"/></svg><label class="chart-readout"><span>Дата на графике</span><input id="chartDay" type="range" min="0" max="${length-1}" value="${a.length-1}" aria-valuetext="${esc(chartValues(a.length-1))}" ${length===1?"disabled":""}></label><output id="chartValues" for="chartDay">${chartValues(a.length-1)}</output><details class="chart-data"><summary>Данные графика</summary>${table(["Дата","Посещения","Дата сравнения","Посещения"],Array.from({length},(_,i)=>[i<a.length?date(shift(R.start,i)):"—",num(a[i]),i<b.length?date(shift(R.baseStart,i)):"—",num(b[i])]))}</details>`
}
const future=c=>!c.classCancelled&&!c.cancelled&&later(c.day,c.start)
function sessionRows(data,interactive,showDate){
 const staff=S.role==="staff"
 return data.map(c=>{
  const occupied=S.role==="client"&&S.bookings.some(b=>b.class_id===c.id&&b.status==="booked")
  const canTry=future(c)&&c.occupied<c.capacity
  const reason=S.role==="client"&&!occupied&&canTry?bookingBlockReason(c,actor().client,S.bookings,S.sales):""
  const booking=occupied?`<span class="badge" tabindex="-1" data-booked-class="${c.id}">Вы записаны</span>`
   :reason?`<small class="booking-reason">${esc(reason)}</small>`
   :canTry?btn(staff?"Записать":"Записаться","book",{id:c.id},"tiny")
   :badge(future(c)?"Мест нет":"Запись закрыта","neutral")
  const edit=staff&&future(c)?btn("Перенести","editClass",{id:c.id},"tiny")+btn("Отменить занятие","cancelClass",{id:c.id},"tiny"):""
  const when=(showDate?date(c.day,true)+" · ":"")+c.start+"–"+c.end
  return {c,when,actions:interactive?`<div class="actions">${booking}${edit}</div>`:""}
 })
}
function sessionTable(data,interactive=true,showDate=false){
 if(!data.length)return empty("На эту дату занятий нет.")
 const rows=sessionRows(data,interactive,showDate)
 const desktop=table([showDate?"Дата и время":"Время","Занятие","Тренер","Зал",S.role==="client"?"Свободно мест":"Записано",...(interactive?["Действия"]:[])],rows.map(({c,when,actions})=>[esc(when),"<strong>"+esc(c.name)+"</strong>",esc(c.trainer_name),esc(c.room_name),(S.role==="client"?num(Math.max(0,c.capacity-c.occupied)):num(c.occupied)+" / "+num(c.capacity)),...(interactive?[actions]:[])]))
 const mobile=rows.map(({c,when,actions})=>`<li><div class="session-info"><span class="session-time">${esc(when)}</span><strong>${esc(c.name)}</strong><small>${esc(c.room_name)} · ${esc(c.trainer_name)}</small><small>Свободно мест: ${num(Math.max(0,c.capacity-c.occupied))}</small></div>${actions}</li>`).join("")
 return `<div class="sessions-desktop">${desktop}</div><ul class="sessions-mobile">${mobile}</ul>`
}


function clientAgenda(sessions){
 const list=items=>`<ul class="client-agenda">${sessionRows(items,true,false).map(({c,actions})=>{
  const places=Math.max(0,c.capacity-c.occupied)
  return `<li><div class="agenda-time"><time datetime="${c.day}T${c.start}">${esc(c.start)}</time><span>до ${esc(c.end)}</span></div>
   <div class="agenda-class"><strong>${esc(c.name)}</strong><span>${esc(c.room_name)} · ${esc(c.trainer_name)}</span></div>
   <div class="agenda-availability">${future(c)?`<span>${places?"Свободно мест: "+num(places):"Группа заполнена"}</span>`:""}${actions}</div></li>`
 }).join("")}</ul>`
 const upcoming=sessions.filter(future),past=sessions.filter(c=>!future(c))
 if(!sessions.length)return empty("На этот день занятий нет.")
 return (upcoming.length?list(upcoming):empty("Предстоящих занятий на этот день нет."))+
  (past.length?`<details class="agenda-history"><summary>Уже начались (${num(past.length)})</summary>${list(past)}</details>`:"")
}

function weekPicker(){
 const compact=S.role==="client"&&page==="schedule"
 const offset=(new Date(selectedDay+"T12:00:00Z").getUTCDay()+6)%7
 const monday=shift(selectedDay,-offset),sunday=shift(monday,6)
 const weekday=new Intl.DateTimeFormat("ru-RU",{weekday:"short",timeZone:"UTC"})
 const days=Array.from({length:7},(_,i)=>{
  const day=shift(monday,i),count=S.schedule.filter(c=>c.day===day&&future(c)).length,label=weekday.format(new Date(day+"T12:00:00Z"))
  return `<button type="button" class="week-day" data-action="selectDay" data-day="${day}" ${day===S.today?'aria-current="date"':""} aria-pressed="${day===selectedDay}" aria-label="${date(day,true)}${day===S.today?", сегодня":""}, предстоящих занятий: ${count}"><span>${label}</span><strong>${Number(day.slice(-2))}</strong>${compact?"":`<small>${count}</small>`}</button>`
 }).join("")
 const field=`<input type="date" id="scheduleDay" aria-label="Перейти к дате" value="${esc(selectedDay)}">`
 const calendar=compact?`<details class="schedule-calendar"><summary class="btn" aria-label="Перейти к дате">${icon("calendar")}</summary><div>${field}</div></details>`:field
 return `<section class="week-picker ${compact?"week-compact":""}" aria-label="Выбор даты занятия"><div class="week-top">
  ${compact?"":"<h2>Неделя занятий</h2>"}
  <div class="actions">
   <button type="button" class="btn week-arrow" data-action="selectDay" data-day="${shift(selectedDay,-7)}" data-week="previous" aria-label="Предыдущая неделя">‹</button>
   <strong>${date(monday)} — ${date(sunday)}</strong>
   <button type="button" class="btn week-arrow" data-action="selectDay" data-day="${shift(selectedDay,7)}" data-week="next" aria-label="Следующая неделя">›</button>
  </div>
  ${calendar}
 </div>${compact?"":"<p class=\"week-note\">Предстоящие занятия по дням</p>"}<div class="week-days" role="group" aria-label="Дни недели">${days}</div></section>`
}
function focusHeading(pointer=false){
 const heading=$("#content h1")
 if(heading){heading.tabIndex=-1;heading.classList.toggle("pointer-heading",pointer);heading.focus({preventScroll:true})}
}
function focusAction(source){
 if(!source){focusHeading();return}
 const keys=Object.keys(source.dataset)
 const replacement=Array.from(document.querySelectorAll("[data-action]")).find(el=>el.getClientRects().length&&keys.every(key=>el.dataset[key]===source.dataset[key]))
 const booked=source.dataset.action==="book"&&Array.from(document.querySelectorAll("[data-booked-class]")).find(el=>el.getClientRects().length&&el.dataset.bookedClass===source.dataset.id)
 if(replacement||booked)(replacement||booked).focus({preventScroll:true})
 else focusHeading()
}
function selectScheduleDay(day,fromCalendar=false,week=""){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return
 if(page==="bookings"&&day!==selectedDay){attendanceClass="";listPages.delete("attendance")}
 selectedDay=day
 if(page==="schedule"||page==="trainerSchedule")scheduleDate=day
 renderPage()
 $(fromCalendar?($(".schedule-calendar")?".schedule-calendar summary":"#scheduleDay"):week?`.week-arrow[data-week="${week}"]`:'.week-day[aria-pressed="true"]')?.focus({preventScroll:true})
}

function schedule(){
 const staff=S.role==="staff",sessions=S.schedule.filter(c=>c.day===selectedDay)
 if(S.role==="client")sessions.sort((a,b)=>Number(future(b))-Number(future(a)))
 const next=S.schedule.filter(c=>future(c)&&c.day!==selectedDay).sort((a,b)=>a.day.localeCompare(b.day)||a.start.localeCompare(b.start))[0]
 const recovery=!sessions.length&&next?btn("К ближайшему занятию","selectDay",{day:next.day},"primary"):""
 const client=S.role==="client"
 const heading=client?(selectedDay===S.today?"Сегодня, ":"")+date(selectedDay,true):"Занятия на "+date(selectedDay,true)
 const body=head("Расписание",client?"":"Занятия клуба по согласованному плану залов.",staff?btn("Виды занятий","kinds")+btn("Добавить занятие","class",{},"primary"):"")+
  weekPicker()+panel(heading,(client?clientAgenda(sessions):sessionTable(sessions,S.role!=="manager"))+recovery)
 return client?`<div class="client-schedule">${body}</div>`:body
}
function sales(){return head("Договоры и абонементы","Абонемент оформляется по действующему договору.",btn("Оформить договор","contract")+btn("Продать абонемент","sale",{},"primary")+searchBox("Клиент, номер договора или тариф"))+filteredSales()+panel("Договоры",pagedList("contracts",S.contracts.filter(c=>includesSearch(c.name,c.number)),contractTable))}
function saleTable(items){
 return table(["Продажа","Клиент","Вид абонемента","Стоимость","Срок","Состояние",...(S.role==="staff"?["Действие"]:[])],items.map(s=>[date(s.sold),esc(s.name),esc(s.tariff),money(s.price),date(s.start,true)+" — "+date(s.end,true),badge(periodStatus(s)),...(S.role==="staff"?[!s.cancelled&&s.end>=S.today?btn("Отменить абонемент","cancelPass",{id:s.id},"tiny"):"—"]:[])]));
}
function contractTable(items){
 return table(["Номер","Клиент","Подписан","Действует с","Условия","Статус",...(S.role==="staff"?["Кабинет и SMS","Действие"]:[])],items.map(c=>{
  const account=db.users.find(u=>u.client===c.client);
  const retry=account?.sms==="Сбой передачи"&&!account.firstLogin?btn("Повторить отправку","reissue",{client:c.client},"tiny"):"";
  return [esc(c.number),esc(c.name),esc(c.signed),esc(c.validFrom),esc(c.terms),badge(c.terminated?"Расторгнут":contractActive(c)?"Действует":"Ожидает начала"),...(S.role==="staff"?[esc(account?account.sms||"Кабинет открыт":"—")+" "+retry,!c.terminated?btn("Расторгнуть","terminateContract",{id:c.id},"tiny"):"—"]:[])];
 }));
}
const searchBox=(label="Поиск по имени")=>`<input type="search" id="search" placeholder="${esc(label)}" aria-label="${esc(label)}" value="${esc(search)}">`
function includesSearch(...values){return values.some(v=>String(v??"").toLowerCase().includes(search.trim().toLowerCase()))}
function matches(item){return includesSearch(item.name)}
function clients(){
 return head("Клиенты","Карточки, абонементы и документы.",btn("Добавить клиента","client",{},"primary"))+
 panel("Клиентская база",pagedList("clients",S.clients.filter(matches),items=>table(["Клиент","Телефон","Тренер","Абонемент",""],items.map(c=>[esc(c.name),esc(c.phone),esc(c.trainer_name),badge(S.sales.some(s=>s.client===c.id&&periodStatus(s)==="Действует")?"Действует":"Нет действующего"),btn("Карточка","profile",{client:c.id},"tiny")]))),searchBox())
}
function bookingStatus(booking){return booking.classCancelled&&!booking.cancelledAt?"Занятие отменено":statuses[booking.status]}
function bookActions(b){
 if(b.status!=="booked"||b.classCancelled)return "—";
 if(future(b))return S.role==="trainer"?"—":btn("Отменить запись","cancel",{id:b.id},"tiny");
 return S.role==="staff"||S.role==="trainer"?btn("Подтвердить визит","attendance",{id:b.id},"tiny"):"—";
}
function upcomingBookings(){
 return S.bookings.filter(b=>b.status==="booked"&&future(b)).sort((a,b)=>a.day.localeCompare(b.day)||a.start.localeCompare(b.start))
}
function bookingList(items){
 return items.length?`<ul class="booking-list">${items.map(b=>`<li><div class="session-info"><span class="session-time">${date(b.day,true)} · ${esc(b.start)}</span><strong>${esc(b.name)}</strong><small>${esc(b.room_name)} · ${esc(b.trainer_name)}</small></div><div class="actions">${badge(bookingStatus(b))}${bookActions(b)}</div></li>`).join("")}</ul>`:empty("Записей пока нет.")
}
let bookingFrom="",bookingTo="";
function bookings(){
 const staff=S.role==="staff"
 if(!staff){
  const filtered=S.bookings.filter(b=>(!bookingFrom||b.day>=bookingFrom)&&(!bookingTo||b.day<=bookingTo));
  const futureItems=filtered.filter(b=>b.status==="booked"&&future(b)).sort((a,b)=>a.day.localeCompare(b.day)||a.start.localeCompare(b.start)),ids=new Set(futureItems.map(b=>b.id));
  const period=`<div class="actions list-filters"><label class="field">С даты<input type="date" id="bookingFrom" value="${esc(bookingFrom)}"></label><label class="field">По дату<input type="date" id="bookingTo" value="${esc(bookingTo)}"></label></div>`;
  return head("Мои записи","Предстоящие занятия и история визитов.",btn("Оставить отзыв","review",{},"primary"))+
   panel("Предстоящие занятия",bookingList(futureItems),period)+`<details class="panel history" ${bookingFrom||bookingTo?"open":""}><summary>История занятий</summary>${bookingList(filtered.filter(b=>!ids.has(b.id)))}</details>`;

 }
 const daily=S.bookings.filter(b=>b.day===selectedDay)
 const sessions=new Map(daily.map(b=>[b.class_id,b]))
 const classOptions=[["","Все занятия"],...Array.from(sessions.values()).reverse().map(b=>[b.class_id,b.start+" · "+b.name+" · "+b.room_name])]
 const items=daily.filter(b=>(!attendanceClass||String(b.class_id)===attendanceClass)&&includesSearch(b.client_name))
 const tools=`<div class="actions list-filters">${searchBox("Имя клиента")}<select id="attendanceClass" aria-label="Занятие">${selectOpts(classOptions,attendanceClass)}</select></div>`
 const rows=pagedList("attendance",items,visible=>table(["Время","Занятие","Клиент","Канал","Статус","Действие"],visible.map(b=>[esc(b.start),esc(b.name),esc(b.client_name),b.channel==="staff"?"Ресепшен":"Кабинет",badge(bookingStatus(b),b.status==="absent"?"warn":b.status==="cancelled"?"neutral":""),bookActions(b)]),"Записей по выбранным условиям нет."))
 return head("Журнал посещений","Записи из кабинета и с ресепшена.")+weekPicker()+panel("Записи на "+date(selectedDay,true),rows,tools)
}
const personSelect=()=>'<select aria-label="Выбор клиента" id="person">'+selectOpts(opts(S.clients),person)+'</select>'
function chosen(){if(!S.clients.some(c=>c.id===person))person=(S.clients.find(c=>c.id===1)||S.clients[0])?.id;return S.clients.find(c=>c.id===person)}
function measurementTable(client){
 const trainer=S.role==="trainer"
 return table(["Дата","Вес, кг","Рост, см","Тренер",...(trainer?["Действие"]:[])],S.measurements.filter(m=>m.client===client).map(m=>[esc(m.day),num(m.weight),num(m.height),esc(m.author),...(trainer?[btn("Создать программу","program",{client,measurement:m.id},"tiny")]:[])]),"Замеры пока отсутствуют.")
}
function coaching(){const c=chosen();return head("Мои клиенты","Замеры закреплённых клиентов и история наблюдений.",personSelect())+(c?panel(c.name,`<p class="detail">Согласие · ${c.consent?"зарегистрировано":"отсутствует"} &nbsp; | &nbsp; Справка до ${esc(c.cert_end||"—")}</p>`)+panel("История замеров",measurementTable(c.id),validConsent(c.id,"program")?btn("Добавить замер","measure",{client:c.id},"primary"):"")+panel("Основания для программ",documentsFor(c)):empty("Пока нет закреплённых клиентов."))}
function programs(){const c=chosen(),trainer=S.role==="trainer";if(!c)return head("Программы","Пока нет клиентов.")
 const ps=S.programs.filter(p=>p.client===c.id)
 return head(trainer?"Программы клиентов":"Мои программы",trainer?"Подготовка черновиков и публикация версий.":"Ваши программы тренировок и питания.",trainer?personSelect()+btn("Создать программу","program",{client:c.id},"primary"):"")+`<div class="cards">${ps.length?ps.map(p=>panel(p.kind,`<p class="sub">${esc(p.name)} · ${esc(p.author)} · Версия ${p.version}</p><p class="program">${esc(p.content)}</p>${p.published?badge(p.archived?"Архивная":"Опубликовано "+date(p.published),p.archived?"neutral":""):badge("Черновик","neutral")} ${!p.published&&trainer&&p.trainer===actor().trainer?btn("Опубликовать","publish",{id:p.id,client:p.client},"tiny"):""}`)).join(""):panel("Программы",empty("Доступных программ пока нет."))}</div>`
}
function cabinet(){
 const c=S.clients[0],active=S.sales.filter(s=>periodStatus(s)==="Действует"),next=upcomingBookings()[0]
 const passes=active.length?`<ul class="pass-list">${active.map(s=>`<li><strong>${esc(s.tariff)}</strong><small>С ${date(s.start,true)} по ${date(s.end,true)}</small></li>`).join("")}</ul>`:empty("Действующих абонементов нет.")
 const nextTitle=next?esc(next.name):"Предстоящих записей нет"
 const nextMeta=next?`${date(next.day,true)} · ${esc(next.start)} · ${esc(next.room_name)}`:""
 const nextAction=next?bookActions(next):btn("Выбрать занятие","page",{page:"schedule"},"primary")
 return head("Личный кабинет",c.name+" · Тренер — "+(c.trainer_name||"не назначен"),btn("Оставить отзыв","review"))+
 `<div class="cabinet-summary"><section class="next-session"><h2>Ближайшая запись</h2><strong>${nextTitle}</strong>${nextMeta?`<p>${nextMeta}</p>`:""}<div class="actions">${nextAction}</div></section>${panel("Действующие абонементы",passes)}</div>`+
 `<details class="cabinet-records"><summary>Абонементы и договоры</summary>${panel("Все абонементы",saleTable(S.sales))+panel("Договоры",contractTable(S.contracts))}</details>`+
 `<details class="cabinet-records"><summary>Документы и замеры</summary>${panel("История замеров",measurementTable(c.id))+panel("Документы",documentsFor(c))}</details>`

}
function field(label,name,type="text",value="",extra=""){return `<label class="field">${esc(label)}<input name="${name}" type="${type}" required value="${esc(value)}" ${extra}></label>`}
function choice(label,name,items,value){return `<label class="field">${esc(label)}<select name="${name}" required>${selectOpts(items,value)}</select></label>`}
function area(label,name,value=""){return `<label class="field wide">${esc(label)}<textarea name="${name}" required maxlength="4000">${esc(value)}</textarea></label>`}
function modal(title,body,back=false){
 dialog.classList.remove("large")
 dialog.innerHTML=`<div class="panelhead"><h2 id="dialogTitle">${esc(title)}</h2><button type="button" aria-label="${esc(back?"Вернуться":"Закрыть")}" class="close" data-action="close">×</button></div>${body}`
 dialog.setAttribute("aria-labelledby","dialogTitle")
 if(!dialog.open){modalOpener=clickedControl||document.activeElement;dialog.showModal()}
 else {$("#dialogTitle").tabIndex=-1;$("#dialogTitle").focus()}
}
function form(title,action,fields,hidden={},submit="Сохранить",hint=""){
 modal(title,`<form id="entry" data-kind="${action}">${hint?`<p class="detail" style="margin-bottom:16px">${esc(hint)}</p>`:""}<div class="formgrid">${fields}</div>${Object.entries(hidden).map(([k,v])=>`<input type="hidden" name="${k}" value="${esc(v)}">`).join("")}<p class="form-feedback" role="status"></p><div class="error" role="alert"></div><div class="dialog-actions">${btn(parentDialog?"Назад":"Закрыть","close")}<button class="btn primary" type="submit">${esc(submit)}</button></div></form>`,Boolean(parentDialog))
 queueMicrotask(()=>updateFormFeedback($("#entry")))
}
function updateSaleSummary(form){
 const summary=form.querySelector("#saleSummary"),{contract,tariff,start,price}=form.elements
 const record=S.contracts.find(c=>c.id===Number(contract.value)),kind=db.tariffs.find(t=>t.name===tariff.value);
 if(!record||!start.validity.valid||!kind){summary.textContent="Выберите договор, вид и дату начала.";return}
 summary.textContent=`${record.name} · ${money(Number(price.value)||kind.price)} · с ${date(start.value,true)} по ${date(shift(start.value,kind.duration-1),true)}`;
}
function updateFormFeedback(form){
 if(!form||!form.isConnected||form.getAttribute("aria-busy")==="true")return
 const feedback=form.querySelector(".form-feedback"),submit=form.querySelector('button[type="submit"]')
 const data={...Object.fromEntries(new FormData(form)),action:form.dataset.kind}
 if(data.action==="sale")updateSaleSummary(form)
 let message=""
 const ready=Array.from(form.elements).every(field=>field.validity?.valid!==false)
 if(ready){
  if(data.action==="filters"){
   try{reportPeriods(data)}catch(error){message=error.message}
  }else if(data.action!=="password"){
   message=previewAction(data);
  }
 }
 feedback.textContent=message
 submit.disabled=data.action!=="filters"&&Boolean(message)
}
function actionReceipt(k,data,session,booking){
 if(session)return (S.role==="client"?"Вы записаны: ":"Запись оформлена: ")+session.name+", "+date(session.day,true)+" в "+session.start+"."
 switch(k){
 case "attendance":return "Визит подтверждён: "+booking.client_name+" · "+booking.name+" · "+booking.start+"."
 case "cancel":return "Запись отменена: "+booking.name+", "+date(booking.day,true)+" в "+booking.start+"."
 case "contract":return "Оформлен договор № "+data.number+"."
 case "sale":return "Продан абонемент «"+data.tariff+"» с "+date(data.start,true)+"."
 case "account":return data.enabled==="1"?"Доступ пользователя восстановлен.":"Доступ пользователя заблокирован."
 case "document":return {certificate:"Справка зарегистрирована.",consent:"Согласие зарегистрировано.",revoke:"Согласие отозвано."}[data.mode]
 case "client":case "editClient":case "user":case "catalogue":return operationNames[k]+": "+data.name+"."
 default:return operationNames[k]+"."
 }
}
function navigateTo(route,pointer=false){
 if(dialog.open)dialog.close()
 page=route
 selectedDay=page==="schedule"||page==="trainerSchedule"?scheduleDate:S.today
 search="";attendanceClass="";listPages.clear();draw();window.scrollTo(0,0);focusHeading(pointer)
}
window.addEventListener("popstate",e=>{
 if(!S||!identity||!$(".side")||e.state?.role!==S.role||!navs[S.role].some(([id])=>id===e.state.page))return
 navigateTo(e.state.page)
})
async function action(a,d,pointer=false){
 if(a==="page"){
  if(d.page==="report"&&S.role!=="manager"){requestReport({});return}
  requireThat(navs[S.role].some(([id])=>id===d.page),"Раздел недоступен для этой роли.");
  if(page!==d.page)history.pushState({role:S.role,page:d.page},"");navigateTo(d.page,pointer);return}
 if(a==="listPage"){
  listPages.set(d.key,Number(d.index));renderPage()
  const button=Array.from(document.querySelectorAll('[data-action="listPage"]')).find(el=>el.dataset.key===d.key&&Number(el.dataset.index)>Number(d.index))
  if(button)button.focus();else Array.from(document.querySelectorAll('[data-action="listPage"]')).find(el=>el.dataset.key===d.key)?.focus()
  return
 }
 if(a==="selectDay"){selectScheduleDay(d.day,false,d.week);return}
 if(a==="close"){if(!returnToParentDialog())dialog.close();return}
 if(a==="roles"){
  modal("Учётная запись",`<p class="detail">${esc(S.user)} · ${esc(roleNames[S.role])}</p><div class="actions">${S.role==="client"?btn("Сменить пароль","password"):""}${btn("Выйти","logout",{},"primary")}</div>`);
  return;
 }
 if(extendedAction(a,d))return
 if(a==="filters"){
  if(S.role!=="manager"){requestReport({});return}
  const draft=reportPeriods(filters),all=items=>[["","Все"],...items];
  const dates=field("Текущий период с","start","date",draft.start)+field("Текущий период по","end","date",draft.end)+field("Базовый период с","baseStart","date",draft.baseStart)+field("Базовый период по","base","date",draft.baseEnd);
  form("Параметры аналитического отчёта",a,dates+choice("Вид абонемента","tariff",all(Object.keys(S.tariffs).map(x=>[x,x])),filters.tariff)+choice("Зал","room",all(opts(S.rooms)),filters.room)+choice("Тренер","trainer",all(opts(S.trainers)),filters.trainer),{},"Сформировать отчёт");
  $("#entry").noValidate=true;
  dialog.querySelectorAll("select").forEach(field=>field.required=false);
  return;
 }
 const ids={client:d.client},trainers=opts(S.trainers||[]),clientsList=opts(S.clients||[]),client=S.clients?.find(c=>c.id===Number(d.client))
 switch(a){
 case "client":form("Новый клиент",a,field("Фамилия и имя","name")+field("Телефон","phone","tel")+field("Электронная почта","email","email")+choice("Ответственный тренер","trainer",[["","Назначить позже"],...trainers]));$("#entry").elements.email.required=false;$("#entry").elements.trainer.required=false;break
 case "assignment":form("Назначить тренера",a,choice("Ответственный тренер","trainer",trainers,S.clients.find(c=>c.id==d.client)?.trainer),ids);break
 case "contract":
  form("Зарегистрировать подписанный договор",a,(client?"":choice("Клиент","client",[["","Выберите клиента"],...clientsList]))+field("Номер договора","number")+field("Дата подписания","signed","date",S.today)+field("Действует с","validFrom","date",S.today)+field("Условия обслуживания","terms","text","Групповые занятия")+smsSimulation(),client?ids:{},"Сохранить договор",client?.name)
  break
 case "terminateContract":form("Расторгнуть договор?",a,"",{id:d.id},"Расторгнуть");break
 case "cancelPass":form("Отменить абонемент?",a,"",{id:d.id},"Отменить абонемент");break
 case "reissue":form("Повторить выдачу данных кабинета",a,smsSimulation(),ids,"Отправить учебное SMS");break
 case "admission":{
  const cert=allowHealth(client.id,S.today);
  form("Подтвердить допуск к виду занятий",a,choice("Вид занятия","kind",opts(db.kinds))+'<p class="wide detail" id="admissionInfo"></p>',ids,"Подтвердить", "Справка "+cert.number+" · "+cert.limits);
  const f=$("#entry"),update=()=>{const itemKind=item("kinds",f.elements.kind.value);$("#admissionInfo").textContent=itemKind.load+" · Версия нагрузки "+itemKind.revision+" · При изменении справки или нагрузки требуется новое подтверждение."};
  f.elements.kind.addEventListener("change",update);update();break
 }
 case "password":
  form("Сменить пароль",a,field("Текущий пароль","current","password")+field("Новый пароль","password","password")+field("Повторите пароль","repeat","password"),{},"Сохранить пароль");
  break
 case "sale":{
  const contracts=S.contracts.filter(c=>contractActive(c)&&(!client||c.client===client.id))
  if(!contracts.length){notice("Для продажи сначала оформите действующий договор.");return}
  form("Продать абонемент",a,(contracts.length>1?'<label class="field wide">Найти договор<input type="search" id="saleContractSearch" placeholder="Имя клиента или номер договора"></label>':"")+choice("Договор и клиент","contract",contracts.length===1?contracts.map(c=>[c.id,c.number+" · "+c.name]):[["","Выберите договор"],...contracts.map(c=>[c.id,c.number+" · "+c.name])])+choice("Вид абонемента","tariff",db.tariffs.map(t=>[t.name,t.name+" · "+t.duration+" дн."]))+field("Начало действия","start","date",S.today)+field("Сумма продажи, ₽","price","number",db.tariffs[0].price,'min="0.01" step="0.01"')+'<p class="wide detail" id="saleSummary" role="status"></p>',{},"Зарегистрировать продажу",client?.name)
  const saleForm=$("#entry"),contractSearch=$("#saleContractSearch")
  contractSearch?.addEventListener("input",()=>{
   const select=saleForm.elements.contract,query=contractSearch.value.trim().toLowerCase()
   const matching=contracts.filter(c=>(c.number+" "+c.name).toLowerCase().includes(query))
   const selected=select.value
   select.innerHTML=selectOpts([["",matching.length?"Выберите договор":"Договоры не найдены"],...matching.map(c=>[c.id,c.number+" · "+c.name])],selected)
   updateFormFeedback(saleForm)
  })
  saleForm.elements.tariff.addEventListener("change",()=>{saleForm.elements.price.value=S.tariffs[saleForm.elements.tariff.value];updateFormFeedback(saleForm)});
  updateSaleSummary(saleForm)
  break
 }
 case "document":form("Документы клиента",a,choice("Действие","mode",[["","Выберите действие"],["certificate","Зарегистрировать справку"],["consent","Зарегистрировать согласие"],["revoke","Отозвать согласие"]])+`<div id="docfields" class="formgrid wide"></div>`,ids);documentFields();break
 case "book":{
  const c=S.schedule.find(c=>c.id==d.id)
  form("Запись на занятие",a,S.role==="staff"?choice("Клиент","client",[["","Выберите клиента"],...clientsList])+'<p class="wide detail" id="bookingLimits"></p>':`<p class="wide detail">${esc(admissionDescription(actor().client,c))}</p>`,{class_id:d.id},"Подтвердить запись",c.name+" · "+date(c.day)+" · "+c.start+" · "+c.room_name+" · Свободно мест: "+(c.capacity-c.occupied));bookingLimits();break
 }
 case "cancel":{
  const booking=S.bookings.find(b=>b.id===Number(d.id))
  form("Отменить запись?",a,"",{booking:d.id},"Отменить запись",`${booking.name} · ${date(booking.day,true)} в ${booking.start} · ${booking.room_name}${S.role==="staff"?" · "+booking.client_name:""}`);break
 }
 case "attendance":{
  const booking=S.bookings.find(b=>b.id==d.id)
  form("Подтвердить фактическое присутствие",a,`<p class="detail wide">${esc(admissionDescription(booking.client,booking))}</p>`,{booking:d.id},"Сохранить визит",booking.client_name+" · "+booking.name+" · Начало "+booking.start+" · Отметка "+demoMoment());
  break
 }
 case "review":{
  const sessions=S.schedule;
  const booking=S.bookings.find(b=>b.id===Number(d.id));
  form("Оставить отзыв",a,(S.role==="staff"?choice("Клиент","client",opts(S.clients),booking?.client):"")+choice("Занятие","session",[["","Без привязки"],...sessions.map(b=>[b.id,date(b.day)+" · "+b.start+" · "+b.name])],booking?.class_id)+choice("Тренер, если выбрано без занятия","trainer",[["","Без привязки"],...trainers])+choice("Оценка","stars",[["","Без оценки"],...[5,4,3,2,1].map(n=>[n,n])])+area("Текст отзыва","comment"),{},"Сохранить отзыв");
  const f=$("#entry");
  for(const name of ["session","trainer","stars"])f.elements[name].required=false;
  const refresh=()=>{f.elements.trainer.disabled=Boolean(f.elements.session.value);};
  f.elements.session.addEventListener("change",refresh);refresh();
  break
 }
 case "measure":form("Новый замер",a,field("Дата замера","day","date",S.today,'max="'+S.today+'"')+field("Вес, кг","weight","number","","min='0.1' step='0.1'")+field("Рост, см","height","number","","min='0.1' step='0.1'"),ids,"Сохранить замер");break
 case "program":{
  const cert=allowHealth(client.id,S.today,"program");
  const ms=S.measurements.filter(m=>m.client==d.client)
  if(!ms.length){notice("Сначала сохраните замер этого клиента.");return}
  form("Новая версия программы",a,choice("Вид программы","kind",[["Тренировки","Тренировки"],["Питание","Питание"]])+choice("Замер клиента","measurement",ms.map(m=>[m.id,date(m.day,true)+" · "+num(m.weight)+" кг · "+num(m.height)+" см"]),d.measurement)+area("Содержание программы","content")+(cert.limits?'<label class="toggle wide"><input type="checkbox" name="checked" value="yes"> Программа учитывает ограничения справки</label>':""),ids,"Сохранить черновик","Учтите справку "+cert.number+(cert.limits?" · "+cert.limits:""));break
 }
 case "publish":form("Опубликовать программу?",a,"",{client:d.client,id:d.id},"Опубликовать","Эта версия появится в личном кабинете клиента.");break
 }
}
function documentFields(){
 const target=$("#docfields");if(!target)return;
 const mode=dialog.querySelector("[name=mode]").value;
 const number=field("Реквизиты или ссылка на документ","number");
 const certificate=number+choice("Медицинское учреждение","institution",opts(db.institutions))+field("Дата выдачи","start","date",S.today)+field("Действует до","end","date",shift(S.today,180))+choice("Решение","admitted",[[1,"Допущен"],[0,"Без допуска"]])+'<label class="field wide">Ограничения для занятий<textarea name="limits"></textarea></label>';
 const consent=number+field("Дата подписания","signed","date",S.today)+`<label class="field">Действует до (если указано)<input name="until" type="date"></label>`+choice("Цель согласия","purpose",[["health","Занятия и персональное сопровождение"],["attendance","Допуск, запись и посещение"],["program","Замеры и программы"]])+area("Цели, состав данных и порядок отзыва","text");
 const client=Number($("#entry").elements.client.value);
 const existing=db.consents.filter(c=>c.client===client&&!c.revoked);
 target.innerHTML=mode==="certificate"?certificate:mode==="consent"?consent:mode==="revoke"?choice("Согласие","consent",[["","Выберите документ"],...opts(existing,"id","document")])+field("Дата и время отзыва","withdrawn","datetime-local",S.today+"T"+demoClock):"";

}
document.addEventListener("keydown",e=>{
 if(e.key!=="Escape")return
 const disclosure=e.target.closest(".nav-more[open], .schedule-calendar[open]")
 if(disclosure){disclosure.open=false;disclosure.querySelector("summary").focus()}
})
document.addEventListener("click",async e=>{
 for(const disclosure of document.querySelectorAll(".nav-more[open], .schedule-calendar[open]")){
  if(!disclosure.contains(e.target))disclosure.open=false
 }
 const b=e.target.closest("[data-action]");if(!b)return;clickedControl=b;try{await action(b.dataset.action,b.dataset,e.detail>0)}catch(err){notice(err.message)}finally{clickedControl=null}})
document.addEventListener("change",e=>{if(e.target.id==="scheduleDay"){if(e.target.value)selectScheduleDay(e.target.value,true);else e.target.value=selectedDay}if(e.target.id==="person"){person=Number(e.target.value);renderPage();$("#person").focus()}if(e.target.name==="mode")documentFields();if(e.target.name==="client"&&$("#bookingLimits"))bookingLimits();if(e.target.id==="bookingFrom"||e.target.id==="bookingTo"){if(e.target.id==="bookingFrom")bookingFrom=e.target.value;else bookingTo=e.target.value;renderPage();document.getElementById(e.target.id).focus()}})
document.addEventListener("input",e=>{
 if(e.target.id==="chartDay"){
  const point=$(`[data-chart-point="${e.target.value}"]`),marker=$("#selectedChartPoint")
  marker.style.display=point?"":"none";
  if(point)for(const axis of ["cx","cy"])marker.setAttribute(axis,point.getAttribute(axis))
  const value=chartValues(Number(e.target.value))
  $("#chartValues").textContent=value
  e.target.setAttribute("aria-valuetext",value)
 }
 if(e.target.id==="search"){search=e.target.value;listPages.clear();const pos=e.target.selectionStart;renderPage();const input=$("#search");input.focus();input.setSelectionRange(pos,pos)}})
let formFeedbackTimer
dialog.addEventListener("input",e=>{
 const form=e.target.form
 if(form?.getAttribute("id")!=="entry")return
 clearTimeout(formFeedbackTimer)
 formFeedbackTimer=setTimeout(()=>updateFormFeedback(form),120)
})
dialog.addEventListener("change",e=>{
 const form=e.target.form
 if(form?.getAttribute("id")!=="entry")return
 clearTimeout(formFeedbackTimer)
 queueMicrotask(()=>updateFormFeedback(form))
})
dialog.addEventListener("invalid",e=>{
 const options=e.target.closest(".report-options")
 if(options)options.open=true
},true)
dialog.addEventListener("cancel",e=>{if(returnToParentDialog())e.preventDefault()})
dialog.addEventListener("close",()=>{if(!dialog.open)parentDialog=null})
dialog.addEventListener("submit",async e=>{
 if(e.target.getAttribute("id")!=="entry")return
 e.preventDefault()
 const f=e.target,k=f.dataset.kind,p=Object.fromEntries(new FormData(f)),submit=f.querySelector("button[type=submit]")
 const originalLabel=submit.textContent
 submit.disabled=true;submit.textContent=k==="filters"?"Подготовка отчёта…":"Сохранение…"
 f.setAttribute("aria-busy","true")
 const opener=modalOpener,parent=parentDialog
 try{
  if(k==="filters"){const next=requestReport(p);filters=p;R=next;dialog.close();draw();focusAction(opener);notice("Отчёт сформирован по выбранным параметрам.")}
  else{
   const session=k==="book"?S.schedule.find(c=>c.id===Number(p.class_id)):null
   const booking=S.bookings.find(b=>b.id===Number(p.booking))
   const result={};
   const persisted=await saveAction({...p,action:k,result})
   if(!parent)dialog.close()
   await load()
   if(parent){returnToParentDialog();dialog.querySelector('button[data-action="attendance"]')?.focus()}
   else if(k==="program"&&opener?.dataset.measurement)await action("page",{page:"programs"})
   else focusAction(opener)
   if(result.login){parentDialog=null;showAccessResult(result)}
   const message=actionReceipt(k,p,session,booking)
   notice(persisted?message:message+" Хранилище браузера недоступно. Изменения действуют до перезагрузки страницы.")
  }
 }catch(err){
  const error=f.querySelector(".error");error.textContent=err.message;error.tabIndex=-1;error.focus()
 }finally{
  f.removeAttribute("aria-busy");submit.textContent=originalLabel;submit.disabled=false
  if(f.isConnected)updateFormFeedback(f)
 }
})


