'use strict';
const $=s=>document.querySelector(s),app=$('#app'),dlg=$('#dialog'),portable=typeof leafBrowser!=="undefined";
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ico=(d,n=21)=>`<svg aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const plus=ico('M12 5v14M5 12h14'),right=ico('m9 6 6 6-6 6',17),back=ico('m15 6-6 6 6 6',18),logo=ico('M5 3h11a3 3 0 0 1 3 3v15H7a2 2 0 0 1-2-2V3ZM5 19a2 2 0 0 1 2-2h12M9 8h6m-6 4h3');
const bookIcon=ico('M12 6C9.5 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7.5-1-10 1Zm0 0v14');
const menuIcons=[bookIcon,ico('M8 6h13M8 12h13M8 18h13M3 6h.3M3 12h.3M3 18h.3'),ico('M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4z')];
const btn=(a,t,k='link')=>`<button type="button" class="${k}" data-a="${a}">${t}</button>`;
const line=(a,t,s='')=>btn(a,`<span>${t}${s?`<br><small>${s}</small>`:''}</span>${right}`,'line');
const tag=t=>`<span class="tag">${t}</span>`, rail=(v,n)=>`<div class="rail"><i style="width:${Math.min(100,100*v/Math.max(n,1))}%"></i></div>`;
let book=null,S={},ix=0,view='',homeList=[],timer,saveQueue=Promise.resolve(),quiz=[],q=0,miss=0,mode='all',answerShown=false,uploading=false,prior='overview',big=false;
function toast(t){clearTimeout(timer);$('#tip').textContent=t;timer=setTimeout(()=>$('#tip').textContent='',3500)}
function layout(v,html,go='home',label='课程',extra=''){
 if(!dlg.open)dlg.replaceChildren();
 view=v;const brand=`<span class="brand">${logo}一页课堂</span>`;
 app.innerHTML=`<header>${v==='home'?brand:btn(go,back+label)}<div class="actions">${extra}${['learn','home'].includes(v)?'':btn('font',big?'标准字':'大字','select')}</div></header><main>${html}</main>`;window.scrollTo(0,0)
}
function modal(title,html){dlg.innerHTML=`<div class="row"><h2>${title}</h2>${btn('close','关闭')}</div>${html}`;if(!dlg.open)dlg.showModal()}
const cur=()=>book.items[ix],total=()=>book.items.length,has=(key,id)=>S[key].includes(id);
function toggle(k,id,add=!has(k,id)){S[k]=S[k].filter(x=>x!==id);if(add)S[k].push(id)}
function group(where,render,open=true){let last=null,h='';book.items.forEach((x,i)=>{if(!where(x,i))return;if(last!==x.ch){if(last!==null)h+='</details>';h+=`<details class="group panel" ${open?'open':''}><summary>${esc(x.ch)}</summary>`;last=x.ch}h+=render(x,i)});return h?h+'</details>':'<p class="panel muted">没有符合条件的内容。</p>'}
function toc(){layout('toc',`<h1>目录</h1>`+group(()=>true,(x,i)=>line('learn:'+i,esc(x.title),'')),'learn','返回')}
const pretty=t=>esc(t).replace(/^([^\n：:]{1,19}[：:])/gm,'<b>$1</b>');
function note(x,i){return `<article class="note"><h3>${esc(x.title)}</h3>${x.code?`<pre class="code">${esc(x.body)}</pre>`:x.notes.map(s=>`<p>${pretty(s)}</p>`).join('')}${S.memo[x.id]?`<div class="memo">${esc(S.memo[x.id])}</div>`:''}<div class="row sourcebar"><span class="source">${esc(x.src)}</span>${btn('learn:'+i,'学习'+right)}</div></article>`}
function filterNotes(value){let t=value.trim().toLowerCase();$('#groups').innerHTML=group(x=>(mode==='all'||mode==='mark'&&x.marked||mode==='star'&&has('marks',x.id))&&[x.body,x.title,x.ch,S.memo[x.id]||''].join(' ').toLowerCase().includes(t),note)}
function notes(query=''){layout('notes',`<div class="row"><h1>全书笔记</h1>${btn('print','打印','sub')}</div><div class="sticky"><input id="query" type="search" placeholder="搜索笔记" value="${esc(query)}"><div class="actions pull">${[['all','全部'],['star','已收藏']].map(([v,t])=>btn('filter:'+v,t,'select '+(mode===v?'on':''))).join('')}${btn('fold','折叠','link end')}</div></div><div id="groups"></div><div class="noprint space">${btn('learn:'+ix,'学习','btn full')}</div>`,'learn','返回');filterNotes(query);$('#query').oninput=e=>filterNotes(e.target.value)}

function cards(wrong=false){quiz=[];q=0;miss=0;prior=wrong?'review':'learn';book.items.forEach((x,i)=>x.cards.forEach(([prompt,answer],j)=>{const id=x.id+':'+j;if(wrong?has('wrong',id):ix===i)quiz.push({id,prompt,answer,i})}));if(!quiz.length)return toast('目前没有待重练的题。');question()}
function question(){
 const c=quiz[q];if(!c){layout('end',`<section class="finish"><h1>自测完成</h1><p>${quiz.length} 题，错 ${miss} 题</p><div class="actions">${btn(prior,'返回','btn wide')}${miss?btn('retry','重练'):''}</div></section>`,prior,'返回');return}
 const x=book.items[c.i],j=Number(c.id.split(':').pop()),a=x.prepared?.questions?.[j];if(!a)return flashCard(c);
 layout('question',`<div class="row">${tag('自测')}<small>${q+1} / ${quiz.length}</small></div><div class="question">${esc(a.q)}</div><div class="choices">${a.choices.map((v,k)=>`<button type="button" data-answer="${k}">${esc(v)}</button>`).join('')}</div><div class="reply" aria-live="polite"></div>`,prior,'返回');
 const options=app.querySelectorAll('[data-answer]');options.forEach((el,k)=>el.onclick=()=>{options.forEach(o=>o.disabled=true);options[a.correct].classList.add('chosen');const ok=k===a.correct;if(!ok)miss++;toggle('wrong',c.id,!ok);persist();const r=app.querySelector('.reply');r.innerHTML=`<p><b>${ok?'正确。':'答案：'+esc(a.choices[a.correct])+'。'}</b>${esc(a.why)}</p><button id="another" class="btn full space">${q+1<quiz.length?'下一题':'完成'}</button>`;r.querySelector('button').onclick=()=>{q++;question()}})
}
function review(){layout('review',`<h1>错题与收藏</h1><section class="reviewblock"><h2>${S.wrong.length?S.wrong.length+' 道题等待重练':'暂时没有错题'}</h2>${S.wrong.length?btn('retry','重练','btn full'):''}</section><h3>收藏</h3>`+group(x=>has('marks',x.id),(x,i)=>line('learn:'+i,esc(x.title))),'learn','返回')}
function showPage(f,n){const images=book.images,group=images[f];if(!group||!group.pages[n-1])return;
 const prev=n>1?`${f},${n-1}`:f?`${f-1},${images[f-1].pages.length}`:'';
 const next=n<group.pages.length?`${f},${n+1}`:f+1<images.length?`${f+1},1`:'';
 layout('source',`<div class="row wrap"><select aria-label="课件" id="doc">${images.map((v,k)=>`<option value="${k}" ${k===f?'selected':''}>${esc(v.name.replace('.pdf',''))}</option>`).join('')}</select><select id="pageNum" aria-label="页码">${group.pages.map((v,k)=>`<option value="${k+1}" ${k+1===n?'selected':''}>第 ${k+1} 页</option>`).join('')}</select></div><div class="tools">${prev?btn('page:'+prev,'上一页'):'<span></span>'}${btn('zoom','缩放')}${next?btn('page:'+next,'下一页'):'<span></span>'}</div><div id="sheet"><img alt="${esc(group.name)} 第 ${n} 页" src="data:image/webp;base64,${group.pages[n-1]}"></div>`,'learn','返回');$('#doc').onchange=e=>showPage(+e.target.value,1);$('#pageNum').onchange=e=>showPage(f,+e.target.value)}
