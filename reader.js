// Isolated local file readers. The PDF runtime is loaded only on demand.
const reader=(()=>{
 let pdfLib,cmap,assets;
 const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 async function assetsReady(){if(assets)return;await new Promise((ok,fail)=>{const el=document.createElement('script');el.src='vendor/pdf-runtime.js';el.onload=ok;el.onerror=()=>fail(Error('PDF 读取组件未加载，请刷新后重试。'));document.head.append(el)});assets=window.pdfRuntime}
 function unpack(data,filter){let sum=0,count=0;return fflate.unzipSync(data,{filter:e=>{if(!filter.test(e.name))return false;sum+=e.originalSize;if(sum>100*1024*1024||++count>5000)throw Error('文档过大，请分册导入');return true}})}
 async function pdf(data,warn){
  if(!pdfLib){await assetsReady();const mod=async name=>{const link=URL.createObjectURL(new Blob([bytes(assets[name])],{type:'text/javascript'}));try{return await import(link)}finally{URL.revokeObjectURL(link)}};
   globalThis.pdfjsWorker=await mod('worker');pdfLib=await mod('pdf');
  }
  class Maps{async fetch({name}){cmap??=unpack(bytes(assets.maps),/\.bcmap$/);const value=cmap[name+'.bcmap'];if(!value)throw Error('缺少字形映射');return {cMapData:value.slice(),isCompressed:true,compressionType:1}}}
  const job=pdfLib.getDocument({data,CMapReaderFactory:Maps,useWorkerFetch:false,useWasm:false,disableFontFace:true,isEvalSupported:false,enableXfa:false,stopAtErrors:false});
  const pages=[];try{const d=await job.promise;if(d.numPages>1500)throw Error('PDF 超过 1500 页，请分册');let count=0;
   for(let i=1;i<=d.numPages;i++){
    let text='',last;try{const pg=await d.getPage(i),tc=await pg.getTextContent();for(const item of tc.items){if(typeof item.str!=='string')continue;const y=item.transform[5];if(last!=null&&Math.abs(y-last)>Math.max(3,Math.abs(item.height)*.65)&&!text.endsWith('\n'))text+='\n';text+=item.str+(item.hasEOL?'\n':'');last=y}pg.cleanup()}catch{text=''}
    count+=text.length;if(count>2000000)throw Error('文字超过 200 万字，请分册');pages.push(['第 '+i+' 页',text]);if(i%6===0){const s=document.querySelector('#readStatus');if(s)s.textContent=`${i} / ${d.numPages}`;await new Promise(r=>setTimeout(r,0))}
   }
  }finally{await job.destroy()}
  warn.push('仅提取文字，图示、公式和代码缩进请对照原件。');return pages
 }
 function office(data,slides,warn){
  const zip=unpack(data,slides?/^ppt\/(slides\/slide\d+\.xml|presentation\.xml|_rels\/presentation\.xml\.rels)$/:/^word\/document\.xml$/);
  const xml=k=>{if(!zip[k])throw Error('文档缺少正文');const source=new TextDecoder().decode(zip[k]);if(/<!DOCTYPE/i.test(source))throw Error('不支持此文档结构');const tree=new DOMParser().parseFromString(source,'application/xml');if(tree.querySelector('parsererror'))throw Error('文件无法解析');return tree};
  const nodes=(e,n)=>Array.from(e.getElementsByTagNameNS('*',n));
  const read=k=>nodes(xml(k),'p').map(e=>{let t='';for(const x of nodes(e,'*')){if(x.localName==='t')t+=x.textContent;else if(x.localName==='br')t+='\n';else if(x.localName==='tab')t+='\t'}const style=nodes(e,'pStyle')[0]?.getAttribute('w:val')||'';const m=style.match(/^(?:Heading)?([123])$/i);return m&&t?'#'.repeat(+m[1])+' '+t:t}).join('\n');
  warn.push('表格、图片、数学排版以原件为准。');if(!slides)return [['正文',read('word/document.xml')]];
  let order=Object.keys(zip).filter(k=>k.startsWith('ppt/slides/')).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
  if(zip['ppt/_rels/presentation.xml.rels']&&zip['ppt/presentation.xml']){const paths=new Map(nodes(xml('ppt/_rels/presentation.xml.rels'),'Relationship').map(e=>[e.getAttribute('Id'),'ppt/slides/'+(e.getAttribute('Target')||'').split('/').pop()]));const keys=nodes(xml('ppt/presentation.xml'),'sldId').map(e=>paths.get(e.getAttribute('r:id')));if(keys.length&&keys.every(k=>order.includes(k)))order=keys}
  return order.map((k,i)=>['幻灯片 '+(i+1),read(k)])
 }
 const chapters=/^(?:第\s*[一二三四五六七八九十百零〇两\d]+\s*(?:章|篇|讲|单元)|chapter\s*\d+|#\s+)/i;
 const section=/^(?:#{2,5}\s+|第.{1,5}节|[一二三四五六七八九十]+、|[（(][一二三四五六七八九十]+[）)]|\d+[.、．]\s*)/;
 function split(pages,file,fid,code,warn){
  let ch=file.replace(/\.[^.]+$/,''),title='',lines=[],size=0,refs=[],fenced=false,items=[],empty=[],gaps=0;
  function flush(){
   if(!lines.length)return;
   const body=lines.join('\n'),isCode=code||body.includes('```'),plain=lines.map(s=>s.trim()).filter(Boolean);
   if(!plain.length){lines=[];refs=[];size=0;return}
   const label=title||(code?'程序片段 '+(items.length+1):plain[0].split(/[。！？；：]/)[0].slice(0,32))||ch;
   const text=label+'\n'+body,marked=/老师强调|考试重点|题重点|必考|必背|重点掌握/.test(text);
   const [kind,advice]=isCode?['程序阅读','逐行写出变量变化，再核对输出。']:/计算题|公式|[=＝].*[×÷%*/＋+]/.test(text)?['计算','先写公式和单位，代入数据，检查分母与百分号。']:/辨析|区别|对比|异同/.test(text)?['概念辨析','分别写出定义，再比较判断条件。']:/案例|策略|材料分析|情境/.test(text)?['材料分析','根据材料识别情境，再列出对应措施。']:/流程|步骤|阶段|→/.test(text)?['流程简答','按顺序写出每一步和作用。']:/特性|特征|作用|方法|原则|简答|功能/.test(text)?['分点简答','列出关键词，每点补一句解释。']:['概念回忆','尝试复述定义，再核对关键词。'];
   const terms=[],cards=[],notes=[];
   plain.forEach((line,j)=>{const m=line.match(/^([^：:。；，,！?？]{1,19}?)(?:[：:]|是指|指的是|\s*[=＝])\s*(.{2,})$/);
    if(j<2||m||/重点|核心|注意|易错|定义|例题|例\s*\d|例如|案例|示例|解：|代入|代码|程序|[=＝→]/.test(line))notes.push(line);
    if(m&&!isCode){const term=m[1].trim(),desc=m[2];if(!term||/^(例如|如|解|例题|解析|答案)$/.test(term))return;if(!terms.includes(term))terms.push(term);if(desc.length<240)cards.push([`「${label}」中，${term}指什么？`,desc])}
   });
   if(isCode){terms.push(...new Set(body.match(/\b[a-zA-Z_]\w*\b/g)||[]));cards.push(['写出变量和输出，再对照源代码。',body])}
   if(!terms.length)terms.push(...plain.map(x=>x.split(/[，。、：；:（(=＝\s]/)[0]).filter(x=>x.length>1&&x.length<15));
   if(!cards.length)cards.push(['请复述「'+label+'」的主要内容。',notes.slice(0,3).join('\n')]);
   if(cards.length===1&&plain.length>1&&!isCode)cards.push(['再回忆一个关键细节。',plain.at(-1)]);
   const src=file+' · '+refs[0]+(refs[0]!==refs.at(-1)?' 至 '+refs.at(-1):'');items.push({ch,title:label,src,body,notes:isCode?lines:notes,terms:terms.slice(0,8),cards,kind,advice,marked,code:isCode,file:fid,id:fid+'-'+(items.length+1),page:refs[0]});lines=[];refs=[];size=0;
   if(items.length>4000)throw Error('小节过多，请分册导入')
  }
  for(const [ref,text] of pages){if(!text.trim()){empty.push(ref);continue}const slide=ref.startsWith('幻灯片');if(slide){flush();title=''}let head=true;
   for(const [n,raw] of text.split(/\r?\n/).entries()){
    const t=raw.trim().replace(/\u200b/g,'');if(!t&&!code&&!fenced){gaps++;continue}const loc=/^(第|幻灯片)/.test(ref)?ref:`行 ${n+1}`;
    if(!code&&!fenced&&t.length<75){if((chapters.test(t)&&!t.includes('。'))||(ref==='正文'&&gaps>=2&&/^[\u4e00-\u9fff]{3,14}$/.test(t))){flush();ch=t.replace(/^#+\s*/,'');title='';head=false;gaps=0;continue}
     if((section.test(t)&&!/[。；]/.test(t))||(slide&&head&&t.length<36&&!t.includes('：')&&text.trim()!==t)){
      if(lines.length)flush();else if(title&&title!==t&&!ref.startsWith('第')){title=title+' / '+t;head=false;gaps=0;continue}
      title=t.replace(/^#+\s*/,'');head=false;gaps=0;continue}}
    head=false;gaps=0;if((size>980||lines.length>=(code?40:18))&&!fenced){flush();title=(title||ch).split(' · 续')[0]+' · 续'+(items.length+1)}
    if(t.startsWith('```'))fenced=!fenced;lines.push(code||fenced?raw:t);refs.push(loc);size+=raw.length
   }
   if(slide&&!lines.length&&title){lines.push(title);refs.push(ref)}
  }
  flush();if(!lines.length&&title&&!items.length){lines=[title];refs=['正文'];flush()}if(!items.length&&pages.some(x=>x[1].trim())){lines=[title||ch];refs=['正文'];flush()}
  if(!items.length)throw Error('未读到文字，扫描件请先做 OCR。');if(empty.length)warn.push('未读到文字：'+empty.slice(0,12).join('、')+(empty.length>12?'等':''));return items
 }
 // PDF lines are visual wraps, not necessarily paragraphs. Keep source page references.
 function cleanSlides(pages){
  const heading=/^第\s*[一二三四五六七八九十百\d]+\s*[章节篇讲]/;
  const numbered=/^\d+(?:\.\d+)+\s+\S/;
  const glyph=/^[\s\uE000-\uF8FF□◻▪■●○◆▶►•·]+/;
  const compact=t=>t.replace(/\s+/g,'');
  const sections=[];
  const normalized=pages.map(([ref,text],page)=>{
   const lines=text.trim().split(/\r?\n/);const out=[];let inOutline=false;
   for(const [i,line] of lines.entries()){
    const line0=line.trim();const s=line0.replace(glyph,'').replace(/[\uE000-\uF8FF\u200b]/g,'').trim();
    if(!s||/^[？?]$/.test(s))continue;
    if((i<3||i===lines.length-1)&&lines.length>2&&(s===String(page+1)||/^20\d\d[/-]\d{1,2}[/-]\d{1,2}$/.test(s)))continue;
    if(/^(?:本章)?(?:提纲|目录|内容提要|目\s+录)$/.test(s)){inOutline=true;continue}
    const bullet=glyph.test(line0);const prev=out.at(-1);
    if(inOutline&&heading.test(s)&&bullet)continue;
    if(inOutline&&heading.test(s)&&!bullet)inOutline=false;
    if(inOutline&&s.length<=10&&!bullet&&!heading.test(s)&&!/[。；：]/.test(s))continue;
    if(inOutline)inOutline=false;
    if(prev&&!bullet&&!heading.test(s)&&!section.test(s)&&!numbered.test(s)&&!/^([A-Z]:|案例|例题|思考|[（(]\d+[)）])/.test(s)&&!/[。；！？：:;!?)）]$/.test(prev)&&!/^\d+(?:\.\d+)?$/.test(s)){
     const shortTail=/^[\u4e00-\u9fff]{1,5}$/.test(s);
     if((heading.test(prev)&&shortTail&&prev.length>6)||(!heading.test(prev)&&!numbered.test(prev)&&prev.length>10&&(/^[，。、；）]/.test(s)||shortTail||prev.length>=16))){out[out.length-1]+=s;continue}
    }
    out.push(s)
   }
   for(const s of out)if(heading.test(s)&&s.length<65)sections.push(s);
   // Some handouts put the entire outline in a single slide. Ignore runs of
   // three or more headings only when real body text follows on this page.
   const grouped=[];
   for(let i=0;i<out.length;){
    const isHeading=t=>t.length<62&&!/[；。？！]/.test(t)&&(heading.test(t)||numbered.test(t));
    if(!isHeading(out[i])){grouped.push(out[i++]);continue}
    let j=i+1;while(j<out.length&&isHeading(out[j]))j++;
    if(j-i<3||j===out.length)grouped.push(...out.slice(i,j));
    else if(chapters.test(out[i]))grouped.push(out[i]);
    i=j;
   }
   return [ref,grouped];
  });
  return normalized.map(([ref,lines])=>[ref,lines.map((t,i)=>{
   if(heading.test(t)&&t.length>6){const longer=sections.find(h=>compact(h).startsWith(compact(t))&&compact(h).length>compact(t).length&&compact(h).length<=compact(t).length+7);if(longer&&lines[i+1]&&compact(t+lines[i+1])===compact(longer)){lines[i+1]='';return longer}}
   return t
  }).join('\n')]);
 }
 function skipOutlines(items){
  const useful=items.filter(x=>{
   const text=x.body.trim();if(/^(?:\d{1,3}|thank\s*you[!！]?|感谢观看|目录|提纲)$/i.test(text))return false;
   const lines=text.split('\n').filter(Boolean);
   const numbered=lines.filter(l=>/^(?:\d+(?:\.\d+)+\s+|第[一二三四五六七八九十\d]+节)/.test(l));
   return !(numbered.length>=2&&numbered.length/lines.length>=.6&&text.length<240&&!/[。；]/.test(text));
  });
  if(!useful.length)return items;
  const first=useful.findIndex(x=>x.body.length>35&&!/^(目录|提纲|版权|封面|参考书|教学大纲|课程安排|案例研讨)/.test(x.title)&&!/(出版社|编著|本章重点|教学大纲)/.test(x.body.slice(0,190)));
  if(first>0&&first<6&&useful.slice(0,first).every(x=>x.body.length<35||/出版社|编著|本章重点|目录|提纲|课程安排/.test(x.body))){
   // Keep cover cases as a separate reading instead of silently discarding them.
   const front=useful.splice(0,first);useful.splice(1,0,...front);
  }
  return useful
 }
 async function parseFile(file,buf,fid){
  const ext=file.name.split('.').pop().toLowerCase(),warn=[];let pages,code=false;
  if(ext==='pdf')pages=await pdf(buf,warn);
  else if(['docx','pptx'].includes(ext))pages=office(buf,ext==='pptx',warn);
  else if(['txt','md','py','c','cpp','java','js','sql'].includes(ext)){
   code=!['txt','md'].includes(ext);let txt;
   try{txt=new TextDecoder(buf[0]===255&&buf[1]===254?'utf-16le':'utf-8',{fatal:true}).decode(buf)}catch{txt=new TextDecoder('gb18030').decode(buf)}
   if(txt.includes('\u0000'))throw Error('请另存为 UTF-8 文本');pages=[['全文',txt]]
  }else throw Error('请使用 PDF、DOCX、PPTX 或纯文本；旧版 DOC、PPT 请先另存为新版。');
  if(pages.reduce((s,x)=>s+x[1].length,0)>2000000)throw Error('文字超过 200 万字，请分册');
  const items=split(ext==='pdf'?cleanSlides(pages):pages,file.name,fid,code,warn);
  return {items:ext==='pdf'?skipOutlines(items):items,info:{id:fid,name:file.name,warnings:warn,units:pages.length}}
 }
 return {parseFile,unpack};
})();
