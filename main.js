import {buildFamilyIndex,getRelationship,searchPeople,normalizeText} from './kinship.js'
import {mountTree} from './tree.js'

const $=id=>document.getElementById(id)
const root=$('content'), dlg=$('dialog'), page=document.body.dataset.page
const html=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const shapes={
 search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6',
 person:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-1a8 6 0 0 1 16 0v1',
 tree:'M9 2h6v5H9z M2 16h6v5H2z M16 16h6v5h-6z M12 7v5M5 16v-4h14v4',
 down:'m6 9 6 6 6-6',right:'m9 6 6 6-6 6',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.5 2.6C12 12.5 12 13 12 14M12 17v.4',
 minus:'M5 12h14',plus:'M5 12h14M12 5v14',fit:'M9 4H4v5M15 4h5v5M4 15v5h5m6 0h5v-5',close:'M5 5l14 14M5 19 19 5',
 target:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v5M12 18v5M1 12h5m12 0h5M12 12h.2',
 line:'M6 17a2.5 2.5 0 1 1 0 5 2.5 2.5 0 1 1 0-5M6 2v15M18 3a2.5 2.5 0 1 1 0 5 2.5 2.5 0 1 1 0-5M18 8q0 6-6 6t-6 3',
 copy:'M9 9h12v12H9z M5 15H3V3h12v2',book:'M12 6Q6 2 2 4v15q4-2 10 2 6-4 10-2V4q-4-2-10 2v15',
 arrow:'M3 12h17M14 5l7 7-7 7',back:'M21 12H4M10 5l-7 7 7 7'
}
const icon=key=>`<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${shapes[key]}"/></svg>`
document.querySelectorAll('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon))
document.querySelector('nav [data-page="'+page+'"]').setAttribute('aria-current','page')
let toastTime
function say(s){$('toast').hidden=false;$('toast').textContent=s;clearTimeout(toastTime);toastTime=setTimeout(()=>$('toast').hidden=true,3500)}
function modal(title,body,kind=''){
  dlg.className=kind
  $('inside').innerHTML=`<header class="dialogHead"><h2 id="modalHeading">${html(title)}</h2><button class="dismiss" aria-label="Закрыть" data-close>${icon('close')}</button></header><div class="dialogBody">${body}</div>`
  if(!dlg.open)dlg.showModal()
  dlg.scrollTop=0
  dlg.querySelector('input, [data-close]')?.focus({preventScroll:true})
}
dlg.addEventListener('click',e=>{if(e.target===dlg||e.target.closest('[data-close]'))dlg.close()})
function help(){
  modal('Как смотреть древо',`<div class="prose">
  <h3>Начните с имени</h3><p>Нажмите на карточку, чтобы прочесть историю и увидеть родителей, братьев, сестёр и детей. Стрелка под карточкой открывает следующее поколение.</p>
  <h3>Перейдите к своей семье</h3><p>Нажмите «Ветви семьи» и выберите фамилию. Для поиска подойдёт часть имени или год. Нажмите «Найти себя», и в карточках появится степень родства с вами.</p>
  <h3>Как отправить древо родным</h3><p>Нажмите «Скопировать ссылку» внизу схемы и вставьте её в личное сообщение. По ней видны все поколения, включая детей. Передавайте ссылку только родным.</p>
  <h3>Если имена мелкие</h3><p>Вернитесь к выбранному человеку кнопкой с прицелом. Масштаб меняют кнопки плюс и минус. Схему можно передвинуть пальцем или мышью. С клавиатуры используйте стрелки.</p>
  <h3>Линии на схеме</h3><p>Горизонтальная черта соединяет супругов. Линии вниз ведут к детям. Пунктир отмечает особые или ещё не подтверждённые связи. Родство смотрите в карточке.</p>
  <h3>Вспомнили подробность?</h3><p>На странице «Вопросы» выберите семью и скопируйте вопрос. Отправьте ответ составителю древа в личном сообщении. Сайт не записывает ваши ответы.</p></div>`)
}

// Ключ передаётся только во фрагменте семейной ссылки. В запросах к серверу его нет.
const sessionKey='book-key:'+location.pathname.replace(/[^/]*$/,'')
const session=(k,value)=>{try{
  if(value===undefined)return sessionStorage.getItem(k)
  if(value===null)sessionStorage.removeItem(k);else sessionStorage.setItem(k,value)
}catch{}}
let privateKey='',data,index,me='',destroy=()=>{}
function localLink(url){
  if(!privateKey)return url
  const [base,hash]=url.split('#')
  return base+'#'+(hash?hash+'&':'')+'k='+privateKey
}
function syncLinks(){
  document.querySelectorAll('.brand,nav a').forEach(a=>{
    const url=a.getAttribute('href').split('#')[0]
    a.setAttribute('href',a.dataset.page==='index'&&me?myTreeLink():localLink(url))
  })
}
function myTreeLink(){
  return localLink('./#person='+me+'&mode=near&branch='+person(me).branch)
}
async function openFamily(key){
  if(!/^[A-Za-z0-9_-]{43}$/.test(key))throw Error()
  const raw=Uint8Array.from(atob(key.replaceAll('-','+').replaceAll('_','/')+'='),c=>c.charCodeAt(0))
  const unlock=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt'])
  const response=await fetch('./book.bin',{cache:'no-store'})
  if(!response.ok)throw Error()
  const bytes=new Uint8Array(await response.arrayBuffer())
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},unlock,bytes.slice(12))
  return JSON.parse(new TextDecoder().decode(plain))
}
function showCover(failed){
  root.innerHTML=`<article class="cover"><img src="oak.svg" width="70" height="70" alt="">
    <h1>Семейное древо</h1>
    <p role="status">${failed?'Не удалось открыть древо. Проверьте подключение и откройте ссылку из сообщения целиком.':'Откройте ссылку, которую вам прислали родные. Если она обрезалась, попросите переслать её целиком.'}</p>
    ${failed?'<button class="primary" id="retry">Повторить</button>':''}</article>`
  if(failed)$('retry').onclick=()=>location.reload()
}
async function copyTree(){
  // Ссылка всегда ведёт ко всему древу без личного выбора или фильтров.
  const url=new URL(localLink('./'),location.href).href
  try{
    await navigator.clipboard.writeText(url)
    say('Ссылка скопирована. Передавайте её только родным.')
  }catch{
    modal('Ссылка на древо','<p>Скопируйте адрес целиком и отправьте его родным.</p><textarea aria-label="Ссылка на древо" readonly rows="4" spellcheck="false"></textarea>')
    const field=dlg.querySelector('textarea')
    field.value=url;field.select()
    field.onclick=()=>field.select()
    dlg.addEventListener('close',()=>{field.value=''},{once:true})
  }
}

const person=id=>index.people.get(id)
const relatives=(key,id)=>index[key].get(id)||[]
const parents=id=>[...relatives('parents',id),...relatives('adoptiveParents',id)]
const children=id=>[...relatives('children',id),...relatives('adoptiveChildren',id)]
const siblings=id=>[...new Set([...relatives('siblings',id),...parents(id).flatMap(children)])].filter(k=>k!==id)
const kin=id=>getRelationship(index,me,id)
const label=p=>{
  const [family,...parts]=p.name.split(' ')
  if(p.isPlaceholder||p.name.includes(' — '))return {given:p.name.split(' — ')[0],family:'Имя неизвестно'}
  if(!parts.length)return {given:family,family:''}
  return {given:parts[0],family}
}
const initials=p=>p.isPlaceholder?'?':(label(p).given[0]||'')+(label(p).family[0]||'')
const years=p=>{
  const yr=x=>String(x||'').match(/(?:18|19|20)\d{2}/)?.[0]
  const a=yr(p.birthDate),b=yr(p.deathDate)
  return [a,b].filter(Boolean).join(' — ')+(a&&!b?' г. р.':!a&&b?' г. †':'')
}
function fullDates(p){
 const date=x=>String(x||'').replace(/^(\d{4})-(\d\d)-(\d\d)$/,'$3.$2.$1').replace(/^(\d{4})-(\d\d)$/,(_,y,m)=>new Intl.DateTimeFormat('ru',{month:'long',year:'numeric'}).format(new Date(+y,+m-1,1)))
 return [p.birthDate&&date(p.birthDate),p.deathDate&&date(p.deathDate)].filter(Boolean).join(' — ')+(p.birthDate&&!p.deathDate?' г. р.':!p.birthDate&&p.deathDate?' г. †':'')
}
const link=(id,text='Показать в древе',mode='near')=>`<a class="primary" data-jump href="${localLink('./#person='+id+'&mode='+mode+'&branch='+(person(id)?.branch||'root'))}">${icon('tree')}${text}</a>`
const branchTitles={root:'Гонины',anna:'Раинцевы',marina:'Шахтовы',anastasia:'Владимировы',maria:'Афанасьевы',paternal:'Ахунзяновы'}
function row(a,action='card',detail=''){
  const branches=[...new Set([a.branch,...a.branchIds])].map(id=>branchTitles[id]).join(' и ')
  return `<button class="row ${a.gender==='f'?'woman':''}" data-${action}="${a.id}">
  <span class="seal">${html(initials(a))}</span><span><b>${html(a.name)}</b><small>${html([fullDates(a),detail||branches].filter(Boolean).join(' · '))}</small></span>${icon('right')}</button>`
}
const sourceLinks=p=>(p.sources||[]).map(s=>s.url&&/^https?:\/\//.test(s.url)?`<a href="${html(s.url)}" target="_blank" rel="noopener noreferrer">${html(s.title)} ↗</a>`:`<span>${html(s.title)}</span>`).join('')
let trail=[]
function card(id,back=false){
 const a=person(id)
 if(!a)return
 if(!dlg.open || !dlg.classList.contains('detail'))trail=[]
 if(!back&&trail.at(-1)!==id)trail.push(id)
 const r=me?kin(id):null
 const groups=[['Родители',relatives('parents',id)],['Приёмные родители',relatives('adoptiveParents',id)],['Супруги',relatives('partners',id)],['Братья и сёстры',siblings(id)],['Дети',relatives('children',id)],['Приёмные дети',relatives('adoptiveChildren',id)],['Отчим или мачеха',relatives('stepParents',id)],['Пасынки и падчерицы',relatives('stepChildren',id)]]
 const sources=sourceLinks(a)
 modal('О человеке',`${trail.length>1?`<button class="plain" id="prev">${icon('back')}${html(person(trail.at(-2)).name)}</button>`:''}
 <div class="personTitle ${a.gender==='f'?'woman':''}"><span class="seal">${html(initials(a))}</span><div><h3>${html(a.name)}</h3><p>${html(fullDates(a))}</p></div></div>
 ${r?`<details class="relation"><summary>${html(r.label)}</summary><p>${html(r.explanation)} ${html(r.note)}</p><p>${r.path.map(s=>html(person(s.id)?.name)).join(' → ')}</p></details>`:''}
 <div class="actions">${link(id)}${!a.isPlaceholder&&id!==me?`<button class="quiet" data-me="${id}">Это я</button>`:''}</div>
 ${a.biography?`<p class="bio">${html(a.biography)}</p>`:''}
 ${sources?`<details class="sources"><summary>Источники</summary>${sources}</details>`:''}
 ${index.adjacency.get(id).some(e=>e.uncertain)?'<p>Некоторые связи ещё проверяются. В списке ниже приведены установленные родственники.</p>':''}
 ${groups.filter(([,arr])=>arr.length).map(([title,arr])=>`<section class="family"><h3>${title}</h3>${arr.map(i=>row(person(i))).join('')}</section>`).join('')}`,'detail')
 if($('prev'))$('prev').onclick=()=>{trail.pop();card(trail.at(-1),true)}
}
function searchBox(placeholder){
 return `<label class="search">${icon('search')}<input type="search" autocomplete="off" placeholder="${placeholder}" aria-label="${placeholder}"></label>`
}
function searchPeopleView(parent,pick=false,query=''){
 parent.innerHTML=`<div class="filters">${searchBox('Имя, фамилия или год')}<select aria-label="Ветви семьи"><option value="">Все ветви</option>${Object.entries(branchTitles).map(([k,l])=>`<option value="${k}">${l}</option>`).join('')}</select></div><p class="found" role="status"></p><div class="list"></div>`
 const input=parent.querySelector('input'),filter=parent.querySelector('select')
 input.value=query
 const found=parent.querySelector('.found')
 function draw(){
  const list=searchPeople(index,input.value).filter(p=>(!pick||!p.isPlaceholder)&&(!filter.value||p.branch===filter.value||p.branchIds?.includes(filter.value)))
  found.textContent=list.length?'Найдено записей — '+list.length:'Ничего не найдено. Попробуйте часть фамилии или другую ветвь.'
  const repeats=new Set(list.filter((a,i)=>a.name===list[i+1]?.name).map(a=>a.name))
  parent.querySelector('.list').innerHTML=list.map(a=>row(a,pick?'me':'card',pick||repeats.has(a.name)?parents(a.id).map(i=>person(i).name).join(', '):'')).join('')
 }
 input.oninput=filter.onchange=draw;draw()
 if(dlg.open)input.focus()
}
function picker(pick=false,query=''){
 modal(pick?'Найти себя':'Найти человека','<div id="picker"></div>'+(pick?'<p>Ваш выбор сохранится в этой вкладке.</p>':''))
 searchPeopleView($('picker'),pick,query)
}
function self(){
 if(!me)return picker(true)
 modal('Моя линия',`<div class="self">${row(person(me))}<div class="options">${Object.entries({direct:'Предки и потомки',up:'Мои предки',down:'Мои потомки',father:'По папе',mother:'По маме'}).map(([scope,title])=>`<a href="${localLink('./#person='+me+'&mode='+scope)}" data-jump>${title}${icon('right')}</a>`).join('')}</div>
 <div class="actions"><button class="quiet" id="swap">Выбрать другого</button><button class="plain" data-me="">Сбросить выбор</button></div></div>`)
 $('swap').onclick=()=>picker(true)
}
function head(title,subtitle=''){
  return `<header class="folio"><h1>${title}</h1>${subtitle?`<p>${subtitle}</p>`:''}</header>`
}
function questions(){
  const qs=data.questions
 root.innerHTML=`<article class="reader questions">${head('Вопросы для продолжения древа','Выберите знакомую семью. Если помните ответ, отправьте его составителю древа в личном сообщении вместе с номером вопроса.')}
    <div class="filters">${searchBox('Поиск по вопросам')}<select id="group" aria-label="Раздел вопросов"><option value="">Все семьи</option>${[...new Set(qs.map(q=>q.group))].map(g=>`<option>${html(g)}</option>`).join('')}</select></div>
    <p id="count" class="found" role="status"></p><div id="groups"></div></article>`
  const filter=$('group'),input=root.querySelector('input')
  function redraw(){
    const tokens=normalizeText(input.value).split(' ')
    const list=qs.filter(q=>(!filter.value||q.group===filter.value)&&tokens.every(t=>normalizeText(q.group+' '+q.text+' '+q.id+' '+(person(q.personId)?.name||'')).includes(t)))
    $('count').textContent=list.length?'Вопросов в списке — '+list.length:'Совпадений нет. Попробуйте другое имя или выберите все семьи.'
    $('groups').innerHTML=[...new Set(list.map(q=>q.group))].map(g=>`<section><h2>${html(g)}</h2><ol>${list.filter(q=>q.group===g).map(q=>
      `<li id="${q.id}"><span class="num">${parseInt(q.id.slice(1))}.</span><div><p>${html(q.text)}</p><div class="qtools"><button class="plain" data-copy="${q.id}">${icon('copy')}Копировать</button>${person(q.personId)?`<button class="plain" data-card="${q.personId}">${icon('person')}О человеке</button>`:''}</div></div></li>`).join('')}</ol></section>`).join('')
  }
  input.oninput=filter.onchange=redraw
  redraw()
  $('groups').onclick=async e=>{
    const button=e.target.closest('[data-copy]')
    if(!button)return
    const q=qs.find(q=>q.id===button.dataset.copy)
    const s=`Вопрос №${parseInt(q.id.slice(1))}. ${q.text}`
    try{await navigator.clipboard.writeText(s);say('Вопрос скопирован. Его можно вставить в сообщение.')}
    catch{modal('Скопируйте вопрос',`<textarea readonly rows="6">${html(s)}</textarea>`);dlg.querySelector('textarea').select()}
  }
}
function stories(){
 const list=data.persons.filter(a=>a.biography)
 root.innerHTML=`<article class="reader">${head('Истории семьи')}<div class="filters">${searchBox('Имя или слово из рассказа')}<select aria-label="Ветвь семьи"><option value="">Все ветви</option>${Object.entries(branchTitles).map(([v,n])=>`<option value="${v}">${n}</option>`).join('')}</select></div><div id="stories"></div></article>`
 const input=root.querySelector('input'),filter=root.querySelector('select')
 const priority=['paternal-great-grandfather','p0003','p0340','paternal-ginaya','p0394']
 const score=id=>priority.includes(id)?priority.indexOf(id):100
 list.sort((a,b)=>score(a.id)-score(b.id))
 function draw(){
  const tokens=normalizeText(input.value).split(' ')
  $('stories').innerHTML=list.filter(a=>(!filter.value||a.branch===filter.value||a.branchIds?.includes(filter.value))&&tokens.every(t=>normalizeText([a.name,a.biography,...(a.aliases||[])].join(' ')).includes(t))).map(a=>`<section class="story">
   <h2><button data-card="${a.id}">${html(a.name)}</button></h2>
   <p class="life">${html(fullDates(a))}</p>
   <p class="bio">${html(a.biography)}</p>
   <div class="sources">${sourceLinks(a)}</div>
   <button class="plain" data-card="${a.id}">Открыть карточку ${icon('arrow')}</button>
   </section>`).join('')||'<p class="found">По этому запросу нет историй.</p>'
 }
 input.oninput=filter.onchange=draw;draw()
}
const meKey=sessionKey+':who'
function setup(){
  destroy()
  syncLinks()
  $('edition').textContent='Карточек в древе · '+data.persons.length
  $('identify').querySelector('span').textContent=me?'Моя линия':'Найти себя'
  $('identify').onclick=self
  document.querySelectorAll('.tools button').forEach(b=>b.disabled=false)
  if(page==='index'){
    destroy=mountTree({root,data,index,person,relatives,parents,children,siblings,card,modal,me,icon,html,label,years,initials,help,self,say,kin,link,copyTree,share:privateKey})
  }else if(page==='people'){
    root.innerHTML=`<article class="reader">${head('Люди в древе')}<div id="directory"></div></article>`
    searchPeopleView($('directory'))
  }else if(page==='questions')questions()
  else stories()
}
async function start(){
  const params=new URLSearchParams(location.hash.slice(1))
  const key=params.has('k')?params.get('k'):session(sessionKey)
  window.addEventListener('hashchange',()=>{
    const k=new URLSearchParams(location.hash.slice(1)).get('k')
    if(!privateKey||(k!==null&&k!==privateKey)){location.reload();return}
    dlg.close()
    if(page==='index')setup()
  })
  if(!key)return showCover(params.has('k'))
  try{data=await openFamily(key)}catch{return showCover(true)}
  privateKey=key
  session(sessionKey,key)
  if(!params.has('k')){params.set('k',key);history.replaceState(null,'','#'+params)}
  index=buildFamilyIndex(data)
  me=person(session(meKey))?.id||''
  document.querySelector('.mast').hidden=false
  $('find').onclick=()=>picker()
  document.addEventListener('click',e=>{
    if(e.target.closest('.skip')){e.preventDefault();root.focus();return}
    const a=e.target.closest('[data-card]')
    if(a){card(a.dataset.card);return}
    const picked=e.target.closest('[data-me]')
    if(picked){
      me=picked.dataset.me;session(meKey,me||null);dlg.close()
      if(me){
        const dest=myTreeLink()
        if(new URL(dest,location.href).href!==location.href)location.href=dest
        else setup()
      }else setup()
      say(me?'Теперь в карточках видно ваше родство':'Выбор сброшен')
      return
    }
    const jump=e.target.closest('[data-jump]')
    if(jump&&page==='index'){dlg.close();if(new URL(jump.href).href===location.href)setup()}
  })
  setup()
}
start().catch(()=>showCover(true))
