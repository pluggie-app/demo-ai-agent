const STYLE = `
:root{color-scheme:light dark;--ink:#172033;--mut:#5a657a;--line:#e1e5ec;--acc:#0b6e69;--acc-ink:#fff;--soft:#e3f2f0;--bg:#f5f6f9;--card:#fff;--them:#edf0f5;--person:#fdf0cf;--bad:#b3261e;--r:12px}
@media (prefers-color-scheme:dark){:root{--ink:#e9ecf3;--mut:#a2acc0;--line:#2c3446;--acc:#5cc8bf;--acc-ink:#06211f;--soft:#173532;--bg:#10141d;--card:#181e2a;--them:#242c3c;--person:#4a3b12;--bad:#ff9a91}}
*{box-sizing:border-box}[hidden]{display:none!important}
html,body{height:100%}body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:var(--bg)}
h1,h2,h3,p{margin:0}h1{font-size:22px;letter-spacing:-.01em;line-height:1.25;text-wrap:balance}h2{font-size:16px}
a{color:var(--acc)}.muted{color:var(--mut);font-size:14px}.err{color:var(--bad);font-size:14px}.err:empty{display:none}
button,input,textarea,select{font:inherit;color:inherit}
button,.btn{min-height:44px;border-radius:10px;border:1px solid var(--line);background:var(--card);padding:8px 14px;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;gap:8px}
button:hover,.btn:hover{border-color:var(--acc)}button:active,.btn:active{transform:translateY(1px)}
.primary{background:var(--acc);border-color:var(--acc);color:var(--acc-ink);font-weight:600}.plain{border-color:transparent;background:none;color:var(--acc);padding-inline:8px}
button[disabled]{opacity:.55;cursor:default}
:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
input,textarea,select{min-height:44px;width:100%;border:1px solid var(--line);border-radius:10px;background:var(--card);padding:9px 12px}
label{font-size:14px;font-weight:600;display:grid;gap:6px}label .muted{font-weight:400}
.stack{display:grid;gap:16px}.row{display:flex;gap:8px;align-items:center}.row>input{flex:1;min-width:0}.between{justify-content:space-between}
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:18px}
.brand{display:flex;align-items:center;gap:10px;font-weight:700}.brand svg{width:26px;height:26px;color:var(--acc);flex:none}
.log{overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:10px;padding:16px}
.msg{max-width:min(82%,560px);padding:10px 14px;border-radius:16px;white-space:pre-wrap;overflow-wrap:anywhere;align-self:flex-start;background:var(--them);border-bottom-left-radius:4px}
.msg.mine{align-self:flex-end;background:var(--acc);color:var(--acc-ink);border-radius:16px 16px 4px 16px}.msg.person{background:var(--person)}
.msg.pending{opacity:.65}.msg.failed{outline:2px solid var(--bad)}
.src{display:block;margin-top:6px;font-size:13px;color:var(--mut)}
.typing::after{content:"…";display:inline-block;animation:blink 1s infinite steps(2)}@keyframes blink{50%{opacity:.2}}
@media (prefers-reduced-motion:reduce){.typing::after{animation:none}}
#toast{position:fixed;left:50%;translate:-50%;bottom:calc(84px + env(safe-area-inset-bottom));background:var(--ink);color:var(--bg);padding:10px 16px;border-radius:10px;max-width:calc(100vw - 32px);z-index:9}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
`;

export const LOGO =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21 10 9h4l1 12zM10 9V6l2-2 2 2v3M7 21h10M3 6l3 1M3 11l3-1M21 6l-3 1M21 11l-3-1"/></svg>';

/** Shared by both pages. `el` only ever sets text, so stored content cannot inject markup. */
const CLIENT = `
const $=(id)=>document.getElementById(id);
const el=(tag,attrs={},...kids)=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(v===true)e.setAttribute(k,'');else if(v!==false&&v!=null)e.setAttribute(k,v)}e.append(...kids.filter(k=>k!=null));return e};
let toastTimer;function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{$('toast').hidden=true},5000)}
async function send(method,path,body){const r=await fetch(path,{method,headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined});const j=await r.json();if(!r.ok){const e=new Error(j.error||r.statusText);e.status=r.status;throw e}return j}
const atEnd=(log)=>{log.scrollTop=log.scrollHeight};
`;

export const page = (title: string, style: string, body: string, script: string): string =>
  `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content">
<title>${title}</title><link rel="icon" href="data:,"><style>${STYLE}${style}</style></head>
<body>${body}<div id="toast" role="status" hidden></div><script>${CLIENT}${script}</script></body></html>`;
