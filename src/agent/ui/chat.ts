import { LOGO, page } from "./page.js";

const STYLE = `
.shell{height:100dvh;max-width:720px;margin:0 auto;display:flex;flex-direction:column;background:var(--card);border-inline:1px solid var(--line)}
.top{display:flex;align-items:center;gap:8px;padding:10px 16px;padding-top:calc(10px + env(safe-area-inset-top));border-bottom:1px solid var(--line)}.top .brand{flex:1}
#start{padding:32px 20px;overflow:auto}#start form{display:grid;gap:12px}
#chat{flex:1;min-height:0;display:flex;flex-direction:column}#log{flex:1}
.ask{display:flex;gap:8px;overflow-x:auto;padding:4px 16px 8px;scrollbar-width:none}.ask button{flex:none;font-size:14px}
#msgForm{padding:8px 16px calc(12px + env(safe-area-inset-bottom));border-top:1px solid var(--line)}
`;

const BODY = `<div class="shell">
<header class="top"><div class="brand">${LOGO}<span>Beacon Support</span></div><button class="plain" id="newChat" hidden>New chat</button><a class="btn plain" href="/admin">Staff</a></header>
<main id="start" class="stack"><div class="stack" style="gap:6px"><h1>How can we help?</h1><p class="muted">Ask about an order, shipping or returns, book a call, or talk to a person.</p></div>
<form id="startForm"><label>Your email<input id="email" type="email" name="email" autocomplete="email" required value="ada@example.com"></label><button class="primary">Start chat</button><p class="err" id="startErr" role="alert"></p>
<p class="muted">Demo customers: ada@example.com and grace@example.com.</p></form></main>
<main id="chat" hidden><h1 class="sr">Chat</h1><div class="log" id="log" role="log" aria-live="polite" tabindex="0" aria-label="Conversation"></div>
<div class="ask" id="ask"></div>
<form id="msgForm" class="row"><input id="text" name="message" autocomplete="off" enterkeyhint="send" required maxlength="2000" aria-label="Your message" placeholder="Type your question"><button class="primary" id="sendBtn">Send</button></form></main></div>`;

const SCRIPT = `
const ASK=['How long do I have to return an item?','Where is order BX-1042?','Open a ticket: my parcel arrived damaged','Call me back Tuesday at 10:00','I want to talk to a person'];
const TOOLS={lookup_order:'Checked the order',open_ticket:'Opened a ticket',book_callback:'Checked the calendar',handoff:'Told the team'};
let cid=null,busy=false,timer=null;const seen=new Set();
function bubble(m){const mine=m.role==='customer';const d=el('div',{class:'msg'+(mine?' mine':'')+(m.role==='agent'?' person':'')});
 if(!mine)d.append(el('span',{class:'sr'},m.role==='agent'?'Support person: ':'Beacon: '));d.append(m.body);
 const notes=[];if(TOOLS[m.tool])notes.push(TOOLS[m.tool]);if((m.sources||[]).length)notes.push('From: '+m.sources.map(s=>s.replaceAll('-',' ')).join(', '));
 if(m.role==='agent')notes.push('From our team');if(notes.length)d.append(el('span',{class:'src'},notes.join(' · ')));return d}
function add(m){if(seen.has(m.id))return;seen.add(m.id);$('log').append(bubble(m));atEnd($('log'))}
function open(id){cid=id;sessionStorage.setItem('beacon-chat',id);$('start').hidden=true;$('chat').hidden=false;$('newChat').hidden=false;$('text').focus();clearInterval(timer);timer=setInterval(poll,3000)}
function reset(){cid=null;clearInterval(timer);sessionStorage.removeItem('beacon-chat');seen.clear();$('log').replaceChildren();$('chat').hidden=true;$('newChat').hidden=true;$('start').hidden=false;$('email').focus()}
async function poll(){if(!cid||busy||document.hidden)return;const at=cid;try{const j=await send('GET','/api/conversations/'+at+'/messages');if(!busy&&at===cid)j.messages.forEach(add)}catch(x){if(x.status===404)reset()}}
async function say(text){if(busy)return;busy=true;$('sendBtn').disabled=true;
 const mine=bubble({role:'customer',body:text});mine.classList.add('pending');const typing=el('div',{class:'msg typing'},'Beacon is looking');$('log').append(mine,typing);atEnd($('log'));
 try{const j=await send('POST','/api/conversations/'+cid+'/messages',{text});seen.add(j.sent.id);mine.classList.remove('pending');typing.remove();if(j.reply)add(j.reply)}
 catch(x){typing.remove();mine.remove();$('text').value=text;toast('Not sent: '+x.message)}
 finally{busy=false;$('sendBtn').disabled=false;$('text').focus()}}
for(const q of ASK)$('ask').append(el('button',{type:'button',onclick:()=>say(q)},q));
$('newChat').onclick=reset;
$('startForm').onsubmit=async(e)=>{e.preventDefault();const b=e.submitter;b.disabled=true;$('startErr').textContent='';
 try{open((await send('POST','/api/conversations',{email:$('email').value})).id)}catch(x){$('startErr').textContent=x.message}finally{b.disabled=false}};
$('msgForm').onsubmit=(e)=>{e.preventDefault();const text=$('text').value.trim();if(!text||busy)return;$('text').value='';say(text)};
const last=sessionStorage.getItem('beacon-chat');if(last){open(last);poll()}
`;

export const chatPage = (): string => page("Beacon Support", STYLE, BODY, SCRIPT);
