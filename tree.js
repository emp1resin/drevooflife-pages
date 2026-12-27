// Семейная схема. Размер карточек не зависит от числа родственников.
export function mountTree(ctx) {
  const {root, data, index, person, relatives, parents, children, siblings, card, modal, me, icon, html, label, years, initials, help, self, say, kin, link} = ctx
  const p = new URLSearchParams(location.hash.slice(1))
  const branches = {root:'Гонины',paternal:'Ахунзяновы',anna:'Раинцевы',marina:'Шахтовы',anastasia:'Владимировы',maria:'Афанасьевы'}
  const focusIds={root:'p0003',paternal:'paternal-grandfather',anna:'p0008',marina:'p0109',anastasia:'p0301',maria:'p0394'}
  const home=!p.has('person')&&!p.has('branch')&&!p.has('mode')
  const anchor=home?person('p0340'):null
  let branch = anchor?anchor.branch:Object.hasOwn(branches,p.get('branch')) ? p.get('branch') : 'root'
  let active = anchor?.id || person(p.get('person'))?.id || person(focusIds[branch])?.id || data.persons[0].id
  let mode = home?'all':['near','branch','all','up','down','mother','father','direct'].includes(p.get('mode'))? p.get('mode'):'near'
  if (mode==='branch' && branch==='root') mode='near'
  if(!['near','branch','all'].includes(mode)&&!me) mode='near'
  let scale=1, tx=0, ty=0, width, height, layout, vw, vh
  const $ = id=> document.getElementById(id)
  const ranks=new Map()
  for (const {id:first} of data.persons) {
    if(ranks.has(first))continue
    ranks.set(first,0)
    const queue=[first]
    for(const id of queue)for(const edge of index.adjacency.get(id)){
      if(edge.uncertain || ranks.has(edge.id))continue
      const step=['partner','sibling'].includes(edge.via)?0:edge.via.endsWith('parent')?-1:1
      ranks.set(edge.id,ranks.get(id)+step)
      queue.push(edge.id)
    }
  }
  const inFamily=(a,b)=>a.branch===b || a.branchIds?.includes(b)
  const other=id=>relatives('partners',id)
  function visible(){
    if(mode==='all')return data.persons.map(a=>a.id)
    if(mode==='branch') return data.persons.filter(a=>inFamily(a,branch)||branch!=='paternal'&&a.branch==='root').map(a=>a.id)
    if(mode==='near')return [...new Set([active,...parents(active),...siblings(active),...other(active),...children(active),...relatives('stepParents',active),...relatives('stepChildren',active)])]
    const ids=new Set([me])
    const walk=(start,f)=>{const todo=new Set(start);for(const id of todo){ids.add(id);for(const k of f(id))todo.add(k)}}
    if(mode==='father'||mode==='mother'){
      const side=parents(me).find(id=>person(id).gender===(mode==='father'?'m':'f'))
      if(side){
        walk([side],parents);walk([side,...siblings(side)],children)
        for(const id of [...ids]) other(id).forEach(i=>ids.add(i))
      }
    } else {
      if(mode!=='down')walk([me],parents)
      if(mode!=='up')walk([me],children)
    }
    return [...ids]
  }
  root.innerHTML=`<section class="atlas" aria-label="Семейное древо">
    <div class="topbar">
      <button id="branch" class="paper" aria-haspopup="dialog">${icon('tree')}<span>Ветви семьи</span>${icon('down')}</button>
      <div id="view" aria-label="Показать на схеме"><button data-mode="near">Близкие</button><button data-mode="branch">Ветвь</button><button data-mode="all">Всё древо</button></div>
      <button class="paper" id="how" aria-label="Как смотреть">${icon('help')}<span>Как смотреть</span></button>
    </div>
    <div class="frame"><div id="camera" tabindex="0" aria-label="Нажмите на имя. Для перемещения используйте стрелки, для масштаба плюс и минус.">
      <div id="world"></div></div></div>
    <div class="bottom">
      <div class="paper zoom"><button id="minus" aria-label="Уменьшить">${icon('minus')}</button><button id="size" title="Обычный размер" aria-label="Вернуть масштаб 100 процентов">100%</button><button id="plus" aria-label="Увеличить">${icon('plus')}</button><button id="fit" title="Показать целиком" aria-label="Показать целиком">${icon('fit')}</button></div>
      <button class="paper" id="center" aria-label="К выбранному">${icon('target')}<span>К выбранному</span></button>
      <button class="paper" id="shareTree" aria-label="Скопировать ссылку" title="Скопировать ссылку на всё древо">${icon('copy')}<span>Скопировать ссылку</span><span class="shortCopy">Ссылка</span></button>
    </div>
    </section>`
  const camera=$('camera'), world=$('world')
  const nearHome=()=>mode==='near'&&['p0003','p0005'].includes(active)
  const titleNow=()=>mode==='near'? nearHome()?'Семья Гониных':person(active).name:mode==='branch'?branches[branch]:mode==='all'?'Всё древо':({up:'Мои предки',down:'Мои потомки',direct:'Моя линия',mother:'По маме',father:'По папе'})[mode]
  function branchMenu(){
    modal('Ветви семьи',`<div class="options">${Object.entries(branches).filter(([b])=>person(focusIds[b])).map(([b,text])=>`<button data-family="${b}">${icon('tree')}<span><b>${text}</b><small>${({root:'Ефим, Татьяна и их четыре дочери',paternal:'Семья Мухаматраефа',anna:'Семья Анны',marina:'Семья Марины',anastasia:'Семья Анастасии',maria:'Семья Марии'})[b]}</small></span>${icon('right')}</button>`).join('')}</div>`)
  }
  const choose=(m,id=active,b=branch)=>{
    const hash=new URLSearchParams({person:id,branch:b,mode:m})
    hash.set('k',ctx.share)
    if(location.hash==='#'+hash) {document.querySelector('dialog').close();draw();return}
    location.hash=hash
  }
  $('branch').onclick=branchMenu
  $('how').onclick=help
  $('shareTree').onclick=ctx.copyTree
  $('view').onclick=e=>{
    const v=e.target.closest('button')?.dataset.mode
    if(!v)return
    if(v==='branch' && (branch==='root'||mode==='branch')){ branchMenu();return }
    choose(v,v==='branch'?focusIds[branch]:active)
  }
  const listeners=new AbortController()
  document.addEventListener('click',e=>{
    let b=e.target.closest('[data-family]')?.dataset.family
    if(b)choose(b==='root'?'near':'branch',focusIds[b],b)
    const side=e.target.closest('[data-scope]')?.dataset.scope
    if(side && me)choose(side,me)
  },{signal:listeners.signal})
  // Выделяем каждой семье место для её потомков. При нескольких родительских
  // семьях выбираем одну для раскладки, сохраняя все связи при рисовании.
  function wholeFamily(levels,compare,gap,step){
    const units=[],byId=new Map(),pos=new Map()
    const rows=[...levels].sort((a,b)=>a[0]-b[0])
    for(const [row,[,ids]] of rows.entries()){
      for(const id of ids.sort(compare)){
        if(byId.has(id))continue
        const pair=new Set([id])
        for(const who of pair)for(const partner of other(who))if(ranks.get(who)===ranks.get(partner))pair.add(partner)
        const members=[...pair].sort((a,b)=>other(b).length-other(a).length||(person(a).gender==='m'?0:1)-(person(b).gender==='m'?0:1)||compare(a,b))
        if(members.length===3)[members[0],members[1]]=[members[1],members[0]]
        const group={row,members,children:[],size:members.length}
        members.forEach(i=>byId.set(i,group))
        units.push(group)
      }
    }
    const roots=[]
    for(const group of units){
      const ids=group.members.flatMap(parents)
      const candidates=[...new Set(ids.map(i=>byId.get(i)))].filter(g=>g&&g.row<group.row)
      const preferred=candidates.find(g=>g.members.filter(i=>ids.includes(i)).length===2)||candidates[0]
      if(preferred)preferred.children.push(group)
      else roots.push(group)
    }
    for(const group of [...units].reverse()){
      group.total=group.children.reduce((sum,c)=>sum+c.size,0)
      group.size=Math.max(group.size,group.total)
    }
    const pitch=width+gap
    const span=roots.reduce((n,g)=>n+g.size,0)*pitch-gap
    function place(group,left){
      const {members,row,children,size,total}=group
      let x=left+(size-total)*pitch/2
      for(const child of children){
        place(child,x)
        x+=child.size*pitch
      }
      const center=left+size*pitch/2
      const start=center-(members.length-1)*pitch/2
      members.forEach((id,i)=>pos.set(id,{x:start+i*pitch-width/2,y:row*step}))
    }
    let left=-(span+gap)/2
    for(const g of roots){place(g,left);left+=g.size*pitch}
    // Над выбранной парой выравниваем родителей, если для них есть место.
    const group=byId.get(active)
    const middle=g=>g.members.reduce((n,id)=>n+pos.get(id).x+width/2,0)/g.members.length
    const focus=middle(group)
    const up=parents(active).map(id=>byId.get(id))
    const above=up.length===2&&up[0]===up[1]?up[0]:null
    if(above){
      const prev=middle(above)
      let min=-span/2+above.members.length*pitch/2-gap/2,max=-min
      for(const g of units)if(g.row===above.row&&g!==above){
        const x=middle(g),apart=(g.members.length+above.members.length)*pitch/2
        if(x<prev)min=Math.max(min,x+apart)
        else max=Math.min(max,x-apart)
      }
      const shift=Math.min(max,Math.max(min,focus))-prev
      for(const id of above.members)pos.get(id).x+=shift
    }
    return {pos,span,high:(rows.length-1)*step+height,step,focus:group.members.length<=2?focus:pos.get(active).x+width/2}
  }
  function graph(ids){
    const small=vw<620
    const base=nearHome()
    const stack=base && vw<770
    width=stack ? Math.min(196,Math.floor((vw-37)/2)) : small ? Math.min(175,Math.floor((vw-38)/2)) : base ? Math.min(222,Math.floor((vw-92)/4)) : 212
    height=stack?Math.min(144,Math.max(114,Math.floor((vh-107)/3))) : base? Math.min(186,Math.max(134,Math.floor((vh-140)/2))): 164
    const levels=new Map(), gap=stack?15:small?20:base?24:29, step=height+(stack?30:base?Math.min(98,Math.max(65,(vh-2*height)*.38)):90)
    const pos=new Map()
    const compare=(i,j)=>(person(i).birthDate||'9999').localeCompare(person(j).birthDate||'9999') || i.localeCompare(j)
    for(const id of ids){const rank=ranks.get(id);if(!levels.has(rank))levels.set(rank,[]);levels.get(rank).push(id)}
    if(mode==='all')return wholeFamily(levels,compare,gap,step)
    let rowIndex=0, maxWidth=0
    for(const [rank,row] of [...levels].sort((a,b)=>a[0]-b[0])){
      const groups=[], todo=new Set(row.sort(compare))
      for(const id of todo){
        let g=new Set([id]);todo.delete(id)
        for(const pid of g)for(const pair of other(pid))if(todo.has(pair)){todo.delete(pair);g.add(pair)}
        const group=[...g].sort((a,b)=>(person(a).gender==='m'?0:1)-(person(b).gender==='m'?0:1)||compare(a,b))
        const xs=group.flatMap(parents).filter(x=>pos.has(x)).map(x=>pos.get(x).x)
        groups.push({group,x:xs.length?xs.reduce((a,b)=>a+b)/xs.length:Infinity})
      }
      const line=groups.sort((a,b)=>a.x-b.x).flatMap(g=>g.group)
      const n=stack?2:line.length
      const span=n*width+(n-1)*gap
      let offset=0
      if(small&&!base&&mode==='near'&&line.includes(active)&&other(active).length===1){
        const i=line.indexOf(active),j=line.indexOf(other(active)[0])
        if(j>=0&&Math.abs(i-j)===1)offset=(n-1-i-j)*(width+gap)/2
      }
      maxWidth=Math.max(maxWidth,span+2*Math.abs(offset))
      line.forEach((id,i)=>pos.set(id,{x:offset-span/2+(width+gap)*(i%n),y:(rowIndex+Math.floor(i/n))*step}))
      rowIndex+=Math.ceil(line.length/n)
    }
    return {pos,span:maxWidth,high:(rowIndex-1)*step+height,stack,step,base}
  }
  function paths(){
    const {pos,stack,base,span,step,high}=layout
    let lines='',marks=''
    const line=(d,style='')=>{lines+=`<path class="${style}" d="${d}"/>`}
    const dot=(x,y)=>{marks+=`<circle cx="${x}" cy="${y}" r="3.5"/>`}
    if(base){
      const offset=(width+(stack?15:24))/2
      const mid=height+(step-height)/2
      line(`M${-offset} ${height/2} H${offset} M0 ${height/2}V${mid}M${-span/2+width/2} ${mid}H${span/2-width/2}`)
      dot(0,mid)
      if(stack){
        const low=step*2-12, hook=Math.min(43,offset*.45)
        line(`M0 ${mid} V${low}M${-hook} ${step*2}V${low}H${hook}V${step*2}`)
        dot(0,low)
      }
      for (const q of pos.values())if(q.y===step) line(`M${q.x+width/2} ${q.y}v${-(step-height)/2}`)
    }else{
      const familyLines=new Map()
      for(const r of data.relations){
        const a=pos.get(r.from),b=pos.get(r.to)
        if(!a||!b)continue
        let x=a.x+width/2,y=a.y+height,u=b.x+width/2,v=b.y
        if(r.type==='partner'||r.type==='sibling'){
          if(a.y===b.y && Math.abs(x-u)<width+34) line(`M${x} ${a.y+height/2}H${u}`,r.type)
          else line(`M${x} ${a.y} V${Math.min(v,a.y)-21} H${u} V${v}`,r.type)
        }else{
          const sources=data.relations.filter(q=>q.to===r.to&&q.type===r.type&&q.status===r.status&&pos.has(q.from)&&pos.get(q.from).y===a.y).map(q=>q.from).sort()
          const key=sources.join(',')+':'+r.type+':'+r.status+':'+v
          if(!familyLines.has(key))familyLines.set(key,{y,v,src:sources.map(i=>pos.get(i).x+width/2),dest:new Set(),kind:r.status==='uncertain'?'uncertain':r.type})
          familyLines.get(key).dest.add(u)
        }
      }
      const levels=new Map()
      for(const f of familyLines.values()){
        if(!levels.has(f.y))levels.set(f.y,[])
        const lanes=levels.get(f.y),l=Math.min(...f.src,...f.dest),r=Math.max(...f.src,...f.dest)
        let lane=lanes.findIndex(arr=>arr.every(([a,b])=>l>b+5||r<a-5))
        if(lane===-1){lane=lanes.length;lanes.push([])}
        lanes[lane].push([l,r])
        f.lane=lane
      }
      for(const {y,v,src,dest,kind,lane} of familyLines.values()){
        const mid=y+14+(v-y-42)*(lane+1)/(levels.get(y).length+1)
        const pair=src.length===2&&Math.abs(src[0]-src[1])<width+35
        const stems=pair?[(src[0]+src[1])/2]:src
        const low=Math.min(...stems,...dest),high=Math.max(...stems,...dest)
        line(`M${low} ${mid}H${high}`,kind)
        stems.forEach(x=>line(`M${x} ${pair?y-height/2:y}V${mid}`,kind))
        dest.forEach(x=>line(`M${x} ${mid}V${v}`,kind))
        if(dest.size>1)stems.forEach(x=>dot(x,mid))
      }
    }
    return `<svg aria-hidden="true" class="edges" width="${span+60}" height="${high+100}" style="left:${-span/2-30}px;top:-50px" viewBox="${-span/2-30} -50 ${span+60} ${high+100}">${lines}${marks}</svg>`
  }
  function draw(){
    vw=camera.clientWidth;vh=camera.clientHeight
    const ids=visible()
    if(!ids.includes(active))active=ids[0]
    layout=graph(ids)
    const {pos,span,high,base,stack}=layout
    let cards=''
    for(const [id,q] of pos){
      const a=person(id)
      const names=label(a)
      const role=me?kin(id).label:''
      const date=years(a)
      const expand=children(id).some(x=>!pos.has(x))&&mode==='near'
      cards+=`<div class="leaf ${a.gender==='f'?'woman':''} ${active===id?'active':''} ${names.family.length>13||names.given.length>10?'longName':''} ${stack?'narrow':''} ${height<146?'short':''}" style="width:${width}px;height:${height}px;left:${q.x}px;top:${q.y}px">
        <button class="sheet" data-card="${html(id)}" aria-label="Открыть карточку. ${html(a.name)} ${date} ${html(role)}">
        <span class="seal" aria-hidden="true">${html(initials(a))}</span>
        <span class="given">${html(names.given)}</span>
        <span class="surname">${html(names.family)}</span>
        ${date?`<span class="years">${date}</span>`:''}
        ${role?`<small>${html(role)}</small>`:''}
        </button>
        ${expand?`<button class="grow" data-grow="${id}" aria-label="Показать семью. ${html(a.name)}" title="Открыть следующую ветвь">${icon('down')}</button>`:''}
      </div>`
    }
    world.innerHTML=paths()+cards
    camera.setAttribute('aria-label',titleNow()+'. Перемещение стрелками, масштаб кнопками плюс и минус.')
    document.querySelectorAll('[data-mode]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.mode===mode)))
    $('branch').querySelector('span').textContent=mode==='branch'?branches[branch]:'Ветви семьи'
    if(ids.length===1 && ['father','mother','up','down'].includes(mode))say('В этой линии пока нет других записей.')
    scale=base?Math.min(1,(vw-9)/span,(vh-23)/high):1
    center(mode==='all')
  }
  function transform(){
    const limX=layout.span*scale/2, margin=Math.min(80,width*scale*.5)
    tx=Math.min(vw+limX-margin,Math.max(-limX+margin,tx))
    ty=Math.min(vh-margin,Math.max(-layout.high*scale+margin,ty))
    world.style.transform=`translate3d(${tx}px,${ty}px,0) scale(${scale})`
    $('size').textContent=Math.round(100*scale)+'%'
    $('minus').disabled=scale<=.17
    $('plus').disabled=scale>=2
  }
  function center(reset=true){
    if(reset)scale=layout.base?Math.min(1,(vw-10)/layout.span,(vh-23)/layout.high):1
    const q=layout.pos.get(active)
    tx=vw/2;ty=vh/2-(layout.high*scale)/2-10
    if(layout.span*scale>vw-5 && !(mode==='near'&&q.x*scale>=-vw/2&&(q.x+width)*scale<=vw/2)) tx-=scale*(q.x+width/2)
    if(layout.high*scale>vh-5)ty=vh/2-scale*(q.y+height/2)
    if(mode==='all'){
      if(reset)scale=Math.min(1,(vh-30)/(layout.step+height))
      tx=vw/2-scale*layout.focus
      ty=vh/2-scale*(q.y+height/2+(parents(active).length?-1:1)*layout.step/2)
    }
    if(layout.base&&vw>900)ty-=Math.min(32,Math.max(0,(vh-layout.high-100)*.22))
    transform()
  }
  function zoom(to,x=vw/2,y=vh/2){
    const target=Math.max(.17,Math.min(2,to))
    tx=x-(x-tx)*target/scale;ty=y-(y-ty)*target/scale;scale=target;transform()
  }
  $('center').onclick=()=>center()
  $('fit').onclick=()=>{
    scale=Math.min(1,(vw-28)/layout.span,(vh-38)/layout.high)
    tx=vw/2;ty=(vh-layout.high*scale)/2-6;transform()
  }
  $('minus').onclick=()=>zoom(scale/1.18)
  $('plus').onclick=()=>zoom(scale*1.18)
  $('size').onclick=()=>{scale=1;center(false)}
  let start,dragged=false,pts=new Map(),pinch
  const dist=()=>{const [a,b]=[...pts.values()];return Math.hypot(a.x-b.x,a.y-b.y)}
  camera.onpointerdown=e=>{
    if(e.button!==0)return
    pts.set(e.pointerId,{x:e.clientX,y:e.clientY})
    start={x:e.clientX,y:e.clientY,tx,ty}
    dragged=false
    if(pts.size===2)pinch={d:dist(),s:scale}
  }
  camera.onpointermove=e=>{
    if(!pts.has(e.pointerId))return
    pts.set(e.pointerId,{x:e.clientX,y:e.clientY})
    const dx=e.clientX-start.x,dy=e.clientY-start.y
    if(!dragged&&Math.abs(dx)+Math.abs(dy)<6)return
    dragged=true
    camera.setPointerCapture(e.pointerId)
    camera.classList.add('drag')
    if(pts.size===2&&pinch)zoom(pinch.s*dist()/pinch.d)
    else {tx=start.tx+dx;ty=start.ty+dy;transform()}
  }
  camera.onpointerup=camera.onpointercancel=camera.onlostpointercapture=e=>{
    if(!pts.delete(e.pointerId))return
    if(pts.size)start={...[...pts.values()][0],tx,ty}
    else camera.classList.remove('drag')
  }
  camera.addEventListener('click',e=>{
    if(dragged&&e.detail){e.stopPropagation();e.preventDefault();return}
    const id=e.target.closest('[data-grow]')?.dataset.grow
    if(id)choose('near',id,person(id).branch||'root')
  },{capture:true})
  camera.onkeydown=e=>{
    if(['ArrowRight','ArrowLeft','ArrowUp','ArrowDown','-','+','='].includes(e.key))e.preventDefault()
    else return
    if(e.key==='+'||e.key==='=')zoom(scale*1.18)
    if(e.key==='-')zoom(scale/1.18)
    tx+=(e.key==='ArrowRight'?-68:e.key==='ArrowLeft'?68:0)
    ty+=(e.key==='ArrowDown'?-68:e.key==='ArrowUp'?68:0)
    transform()
  }
  camera.onfocusin=e=>{
    if(!e.target.matches(':focus-visible'))return
    const node=e.target.closest('.leaf')
    if(!node)return
    const rect=node.getBoundingClientRect(),box=camera.getBoundingClientRect()
    if(rect.x<box.x||rect.right>box.right||rect.y<box.y||rect.bottom>box.bottom){
      tx=vw/2-(node.offsetLeft+width/2)*scale;ty=vh/2-(node.offsetTop+height/2)*scale;transform()
    }
  }
  camera.addEventListener('wheel',e=>{
    if(e.ctrlKey||e.metaKey||!e.deltaY)return
    e.preventDefault()
    const box=camera.getBoundingClientRect()
    zoom(scale*Math.exp(-Math.sign(e.deltaY)*.099),e.clientX-box.x,e.clientY-box.y)
  },{passive:false})
  draw()
  const resize=new ResizeObserver(()=>{if(camera.clientWidth!==vw||camera.clientHeight!==vh)draw()})
  resize.observe(camera)
  if(p.get('card'))card(p.get('card'))
  return ()=>{resize.disconnect();listeners.abort()}
}
