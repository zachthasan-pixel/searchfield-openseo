const $=(s,r=document)=>r.querySelector(s);
const PAGES=[["Home","index.html","Studio start"],["Workspace overview","workspace.html","See performance"],["Weekly shortlist","weekly-shortlist.html","Choose this week's work"],["Revision tracker","revision-tracker.html","Measure an edit"],["Keyword explorer","keyword-explorer.html","Find promising queries"],["Rank tracking","rank-tracking.html","Compare two exports"],["Page audit","page-audit.html","Check on-page signals"],["Saved brief","saved-brief.html","Edit an assignment"],["Search Console","search-console.html","Pages losing clicks"],["Getting started","field-guide.html","Watch the walkthrough"],["Agent setup","agent-setup.html","Connect an MCP client"],["Self-hosting","self-host.html","Run it on your server"]];
// scroll reveal
const io="IntersectionObserver"in window?new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add("in");io.unobserve(e.target)}}),{threshold:.12}):null;
document.querySelectorAll(".reveal").forEach(el=>io?io.observe(el):el.classList.add("in"));
// reading progress + back to top
const bar=document.createElement("div");bar.id="progress";bar.setAttribute("aria-hidden","true");
const top=document.createElement("button");top.id="totop";top.type="button";top.setAttribute("aria-label","Back to top");top.textContent="↑";
document.body.append(bar,top);
const onScroll=()=>{const h=document.documentElement,max=h.scrollHeight-h.clientHeight;bar.style.width=(max>0?h.scrollTop/max*100:0)+"%";top.classList.toggle("show",h.scrollTop>600)};
addEventListener("scroll",onScroll,{passive:true});onScroll();
top.addEventListener("click",()=>scrollTo({top:0}));
// command palette (Ctrl/Cmd+K or "/")
const dlg=document.createElement("dialog");dlg.id="cmdk";dlg.setAttribute("aria-label","Jump to a page");
dlg.innerHTML='<input type="text" role="combobox" aria-expanded="true" aria-controls="cmdk-list" placeholder="Jump to a page…" autocomplete="off" spellcheck="false" aria-label="Search pages"><ul id="cmdk-list" role="listbox"></ul>';
document.body.append(dlg);
const inp=$("input",dlg),list=$("ul",dlg);let sel=0,shown=[];
function render(){const q=inp.value.trim().toLowerCase();shown=PAGES.filter(p=>!q||(p[0]+" "+p[2]).toLowerCase().includes(q));sel=Math.min(sel,Math.max(0,shown.length-1));
list.innerHTML=shown.length?shown.map((p,i)=>`<li role="option" class="${i===sel?"on":""}" aria-selected="${i===sel}"><a href="./${p[1]}">${p[0]}<small>${p[2]}</small></a></li>`).join(""):'<li class="none">No matching page</li>'}
function open(){inp.value="";sel=0;render();dlg.showModal();inp.focus()}
inp.addEventListener("input",()=>{sel=0;render()});
inp.addEventListener("keydown",e=>{if(e.key==="ArrowDown"){sel=Math.min(sel+1,shown.length-1);render();e.preventDefault()}else if(e.key==="ArrowUp"){sel=Math.max(sel-1,0);render();e.preventDefault()}else if(e.key==="Enter"&&shown[sel]){location.href="./"+shown[sel][1]}});
dlg.addEventListener("click",e=>{if(e.target===dlg)dlg.close()});
addEventListener("keydown",e=>{const t=e.target,typing=t&&(/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)||t.isContentEditable);
if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();dlg.open?dlg.close():open()}
else if(e.key==="/"&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!typing&&!dlg.open){e.preventDefault();open()}});
const end=$(".mast-end");if(end){const b=document.createElement("button");b.className="cmdk-hint";b.type="button";b.innerHTML='Jump to… <kbd>⌘K</kbd>';b.addEventListener("click",open);end.prepend(b)}
