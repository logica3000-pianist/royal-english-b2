const $=s=>document.querySelector(s),all=s=>Array.from(document.querySelectorAll(s)),E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),pad=i=>String(i).padStart(2,'0')
const L=document.body.dataset.level, ID='royal-english-'+L, pref=ID+':edition2:',B1=L==='b1',B2=L==='b2',C1=L==='c1',upper=L.toUpperCase()
const {units,credits}=window.studentEdition,count=units.length*40
const lesson=(u,p)=>B1?'#unit/'+u+'/page/'+p:B2?'#p'+((u-1)*40+p):'#u'+u+'-p'+p
const visit=n=>lesson(Math.ceil(n/40),(n-1)%40+1), labs=u=>'#studio/'+u, valid=new Map(),legacyPages=new Map()
units.forEach((unit,i)=>unit.pages.forEach((page,j)=>{
 const h=lesson(i+1,j+1);valid.set(h,[i+1,j+1]);legacyPages.set(B1?'u'+pad(i+1)+'p'+pad(j+1):B2?i*40+j+1:h,h)
}))
const isLab=h=>units.some((_,i)=>h===labs(i+1)),known=h=>valid.has(h)||isLab(h)
let mem=Object.create(null),db,localOK=true,dbOK=false,pending=0,dirty=false
const read=(k,d='')=>mem[k]?.v??d,done=h=>read('done:'+h)==='1'
function status(){
 const msg=$('#save')
 if(msg)msg.textContent=localOK?(pending?'Saving…':'Saved on this device'):dbOK?(pending?'Saving…':'Saved in browser'):'Session only'
 $('#warn').hidden=localOK&&dbOK
 $('#warn').textContent=localOK||dbOK?'One storage option is unavailable. Keep a backup in My work.':'Storage unavailable. Export your work before leaving.'
}
function mirror(k,item){
 if(!dbOK)return
 try{
 const tx=db.transaction('progress','readwrite');tx.objectStore('progress').put(item,k);pending++
 tx.oncomplete=()=>{pending--;status()}
 tx.onabort=()=>{pending--;dbOK=false;status()}
 }catch{dbOK=false;status()}
}
function save(k,v){
 const item={v:String(v),t:Date.now()};mem[k]=item
 try{localStorage.setItem(pref+k,JSON.stringify(item))}catch{localOK=false}
 mirror(k,item);status()
}
function json(s,d){try{return JSON.parse(s)||d}catch{return d}}
const fieldRE=/^(?:u\d\dp\d\d-q\d+(?:-c\d+)?|rc1-[\w-]+|royalb2:(?:choice|work):[\w-]+|(?:note|studio|game|rating|review|due|star|score|audio|scratch|practice|card|bookmark|round):[\w:-]+)$/
function merge(old){
 let patch=Object.create(null)
 if(old?.course!==ID||!Array.isArray(old.done))throw Error()
 if(old.version===1){
  for(const x of old.done){const h=legacyPages.get(x);if(h)patch['done:'+h]='1'}
  const h=B1&&old.last?lesson(old.last.unit,old.last.page):legacyPages.get(old.last)
  if(valid.has(h))patch.last=h
  if(B1)for(const [k,x] of Object.entries(old.answers||{}))if(x?.value!=null)patch[k]=String(x.value)
  Object.assign(patch,B1?old.writing:old.work)
  if(C1)for(const [n,p] of Object.entries(old.unitPositions||{}))if(valid.has(lesson(n,p)))patch['bookmark:'+n]=lesson(n,p)
 }else if(old.version===2&&old.values&&typeof old.values==='object'&&!Array.isArray(old.values))patch=old.values
 else throw Error()
 let changes=0
 for(const [k,v] of Object.entries(patch)){
  if(typeof v!=='string'||v.length>1500000||!(fieldRE.test(k)||(k==='last'&&known(v))||(k.startsWith('done:')&&known(k.slice(5))&&/^[01]$/.test(v))))continue
  if(mem[k]&&!(k.startsWith('done:')&&v==='1')&&!(read(k)===''&&v))continue
  if(read(k)===v)continue
  save(k,v);changes++
 }
 return changes
}
function migrate(){
 if(read('migrated'))return
 try{
 const legacy=B1?json(localStorage.getItem('royal-english-b1-v1'),{}):B2?json(localStorage.getItem('royalb2:progress'),{}):{last:localStorage.getItem('royal-c1-position'),done:json(localStorage.getItem('royal-c1-completed-v1'),[]),unitPositions:Object.fromEntries(units.map((_,i)=>[i+1,localStorage.getItem('royal-c1-unit-'+(i+1))]))}
 const work=Object.create(null)
 if(!B1)for(const k of Object.keys(localStorage))if(k.startsWith(B2?'royalb2:work:':'rc1-')||B2&&k.startsWith('royalb2:choice:'))work[k]=localStorage.getItem(k)
 merge({...legacy,course:ID,version:1,work,done:legacy.done||[]})
 if(localOK)save('migrated','1')
 }catch{localOK=false}
}
async function initStore(){
 try{for(const k of Object.keys(localStorage))if(k.startsWith(pref)){let x=json(localStorage.getItem(k),null);if(typeof x?.v==='string')mem[k.slice(pref.length)]=x}}catch{localOK=false}
 await new Promise(resolve=>{
  let ended=false
  const close=()=>{if(ended)return;ended=true;resolve()}
  setTimeout(close,3000)
  try{
   const req=indexedDB.open(pref+'backup',1)
   req.onupgradeneeded=()=>req.result.createObjectStore('progress')
   req.onerror=close;req.onblocked=close
   req.onsuccess=()=>{
    if(ended)return
    db=req.result
    const cur=db.transaction('progress').objectStore('progress').openCursor(),sync=new Set(Object.keys(mem))
    cur.onerror=close
    cur.onsuccess=()=>{
     if(ended)return
     const c=cur.result
     if(!c){dbOK=true;for(const k of sync)mirror(k,mem[k]);close();return}
     const k=c.key,x=c.value
     if(!mem[k]||x.t>=mem[k].t){
      if(!mem[k]||x.t>mem[k].t)try{localStorage.setItem(pref+k,JSON.stringify(x))}catch{localOK=false}
      mem[k]=x;sync.delete(k)
     }
     c.continue()
    }
   }
  }catch{close()}
 })
 migrate();status()
}
window.addEventListener('storage',e=>{
 if(e.key?.startsWith(pref)&&e.newValue){
 const k=e.key.slice(pref.length),x=json(e.newValue,null)
 if(x&&(!mem[k]||x.t>=mem[k].t)){
  mem[k]=x;all('main [name]').filter(el=>el.name===k&&el!==document.activeElement).forEach(fill);meters()
 }
 }
})
function download(name,value,type){
 const a=document.createElement('a');a.download=upper+' · '+name;a.href=URL.createObjectURL(new Blob([value],{type}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function backup(){
 download('My work.json',JSON.stringify({course:ID,version:2,exportedAt:new Date(),done:[...valid.keys()].filter(done),values:Object.fromEntries(Object.keys(mem).map(k=>[k,read(k)]))}),'application/json')
}
function wordCount(el){const hint=el.nextElementSibling;if(hint?.classList.contains('wc'))hint.textContent=(el.value.trim().match(/\S+/g)||[]).length+' words'}
function fill(el){
 const v=read(el.name)
 if(el.type==='radio')el.checked=el.value===v
 else if(el.type==='checkbox')el.checked=v==='1'
 else {el.value=v;wordCount(el)}
}
document.addEventListener('input',e=>{
 const el=e.target
 if(!el.name||!el.closest('main'))return
 save(el.name,el.type==='checkbox'?+el.checked:el.value);wordCount(el)
 if(known(location.hash)&&read('last')!==location.hash)save('last',location.hash)
})

function grammarIndex(){return '<div class="k">Language reference · '+upper+'</div><h1>Grammar room</h1><p>Choose a topic. Compare four examples, check the Portuguese note if useful and try the spoken challenge with your teacher.</p>'+units.map((u,i)=>'<h3>'+pad(i+1)+' · '+E(u.title)+'</h3>'+u.grammar.map(g=>btn(lesson(i+1,+g[0]),E(g[1])+' &nbsp; →','listing')).join('')).join('')}
function attachGrammar(){
 const points=units[U-1].grammar
 const g=points.filter(g=>+g[0]<=P).at(-1)
 if(!g||P>(B1?30:B2?26:30))return
 const [page,title,rule,...rest]=g
 const show=+page===P
 const examples=rest.slice(0,4)
 $('.body').insertAdjacentHTML('afterbegin',`<details class="focus" ${show?'open':''}><summary><span class="k">Grammar room</span><strong>${E(title)}</strong></summary><p>${E(rule)}</p><ol>${examples.map(e=>'<li>'+E(e)+'</li>').join('')}</ol><details><summary>Explicação em português</summary><p lang="pt-BR">${E(rest[4])}</p></details><h3>Your turn · with your teacher</h3><p>${E(rest[5])}</p>${field('practice:'+U+'-'+page,'Keep your own example here.')}</details>`)
}

const embeddedCaptions={};
const app=$('main'),total=units.length,level=B1?'Intermediate':B2?'Upper intermediate':'Advanced',hero=B1?'Everyday<br>encounters.':B2?'Ideas in<br>motion.':'The art of<br>nuance.',goal=B1?'Start conversations, tell stories and find your way in a new city.':B2?'Navigate decisions, challenge assumptions and make your case in English.':'Weigh evidence, mediate disagreement and make every word count.'
const heroAlt=B1?'Friends at a London market':B2?'Colleagues discussing plans above the Thames':'Speakers at an Oxford literary event'
let arrival=true,prior="",U=1,P=1,timer,tick,recording,stream,recordURL,session=0
const unitURL=u=>'#unit/'+u,btn=(h,t,c='btn')=>'<a class="'+c+'" href="'+h+'">'+t+'</a>'
const action=(a,t,c='lite')=>'<button class="'+c+'" data-act="'+a+'">'+t+'</button>'
const field=(name,label,placeholder='Write here…')=>'<label class="prompt">'+label+'<textarea name="'+name+'" placeholder="'+placeholder+'"></textarea></label>'
const countUnit=u=>units[u-1].pages.filter((_,j)=>done(lesson(u,j+1))).length
const first=u=>lesson(u,Math.max(0,units[u-1].pages.findIndex((_,j)=>!done(lesson(u,j+1))))+1)
const percent=n=>+(n*100/count).toFixed(1)
function meter(n,t=40){return '<progress max="'+t+'" value="'+n+'" aria-label="Completed"></progress>'}
function meters(){
 const n=[...valid.keys()].filter(done).length
 all('[data-meter]').forEach(el=>el.innerHTML='<div class="row"><b>'+n+' of '+count+' lessons</b><b>'+percent(n)+'%</b></div>'+meter(n,count))
 all('[data-ct]').forEach(el=>{const u=+el.dataset.ct,k=countUnit(u);el.innerHTML=k+' / 40 '+meter(k)})
}
const art='<div class="art"><img fetchpriority="high" src="cover.webp" alt="'+heroAlt+'"></div>'
function flash(s){$('#notice').textContent=s;$('#notice').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('#notice').hidden=true,4200)}
function plate(u,cls=''){
 const x=(u-1)%3,y=Math.floor((u-1)/3)
 return '<div class="plate '+cls+'" aria-hidden="true"><div style="background-position:'+x*50+'% '+y*100/3+'%"></div></div>'
}
const unitItem=(u,i)=>`<a class="unit" href="${unitURL(i+1)}"><em>${pad(i+1)}</em>${plate(i+1,"thumb")}<div><b>${E(u.title)}</b><small>Studio · ${E(u.studio.title)}</small></div><span data-ct="${i+1}"></span><i>↗</i></a>`
const dueList=()=>units.map((u,i)=>i+1).filter(i=>+read('due:'+i)>0&&+read('due:'+i)<=Date.now())
const casePromo=(u,picture=true)=>`<a class="promo" href="${labs(u)}">${picture?plate(u,"inset"):""}<span class="k">Conversation studio &nbsp; / &nbsp; ${pad(u)}</span><h2>${E(units[u-1].studio.title)}</h2><p>${E(units[u-1].studio.role)}</p><b>Enter the studio &nbsp; ↗</b></a>`
const last=()=>known(read('last'))?read('last'):null
function home(){
 const h=last(),u=valid.get(h)?.[0]||Number(h?.split('/')[1])||1
 return `<section class="hero"><div class="copy"><div class="k">British English &nbsp; / &nbsp; ${level}</div><h1>${hero}</h1><p>${goal}</p>${btn(h||lesson(1,1),h?'Continue studying &nbsp; →':'Start the course &nbsp; →','gold btn')}<small>By Prof. Rodrigo Bastos Ferreira</small></div>${art}</section>
 <div class="spread"><div><div class="row"><h2>Coursebook</h2><span class="k">${total} units</span></div>${units.map(unitItem).join('')}</div>
 <aside><div class="panel"><div class="k">Your progress</div><div data-meter></div><a href="#work">View my work →</a></div>${casePromo(u)}${dueList().length?btn('#work',dueList().length+' reviews due →'):''}${B1?btn('Royal_English_B1.pdf','Student book · PDF ↗','lite'):''}${B2?action('book','Print coursebook'):''}</aside></div>`
}
function contents(u){
 let unit=units[u-1],s=unit.studio
 const resume=valid.get(read('bookmark:'+u))?.[0]===u?read('bookmark:'+u):first(u)
 return `<div class="trail"><a href="#home">Coursebook</a> / Unit ${pad(u)}</div><div class="banner"><div><span class="k">Unit ${pad(u)} &nbsp; · &nbsp; ${upper}</span><h1>${E(unit.title)}</h1>${btn(resume,'Open lesson →','gold btn')}</div>${plate(u)}</div><div class="spread"><div>${unit.pages.map((p,i)=>`${[0,14, B1?30:B2?28:32].includes(i)?'<h3 class="group">'+(i===0?'01 &nbsp; Read & listen':i===14?'02 &nbsp; Language':'03 &nbsp; Write & review')+'</h3>':''}<a class="listing" href="${lesson(u,i+1)}"><small>${done(lesson(u,i+1))?'✓':pad(i+1)}</small>${E(p.title)}<i>→</i></a>`).join('')}</div><aside><div class="panel"><span class="k">Unit progress</span><div data-ct="${u}"></div><p>${E(unit.description||s.role)}</p></div>${casePromo(u,false)}${B2?btn('#p'+(410+u),'Vocabulary index →','lite'):''}</aside></div>`
}
function picker(u,p){
 return `<div class="picker"><select id="units" aria-label="Unit">${units.map((item,i)=>'<option value="'+(i+1)+'" '+(i+1===u?'selected':'')+'>Unit '+pad(i+1)+' · '+E(item.title)+'</option>').join('')}</select><select aria-label="Lesson" id="pages">${units[u-1].pages.map((item,i)=>'<option value="'+(i+1)+'" '+(i+1===p?'selected':'')+'>'+(done(lesson(u,i+1))?'✓ ':'')+pad(i+1)+' · '+E(item.title)+'</option>').join('')}<option value="studio" ${!p?'selected':''}>Conversation studio</option></select></div>`
}
const step=(n,t,body)=>`<section class="step"><span class="k">Stage ${pad(n)}</span><h2>${t}</h2>${body}</section>`
function studio(u){
 const s=units[u-1].studio,k='studio:'+u+':',f=(id,label)=>field(k+id,label)
 return step(1,'Read the brief',`<div class="memo">${E(s.brief)}</div>${f('predict','What is the main issue? Write one question before you listen.')}`)+
 step(2,'Listen for a change',`<p>Listen twice. First catch the speaker’s purpose. Then note the detail that affects your decision.</p><div class="tools">${action('speak','▶ Play message','btn')}${action('slow','0.8×')}${action('stop','Stop')}</div><small>Device voice · English</small><details id="script"><summary>Message transcript</summary><p>${E(s.voice)}</p></details>${f('listen',E(s.question))}`)+
 step(3,'Shape the sentence',f('grammar',E(s.task))+`<h3>Stress & rhythm</h3><p class="phrase">${E(s.line).replace(/[A-Z]{2,}/g,'<strong>$&</strong>')}</p><p>Give the words in capitals a stronger beat. Pause at each slash. Move the stress and tell your teacher how the meaning changes.</p>${action('line','▶ Hear the line')}`)+
 step(4,'Take the floor',`<p class="lead">${E(s.role)}</p><p>${B1?'Ask a follow-up question. Repeat the final arrangement in your own words.':B2?'Summarise your teacher’s objection fairly. Offer a compromise and agree on a next step.':'Steelman the opposing view. Qualify your claim, then state what evidence would make you change it.'}</p><p>Your teacher plays the other role and introduces a surprise. Respond and agree on the next step.</p><div class="memo"><strong>Try a phrase</strong><p>${B1?'Could we … instead? · So, do you mean …?':B2?'If I understand you correctly, … · Would you be open to …?':'I take your point about … · That holds only insofar as …'}</p></div>${recorder()}${f('talk','What changed after your teacher spoke?')}`)+
 step(5,'Against the clock',`<p>Describe the expression without saying it or any of its key words. Your teacher has one minute to guess as many as possible. Then let your teacher choose a word and give you clues.</p><div class="game" id="game"></div>`)+
 step(6,'Publish a draft',`<p>Write ${E(s.genre)} (${B1?'60–80':B2?'140–180':'220–260'} words). ${B1?'Use one detail from each source and make the next step clear.':B2?'Reconcile the two sources. Give one reason, one reservation and a concrete next step.':'Distinguish evidence from inference. Reconcile the sources, concede one limitation and justify a decision.'}</p>${f('draft','First draft')}${f('feedback','Teacher feedback · Which change matters most?')}${f('final','Revised version')}`)+
 step(7,'Retrieval practice',`<p>Close your notes. Reconstruct the decision, then use two expressions in a new context. Review this again tomorrow, in three days and in a week.</p>${f('review','Recall from memory')}<div id="schedule"></div>`)
}
function recorder(){return `<div class="box"><h3>Voice practice</h3><p>Record in this tab for up to two minutes. Download your take before leaving this page. Your recording stays on your device.</p><div class="tools">${action('record','● Record')}${action('end','Stop recording')}</div><div id="take" aria-live="polite"></div></div>`}
function lessonPage(u,p){
 const unit=units[u-1],page=unit.pages[p-1],h=p?lesson(u,p):labs(u),n=(u-1)*40+p,key=u+'-'+p
 let before=p?n>1?visit(n-1):'':lesson(u,40),after=p?p===40?labs(u):visit(n+1):u<total?lesson(u+1,1):'#work'
 const heading=`<div class="k">Unit ${pad(u)} &nbsp; / &nbsp; ${p?E(page.section)+' &nbsp; / &nbsp; '+pad(p)+' of 40':'Conversation studio'}</div><h1>${E(p?page.title:unit.studio.title)}</h1>`
 return `<div class="lessonlayout"><aside><a href="${unitURL(u)}" class="k">← Unit ${pad(u)} contents</a>${picker(u,p)}<div data-ct="${u}"></div><div class="tools">${action('star',read('star:'+key)==='1'?'★ Saved':'☆ Save page')}${action('print','Print')}</div>${p?casePromo(u,p>1):btn(lesson(u,40),'Unit assessment →','lite')}${B2?'<div class="tools">'+btn('#p'+(410+u),'Vocabulary','lite')+btn('#p'+(420+u),'Transcript','lite')+'</div>':''}</aside><article>
 ${p<=1?'<div class="banner"><div>'+heading+'</div>'+plate(u)+'</div>':'<div class="heading">'+heading+'</div>'}
 <div class="body">${p?page.body:studio(u)}${p&&[14,30,40].includes(p)?'<div class="bridge"><span class="k">Use it in conversation</span><h3>'+E(unit.studio.title)+'</h3><p>'+E(unit.studio.role)+'</p>'+btn(labs(u),'Open studio →')+'</div>':''}
 <details class="note" ${read('note:'+key)?'open':''}><summary>My notes & questions</summary>${field('note:'+key,'Keep a phrase or a question for class.')}</details>
 <div class="tools">${action('mark',done(h)?'✓ Completed · Undo':'Mark complete')}${action('next',done(h)?'Continue →':'Complete & continue →','btn')}</div><div class="row turn">${before?btn(before,'← Previous',''):'<span></span>'}${btn(unitURL(u),'Contents','')}${btn(after,p===40?'Studio →':'Next →','forward')}</div></div></article></div>`
}
function work(){
 const links=[],stars=[]
 units.forEach((unit,i)=>{
  const u=i+1
  for(let p=0;p<=40;p++){
   const id=u+'-'+p,h=p?lesson(u,p):labs(u)
   const link=btn(h,pad(u)+' · '+(p?pad(p)+' · '+E(unit.pages[p-1].title):E(unit.studio.title)),'listing')
   if(read('star:'+id)==='1')stars.push(link)
   if(read('note:'+id)||p===0&&read('studio:'+u+':draft'))links.push(link)
  }
 })
 return `<div class="spread"><div><div class="k">Personal portfolio · ${upper}</div><h1>My work</h1><div data-meter></div>${last()?btn(last(),'Resume →'):''}<h2>Review queue</h2>${units.map((unit,i)=>read('due:'+(i+1))?btn(labs(i+1),E(unit.studio.title)+' · '+(dueList().includes(i+1)?'Due now':new Date(+read('due:'+(i+1))).toLocaleDateString('en-GB')),'listing'):'').join('')||'<p>Schedule your first review in a conversation studio.</p>'}<h2>Saved pages</h2>${stars.join('')||'<p>Use ☆ Save page to bookmark a lesson.</p>'}<h2>Notes & studio drafts</h2>${links.join('')||'<p>Lesson notes and studio drafts will appear here. Exercise responses stay on their lesson pages.</p>'}<h2>Unit tracker</h2>${units.map(unitItem).join('')}</div>
 <aside class="panel"><div class="k">Keep a copy</div><p>Saved in this browser on this device. Private mode or clearing site data can erase your work. Export a copy before moving devices.</p><div class="tools">${action('export','Export backup','btn')}${action('import','Import')}</div><p>Import adds missing answers and combines completed lessons. Existing answers take priority. Use the same level.</p><small>Voice recordings are separate downloads.</small></aside></div>`
}
function library(){
 return '<div class="k">Audio library</div><h1>Listening room</h1>'+units.map((unit,i)=>'<section><h3>'+pad(i+1)+' · '+E(unit.title)+'</h3>'+unit.pages.map((p,j)=>p.body.includes('<audio')&&(!B2||j===10)?btn(lesson(i+1,j+1),'▷ &nbsp; '+E(p.title)+' &nbsp; · &nbsp; '+pad(j+1),'listing'):'').join('')+btn(labs(i+1),'Studio · '+E(unit.studio.title),'listing')+'</section>').join('')
}
function guide(){return '<article class="body"><h1>Study guide</h1><p>Royal English '+upper+' · Prof. Rodrigo Bastos Ferreira. Work one-to-one with your teacher. Read or listen before opening a transcript. Record an answer, justify your choice and bring one question to your lesson. In each studio your teacher plays the other role. Revise your draft after feedback.</p><p>Mark completed lessons yourself. Your progress measures pages covered. The studio has its own completion mark and review schedule. Use My work for backups.</p><p>Original course recordings use synthetic narration. Studio messages use an English voice on your device when available. The printed examples and case figures are for language practice.</p><p>Cover illustrations generated with OpenAI. DM Sans and Libre Caslon Display · SIL Open Font License.</p>'+credits+'</article>'}
function render(){
 clearInterval(tick);session++;release();window.speechSynthesis?.cancel()
 all('audio').forEach(a=>a.pause())
 let h=location.hash||'#home',m=h.match(/^#(unit|studio)\/(\d+)$/),html
 U=P=0
 if(valid.has(h)){[U,P]=valid.get(h);if(!arrival||!last()||last()===h){save('bookmark:'+U,h);save('last',h)}else prior=last()
 html=lessonPage(U,P)}
 else if(m&&+m[2]>=1&&+m[2]<=total){
  U=+m[2];if(m[1]==='studio'){save('last',labs(U));html=lessonPage(U,0)}else html=contents(U)
 }else if(h==='#work')html=work()
 else if(h==='#library'||h.startsWith('#audio'))html=library()
 else if(h==='#grammar')html=grammarIndex()
 else if(h==='#credits'||h==='#guide')html=guide()
 else if(B2&&/^#p(41[1-9]|42\d|430)$/.test(h)){
  const n=+h.slice(2),u=(n-1)%10+1
  html='<article class="body">'+btn(unitURL(u),'← Unit '+pad(u),'lite')+'<h1>'+E(units[u-1].title)+'</h1>'+(n<=420?units[u-1].vocab:'<p>'+E(units[u-1].transcript)+'</p>')+'</article>'
 }else if(h==='#book'&&B2)html='<article class="body">'+action('print','Print coursebook','btn')+units.flatMap((unit,i)=>unit.pages.map((p,j)=>'<section class="printed"><div class="k">Unit '+(i+1)+' · '+(j+1)+'</div><h2>'+E(p.title)+'</h2>'+p.body+'</section>')).join('')+'</article>'
 else html=home()
 app.innerHTML=(arrival&&prior&&valid.has(h)?'<div class="return">'+btn(prior,'↶ Resume where you left off','lite')+action('stay','Study this lesson','btn')+'</div>':'')+html
 arrival=false
 if(P)attachGrammar()
 if(P||isLab(h))$('.body')?.insertAdjacentHTML('beforeend','<div class="tools">'+action('classfile','Download my responses')+'</div>')
 all('main textarea').forEach(el=>el.insertAdjacentHTML('afterend','<small class="wc"></small>'))
 all('main [name]').forEach(fill);meters();status()
 all('nav a').forEach(a=>a.classList.toggle('active',a.hash===h))
 if($('#game')){game();schedule()}
 if(innerWidth<760){for(const [id,label] of [['units','Unit '+pad(U)],['pages',P?'Lesson '+pad(P):'Studio']]){const el=$('#'+id);if(el){const selected=el.selectedOptions[0];if(selected){el.title=selected.textContent;selected.textContent=label}}}}
 if(h!=='#book')all('main audio').forEach(player)
 document.title=(app.querySelector('h1')?.innerText||'Coursebook')+' · Royal English '+upper
 window.scrollTo(0,0);app.focus({preventScroll:true})
}
function player(el){
 const k='audio:'+el.getAttribute('src').replace(/[^\w-]/g,'-')
 el.insertAdjacentHTML('afterend','<div class="tools">'+action('rewind','↶ 5s')+'<select aria-label="Audio speed" class="speed"><option>0.75×</option><option selected>1×</option><option>1.15×</option><option>1.3×</option></select>'+(el.dataset.cap?action('caption','Live captions'):'')+'</div><p class="caption" hidden></p>')
 const bar=el.nextElementSibling,cap=bar.nextElementSibling
 let cues=[],lastTime=0
 bar.querySelector('select').onchange=e=>el.playbackRate=parseFloat(e.target.value)
 bar.querySelector('button').onclick=()=>el.currentTime=Math.max(0,el.currentTime-5)
 if(el.dataset.cap)bar.querySelector('[data-act="caption"]').onclick=async()=>{
 cap.hidden=!cap.hidden
 try{if(!cues.length)cues=embeddedCaptions[el.dataset.cap]||await (await fetch(el.dataset.cap)).json();sync()}catch{cap.textContent='Use the full transcript below.'}}
 const sync=()=>{if(!cap.hidden&&cues.length)cap.textContent=cues.find(c=>el.currentTime>=c.start&&el.currentTime<c.end)?.text||'…'}
 el.ontimeupdate=()=>{sync();if(Math.abs(el.currentTime-lastTime)>3){lastTime=el.currentTime;save(k,el.currentTime)}}
 el.onpause=()=>{if(el.currentTime)save(k,el.ended?'0':el.currentTime)}
 el.onloadedmetadata=()=>{if(+read(k)>0&&+read(k)<el.duration-1)el.currentTime=+read(k)}
 el.onerror=()=>flash('Audio unavailable. Open the transcript below.')
 el.onplay=()=>{window.speechSynthesis?.cancel();all('audio').forEach(a=>{if(a!==el)a.pause()})}
}
let deck=[],points=0,clock=0
function game(){
 clearInterval(tick)
 $('#game').innerHTML='<small>One-to-one · 60 seconds</small><h3>Say it another way</h3><p>Your teacher guesses. Tap “Guessed” or “Pass” after each turn.</p>'+action('play','Start round','gold btn')+'<p>Best round · '+E(read('score:'+U,'0'))+'</p>'
}
function run(){
 const u=units[U-1]
 deck=[...new Set([...u.studio.terms,...(u.words||[])])].sort(()=>Math.random()-.5)
 points=0;clock=Date.now()+60000;card()
 tick=setInterval(()=>{const left=Math.ceil((clock-Date.now())/1000);if(left<=0)finish();else if($('#time'))$('#time').textContent=left},200)
}
function card(){
 if(!deck.length||Date.now()>=clock)return finish()
 $('#game').innerHTML='<small><span id="time">'+Math.ceil((clock-Date.now())/1000)+'</span>s · '+points+' guessed</small><h2>'+E(deck[0])+'</h2><div class="tools">'+action('guess','Guessed','gold btn')+action('pass','Pass')+action('finish','End')+'</div>'
}
function finish(){
 clearInterval(tick);save('score:'+U,Math.max(points,+read('score:'+U)||0));game();flash(points+(points===1?" expression":" expressions")+" guessed")
}
function schedule(){
 const due=+read('due:'+U),r=+read('round:'+U)||0
 $('#schedule').innerHTML=(due?'<p>Review '+r+' · '+new Date(due).toLocaleDateString('en-GB')+'</p>':'')+action('due','Review in '+[1,3,7,14][Math.min(3,r)]+' day'+(r?'s':''),'btn')+' '+action('again','Practise tomorrow')
}
function speak(a){
 const s=units[U-1].studio
 const fallback=()=>{$('#script')?.setAttribute('open','');flash('Voice unavailable. Read the text with your teacher.')}
 if(!window.speechSynthesis)return fallback()
 speechSynthesis.cancel()
 const utt=new SpeechSynthesisUtterance(a==='line'?s.line.replaceAll('/ ', ', ').toLowerCase():s.voice)
 utt.lang='en-GB';utt.rate=a==='slow'?.8:B1?.9:1
 const voices=speechSynthesis.getVoices(),v=voices.find(v=>v.lang.replace('_','-')==='en-GB')||voices.find(v=>v.lang.startsWith('en'))
 if(v)utt.voice=v
 utt.onerror=e=>{if(!['canceled','interrupted'].includes(e.error))fallback()};speechSynthesis.speak(utt)
}
function release(){
 if(recording?.state==='recording')recording.stop()
 stream?.getTracks().forEach(t=>t.stop());if(recordURL)URL.revokeObjectURL(recordURL)
}
async function record(){
 if(recording?.state==='recording'||!$('#take'))return
 const now=session
 try{
 $('#take').textContent='Waiting for microphone access…'
 const s=await navigator.mediaDevices.getUserMedia({audio:true})
 if(now!==session||recording?.state==='recording'){s.getTracks().forEach(t=>t.stop());return}
 stream=s
 const chunks=[],rec=new MediaRecorder(s);recording=rec
 rec.ondataavailable=e=>chunks.push(e.data)
 rec.onstop=()=>{
  s.getTracks().forEach(t=>t.stop())
  if(session!==now)return
  if(recordURL)URL.revokeObjectURL(recordURL)
  recordURL=URL.createObjectURL(new Blob(chunks,{type:rec.mimeType}))
  $('#take').innerHTML='<audio controls src="'+recordURL+'"></audio><a download="Royal-'+upper+'-'+U+'.'+(rec.mimeType.includes('mp4')?'m4a':'webm')+'" href="'+recordURL+'">Download recording ↓</a>'
 }
 rec.start();$('#take').textContent='Recording…';setTimeout(()=>{if(rec.state==='recording')rec.stop()},120000)
 }catch{stream?.getTracks().forEach(t=>t.stop());if($('#take'))$('#take').textContent='Microphone unavailable.';flash('Microphone unavailable. Practise aloud with your teacher.')}
}
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]')?.dataset.act,h=location.hash
 if(!a)return
 if(['stay','mark','next','star'].includes(a)&&valid.has(h)){save('bookmark:'+U,h);save('last',h);$('.return')?.remove()}
 if(['next','mark'].includes(a)&&known(h)){
  save('done:'+h,a==='next'||!done(h)?'1':'0')
  if(a==='next')location.hash=$('.forward').hash
  else {meters();e.target.textContent=done(h)?'✓ Completed · Undo':'Mark complete';$('[data-act="next"]').textContent=done(h)?'Continue →':'Complete & continue →';if(P&&innerWidth>=760)$('#pages').selectedOptions[0].textContent=(done(h)?'✓ ':'')+pad(P)+' · '+units[U-1].pages[P-1].title}
 }
 if(a==='star'){const k='star:'+U+'-'+P;save(k,read(k)==='1'?'0':'1');e.target.textContent=read(k)==='1'?'★ Saved':'☆ Save page'}
 if(a==='export')backup()
 if(a==='import')$('#import').click()
 if(a==='print')window.print()
 if(a==='classfile'){
 const rows=[upper+' · Unit '+U+' · '+(P?'Lesson '+P:'Studio'),$('article h1').textContent]
 all('article [name]').forEach(el=>{
 if(['radio','checkbox'].includes(el.type)&&!el.checked||!el.value.trim())return
 const item=el.closest('.question,.card,.prompt,.exercise')
 const q=item?.querySelector('strong,.prompt')?.textContent||item?.firstChild?.textContent||el.name
 const txt=el.type==='radio'||el.type==='checkbox'?el.parentElement.innerText:el.value
 rows.push(q.trim()+'\n'+txt.trim())
 })
 download('Unit '+U+' - '+(P||'Studio')+'.txt',rows.join('\n\n'),'text/plain')
 }
 if(a==='book')location.hash='#book'
 if(a==='due'||a==='again'){
  const r=a==='again'?0:Math.min(3,+read('round:'+U)||0)
  save('due:'+U,Date.now()+[1,3,7,14][r]*86400000);save('round:'+U,r+1);schedule()
 }
 if(a==='play')run()
 if(a==='guess'||a==='pass'){if(a==='guess'&&Date.now()<clock)points++;deck.shift();card()}
 if(a==='finish')finish()
 if(['line','speak','slow'].includes(a))speak(a)
 if(a==='stop')window.speechSynthesis?.cancel()
 if(a==='record')record()
 if(a==='end'){if(recording?.state==='recording')recording.stop();else if(!$('#take audio')){session++;$('#take').textContent='Recording stopped.'}}
})
$('#import').onchange=async e=>{
 const f=e.target.files?.[0];e.target.value=''
 if(!f)return
 try{if(f.size>50000000)throw Error();const changes=merge(JSON.parse(await f.text()));render();flash(changes+' new entries imported. Existing work kept.')}
 catch{flash('Select a Royal English '+upper+' backup file.')}
}
app.addEventListener('change',e=>{
 if(e.target.id==='units')location.hash=unitURL(e.target.value)
 if(e.target.id==='pages')location.hash=e.target.value==='studio'?labs(U):lesson(U,e.target.value)
})
let index
function search(){
 if(!index)index=units.flatMap((unit,i)=>[...unit.pages.map((p,j)=>[lesson(i+1,j+1),pad(i+1)+' · '+pad(j+1)+' · '+p.title,(p.title+' '+p.body.replace(/<[^>]+>/g,' ')).toLowerCase()]),[labs(i+1),'Studio · '+unit.studio.title,Object.values(unit.studio).join(' ').toLowerCase()]])
 const q=$('#search').value.toLowerCase().trim()
 $('#results').innerHTML=q.length<2?'Search across '+count+' lessons and '+total+' studios.':index.filter(x=>x[2].includes(q)).slice(0,60).map(x=>btn(x[0],E(x[1]),'listing')).join('')||'No matches. Try a shorter phrase.'
}
$('#find').onclick=()=>{$('dialog').showModal();$('#search').focus();search()}
$('#search').oninput=search
$('#close').onclick=()=>$('dialog').close()
$('#results').onclick=e=>{if(e.target.closest('a'))$('dialog').close()}
$('#skip').onclick=e=>{e.preventDefault();app.focus()}
document.addEventListener('keydown',e=>{if(e.key==='/'&&!e.target.matches('input,textarea,select')){e.preventDefault();$('#find').click()}})
window.addEventListener('hashchange',render)
window.addEventListener('pagehide',()=>{session++;release();window.speechSynthesis?.cancel()})
initStore().then(()=>{
 if(!location.hash&&last())history.replaceState(null,'',last())
 render()
})
