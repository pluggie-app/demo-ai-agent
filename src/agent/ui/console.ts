import { LOGO, page } from "./page.js";

const STYLE = `
.gate{min-height:100dvh;display:grid;place-items:center;padding:20px}.gate .card{width:min(400px,100%);padding:26px}
#app{display:grid;grid-template-columns:212px 1fr;height:100dvh}
.side{border-right:1px solid var(--line);background:var(--card);padding:18px 12px;display:flex;flex-direction:column;gap:18px}.side .brand{padding:0 8px}
#nav{display:grid;gap:2px}#nav a{display:flex;align-items:center;min-height:44px;padding:0 12px;border-radius:10px;text-decoration:none;color:var(--ink)}#nav a:hover{background:var(--bg)}#nav a[aria-current]{background:var(--soft);color:var(--acc);font-weight:600}
.who{margin-top:auto;padding:0 8px;overflow-wrap:anywhere}
#view{overflow:auto;padding:26px clamp(16px,3vw,40px) 40px}#view>*{max-width:1040px}
.head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px;flex-wrap:wrap}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}.stat b{display:block;font-size:30px;line-height:1.15;font-variant-numeric:tabular-nums}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:16px;align-items:start}
.bar{display:grid;grid-template-columns:130px 1fr 40px;gap:10px;align-items:center;font-size:14px}.bar i{height:8px;border-radius:4px;background:var(--acc);min-width:3px}.bar b{text-align:right;font-variant-numeric:tabular-nums}
.note{padding:10px 0;border-top:1px solid var(--line)}.note:first-of-type{border:0}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:var(--r);overflow:hidden}
th{font-size:13px;color:var(--mut);font-weight:600}th,td{text-align:left;padding:10px 14px;border-bottom:1px solid var(--line);overflow-wrap:anywhere}tr:last-child td{border-bottom:0}td select{width:auto}
.tag{font-size:13px;font-weight:600;color:var(--mut)}.tag.hot{color:var(--acc)}
.thread{display:flex;flex-direction:column;height:calc(100dvh - 60px)}.thread .log{flex:1;background:var(--card);border:1px solid var(--line);border-radius:var(--r);margin-bottom:12px}
.form{max-width:640px}
@media (max-width:760px){
#app{display:flex;flex-direction:column}.side{display:contents}
.side .brand{order:0;padding:calc(10px + env(safe-area-inset-top)) 16px 10px;background:var(--card);border-bottom:1px solid var(--line)}.who{display:none}#view{order:1;flex:1;padding:18px 16px 24px}
#nav{order:2;display:flex;background:var(--card);border-top:1px solid var(--line);padding:4px 4px calc(4px + env(safe-area-inset-bottom))}#nav a{flex:1;justify-content:center;padding:0;font-size:13px}
.thread{height:100%}.stats{grid-template-columns:1fr 1fr}
table,tbody,tr,td{display:block}thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}table{border:0;background:none;overflow:visible;border-radius:0}
tr{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:8px 14px;margin-bottom:10px}td{border:0;padding:5px 0;display:grid;grid-template-columns:96px 1fr;gap:8px;align-items:center}td::before{content:attr(data-label);color:var(--mut);font-size:13px}
#toast{bottom:calc(72px + env(safe-area-inset-bottom))}}
`;

const BODY = `<main class="gate" id="gate" hidden><div class="card stack"><div class="brand">${LOGO}<span>Beacon Support</span></div>
<form id="signIn" class="stack" hidden><h1>Sign in</h1><label>Email<input id="siEmail" type="email" name="username" autocomplete="username" required></label><label>Password<input id="siPass" type="password" name="password" autocomplete="current-password" required></label><p class="err" role="alert"></p><button class="primary">Sign in</button><p class="muted">Staff join by invitation. Ask a teammate to invite you.</p></form>
<form id="accept" class="stack" hidden><div class="stack" style="gap:6px"><h1>Set your password</h1><p class="muted">You have been invited to the Beacon Support team.</p></div><label>New password<input id="acPass" type="password" name="new-password" autocomplete="new-password" minlength="12" required aria-describedby="acHint"><span class="muted" id="acHint">At least 12 characters.</span></label><p class="err" role="alert"></p><button class="primary">Join the team</button></form>
<a href="/">Customer chat</a></div></main>
<div id="app" hidden><div class="side"><div class="brand">${LOGO}<span style="flex:1">Beacon</span></div><nav id="nav" aria-label="Console"></nav><div class="who stack" style="gap:6px"><span class="muted" id="me"></span><a href="/">Customer chat</a></div></div><main id="view" tabindex="-1"></main></div>`;

const SCRIPT = `
const PAGES={overview:['Overview',Overview],chats:['Chats',Chats],tickets:['Tickets',Tickets],calls:['Calls',Calls],articles:['Articles',Articles],team:['Team',Team]};
let me=null,timer=null,refreshing=null,run=0;
function refresh(){refreshing??=send('POST','/api/staff/refresh').finally(()=>{refreshing=null});return refreshing}
async function api(method,path,body){const go=()=>send(method,'/api/admin/'+path,body);
 try{return await go()}catch(x){if(x.status!==401)throw x}
 try{await refresh()}catch(x){if(x.status===401)gate('signIn');throw x}return go()}
function gate(form){me=null;run++;clearInterval(timer);$('app').hidden=true;$('gate').hidden=false;for(const id of ['signIn','accept'])$(id).hidden=id!==form;$(form).querySelector('input').focus()}
function enter(person){me=person;$('me').textContent=me.name;$('gate').hidden=true;$('app').hidden=false;show()}
function wire(id,call){const f=$(id),err=f.querySelector('.err'),b=f.querySelector('.primary');f.onsubmit=async(e)=>{e.preventDefault();err.textContent='';b.disabled=true;try{enter((await call()).person);f.reset()}catch(x){err.textContent=x.message}finally{b.disabled=false}}}
const when=(iso)=>iso?new Date(iso).toLocaleString('en-GB',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'UTC'}):'';
const head=(title,...extra)=>el('div',{class:'head'},el('h1',{},title),...extra);
const empty=(text)=>el('p',{class:'card muted'},text);
function table(cols,rows){return el('table',{role:'table'},el('thead',{role:'rowgroup'},el('tr',{role:'row'},...cols.map(c=>el('th',{scope:'col',role:'columnheader'},c||el('span',{class:'sr'},'Action'))))),el('tbody',{role:'rowgroup'},...rows.map(r=>el('tr',{role:'row'},...r.map((v,i)=>el('td',{role:'cell','data-label':cols[i]},el('span',{},v)))))))}
function optimistic(apply,request,rollback){apply();return request().catch(x=>{rollback();toast(x.message)})}
async function show(){if(!me)return;clearInterval(timer);const mine=++run;const [name,id]=(location.hash.slice(2)||'overview').split('/');const key=PAGES[name]?name:'overview';
 $('nav').replaceChildren(...Object.entries(PAGES).map(([k,[label]])=>el('a',{href:'#/'+k,'aria-current':k===key?'page':null},label)));
 document.title=PAGES[key][0]+' · Beacon';$('view').replaceChildren(head(PAGES[key][0]),el('p',{class:'muted',role:'status'},'Loading…'));
 let nodes;try{nodes=await PAGES[key][1](id)}catch(x){nodes=[head(PAGES[key][0]),el('p',{class:'err',role:'alert'},x.message),el('button',{onclick:show},'Try again')]}
 if(mine!==run)return;$('view').replaceChildren(...nodes);const log=$('view').querySelector('.log');if(log)atEnd(log)}
const stat=(label,value)=>el('div',{class:'card stat'},el('b',{},String(value)),el('span',{class:'muted'},label));
const sum=(o)=>Object.values(o).reduce((a,b)=>a+b,0);
const TOOLS={lookup_order:'Order lookup',open_ticket:'Ticket',book_callback:'Callback',handoff:'Handoff'};
async function Overview(){const [s,inbox]=await Promise.all([api('GET','stats'),api('GET','inbox')]);
 const tools=Object.entries(s.tools).filter(([k])=>TOOLS[k]).sort((a,b)=>b[1]-a[1]),max=Math.max(1,...tools.map(t=>t[1]));
 return [head('Overview',el('button',{class:'plain',onclick:signOut},'Sign out')),el('div',{class:'stack'},el('div',{class:'stats'},stat('Conversations',sum(s.conversations)),stat('Solved without a person',Math.round(s.selfServeRate*100)+'%'),stat('With a person',s.conversations.handoff||0),stat('Open tickets',s.tickets.open||0)),
 el('div',{class:'cols'},el('section',{class:'card stack'},el('h2',{},'What Beacon did'),...(tools.length?tools.map(([k,v])=>{const i=el('i');i.style.width=(v/max*100)+'%';return el('div',{class:'bar'},el('span',{},TOOLS[k]),i,el('b',{},String(v)))}):[el('p',{class:'muted'},'Nothing yet.')])),
 el('section',{class:'card'},el('h2',{},'Alerts'),...(inbox.items.length?inbox.items.slice(0,6).map(n=>el('div',{class:'note'},el('div',{},n.title),el('div',{class:'muted'},n.body))):[el('p',{class:'muted'},'Handoffs and new tickets show up here.')]))))]}
const STATE={open:'With Beacon',handoff:'Needs a person',closed:'Closed'};
const state=(c)=>el('span',{class:'tag'+(c.status==='handoff'&&!c.assignedTo?' hot':'')},c.assignedTo?'With '+c.assignedTo:STATE[c.status]);
async function Chats(id){const {items}=await api('GET','conversations');if(id)return Thread(items.find(c=>c.id===id)||{id,customerEmail:'Conversation',status:'open',assignedTo:''});
 if(!items.length)return [head('Chats'),empty('No conversations yet.')];
 return [head('Chats'),table(['Customer','Status','Last message',''],items.map(c=>[c.customerEmail,state(c),c.lastMessage||'No messages',el('a',{class:'btn',href:'#/chats/'+c.id,'aria-label':'Open chat with '+c.customerEmail},'Open')]))]}
async function Thread(c){const log=el('div',{class:'log',role:'log','aria-live':'polite',tabindex:'0','aria-label':'Messages'}),seen=new Set();let busy=false;
 const bubble=(m)=>el('div',{class:'msg'+(m.role==='agent'?' mine':'')},el('span',{class:'sr'},({customer:'Customer: ',bot:'Beacon: ',agent:'Team: '})[m.role]),m.body,m.role==='bot'?el('span',{class:'src'},'Beacon'):null);
 const load=async()=>{const j=await api('GET','conversations/'+c.id+'/messages');if(busy)return;for(const m of j.messages)if(!seen.has(m.id)){seen.add(m.id);log.append(bubble(m));atEnd(log)}};
 await load();const mine=run;timer=setInterval(()=>{if(mine===run&&!busy&&!document.hidden)load().catch(()=>{})},4000);
 const text=el('input',{required:true,maxlength:2000,autocomplete:'off',enterkeyhint:'send','aria-label':'Reply',placeholder:'Reply as '+me.name}),b=el('button',{class:'primary'},'Reply');
 const status=el('span',{},state(c));
 const f=el('form',{class:'row',onsubmit:async(e)=>{e.preventDefault();const body=text.value.trim();if(!body||busy)return;busy=true;b.disabled=true;text.value='';const d=bubble({role:'agent',body});d.classList.add('pending');log.append(d);atEnd(log);
  try{const r=await api('POST','conversations/'+c.id+'/reply',{text:body});seen.add(r.id);d.classList.remove('pending');status.replaceChildren(state({...c,assignedTo:me.name}))}catch(x){d.remove();text.value=body;toast('Not sent: '+x.message)}finally{busy=false;b.disabled=false;text.focus()}}},text,b);
 return [el('div',{class:'thread'},el('div',{class:'head'},el('div',{},el('h1',{},c.customerEmail),status),el('a',{class:'btn plain',href:'#/chats'},'All chats')),log,f)]}
async function Tickets(){const {items}=await api('GET','tickets');if(!items.length)return [head('Tickets'),empty('No tickets yet.')];
 return [head('Tickets'),table(['Ticket','Subject','Customer','Status'],items.map(t=>{const s=el('select',{'aria-label':'Status of '+t.subject},...['open','pending','resolved'].map(v=>el('option',{value:v,selected:v===t.status},v[0].toUpperCase()+v.slice(1))));let was=t.status;
  s.onchange=()=>{const to=s.value,from=was;optimistic(()=>{was=to},()=>api('POST','tickets/'+t.id+'/status',{status:to}),()=>{was=from;s.value=from})};return [t.id.slice(0,8),t.subject,t.customerEmail,s]}))]}
async function Calls(){const {items}=await api('GET','callbacks');const next=items.filter(b=>new Date(b.start)>new Date());
 return [head('Calls'),next.length?table(['When (UTC)','Customer'],next.map(b=>[when(b.start),b.customerEmail])):empty('No calls booked. Customers can book Monday to Friday, 09:00 to 17:00 UTC.')]}
async function Articles(id){if(id==='new')return ArticleForm();const {items}=await api('GET','kb');
 const re=el('button',{onclick:async()=>{re.disabled=true;try{const r=await api('POST','reindex');toast('Search index rebuilt: '+r.indexed+' articles')}catch(x){toast(x.message)}finally{re.disabled=false}}},'Rebuild index');
 return [head('Articles',el('div',{class:'row'},re,el('a',{class:'btn primary',href:'#/articles/new'},'Add article'))),el('p',{class:'muted',style:'margin-bottom:14px'},'Beacon answers from these. The index also rebuilds every night at 03:00 UTC.'),items.length?table(['Title','Category'],items.map(a=>[a.title,a.category])):empty('No articles yet.')]}
function ArticleForm(){const title=el('input',{required:true,maxlength:200}),cat=el('select',{},...['orders','shipping','returns','account','billing'].map(c=>el('option',{value:c},c[0].toUpperCase()+c.slice(1)))),body=el('textarea',{rows:9,required:true}),b=el('button',{class:'primary'},'Save article'),err=el('p',{class:'err',role:'alert'});
 return [head('Add article',el('a',{class:'btn plain',href:'#/articles'},'All articles')),el('form',{class:'card stack form',onsubmit:async(e)=>{e.preventDefault();b.disabled=true;err.textContent='';try{await api('POST','kb',{title:title.value,category:cat.value,body:body.value,filename:''});toast('Saved. Beacon can answer from it now.');location.hash='#/articles'}catch(x){err.textContent=x.message;b.disabled=false}}},el('label',{},'Title',title),el('label',{},'Category',cat),el('label',{},'Text',body),err,b)]}
async function Team(id){if(id==='new')return InviteForm();const {items}=await api('GET','team');
 return [head('Team',el('a',{class:'btn primary',href:'#/team/new'},'Invite')),table(['Name','Email','Status',''],items.map(p=>{const tag=el('span',{class:'tag'}),b=el('button',{type:'button'});const draw=()=>{tag.textContent=p.status==='disabled'?'Suspended':p.joined?'Active':'Invited';b.textContent=p.status==='disabled'?'Let back in':'Suspend';b.setAttribute('aria-label',b.textContent+' '+p.name)};draw();
  b.onclick=()=>{const from=p.status,to=from==='active'?'disabled':'active';optimistic(()=>{p.status=to;draw()},()=>api('POST','team/'+p.id+'/status',{status:to}),()=>{p.status=from;draw()})};return [p.name,p.email,tag,p.id===me.id?'You':b]}))]}
function InviteForm(){const name=el('input',{required:true,maxlength:200,autocomplete:'off'}),email=el('input',{type:'email',required:true,autocomplete:'off'}),b=el('button',{class:'primary'},'Send invitation'),err=el('p',{class:'err',role:'alert'});
 const f=el('form',{class:'card stack form',onsubmit:async(e)=>{e.preventDefault();b.disabled=true;err.textContent='';try{const r=await api('POST','team',{name:name.value,email:email.value});if(r.emailed){toast('Invitation sent to '+email.value);location.hash='#/team';return}
  const link=el('input',{readonly:true,value:r.link,'aria-label':'Invitation link',onfocus:()=>link.select()});f.replaceChildren(el('p',{},'No mail service is set up here. Give '+name.value+' this link; it works once, for 7 days.'),link,el('button',{type:'button',class:'primary',onclick:async()=>{await navigator.clipboard.writeText(r.link);toast('Link copied')}},'Copy link'))}catch(x){err.textContent=x.message;b.disabled=false}}},el('label',{},'Name',name),el('label',{},'Email',email),err,b);
 return [head('Invite a teammate',el('a',{class:'btn plain',href:'#/team'},'All team')),f]}
async function signOut(){try{await send('POST','/api/staff/sign-out');gate('signIn')}catch(x){toast(x.message)}}
addEventListener('hashchange',show);
const invite=new URLSearchParams(location.search).get('invite');
wire('signIn',()=>send('POST','/api/staff/sign-in',{email:$('siEmail').value,password:$('siPass').value}));
wire('accept',()=>send('POST','/api/staff/accept',{token:invite,password:$('acPass').value}));
if(invite){history.replaceState(null,'','/admin');gate('accept')}else api('GET','me').then(enter).catch(x=>{gate('signIn');if(x.status!==401)toast(x.message)});
`;

export const consolePage = (): string => page("Beacon console", STYLE, BODY, SCRIPT);
