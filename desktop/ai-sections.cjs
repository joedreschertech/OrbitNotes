'use strict';

const UNIT=/\b(?:unit|chapter|section|module|topic)s?\b/i;
const WHOLE=/\b(?:(?:entire|whole|full)\s+(?:note|document)|all\s+(?:the\s+)?(?:notes|units|chapters|sections|modules|topics))\b/i;
const SOURCE=/\b(?:based\s+(?:only\s+)?on|from|using|use|only|limited\s+to|according\s+to)\b/i;
const RESTRICTED_SOURCE=/\b(?:based\s+(?:only\s+)?on|from|limited\s+to|according\s+to)\b/i;
const GENERIC_SOURCE=new Set(['note','data','context','selection','selected','text','table','chart','highlighted','passage','everything','above','below','current','this','that','these','those','my','your','our','it','them']);
const OMIT=new Set(['unit','chapter','section','module','topic','units','chapters','sections','modules','topics','the','a','an','and','of','to','in','on','about','introduction','overview']);
const stem=word=>word==='this'?word:word.length>4&&word.endsWith('ies')?word.slice(0,-3)+'y':word.length>3&&word.endsWith('s')&&!word.endsWith('ss')?word.slice(0,-1):word;
const words=value=>String(value).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().match(/[a-z0-9]+/g)||[];
const keywords=value=>[...new Set(words(value).filter(word=>!OMIT.has(word)).map(stem))];

function wholeNoteRequested(prompt){
  if(!WHOLE.test(prompt))return false;
  if(/\b(?:not|never|without|excluding|except|rather\s+than|instead\s+of|avoid|don['’]t\s+use|do\s+not\s+use)\s+(?:using\s+)?(?:the\s+)?(?:entire|whole|full|all)\b/i.test(prompt))return false;
  if(UNIT.test(prompt)&&/\b(?:only|just|from|within|based\s+(?:only\s+)?on|limited\s+to)\b/i.test(prompt))return false;
  return true;
}

function sourceQuery(prompt,explicit){
  const cleaned=prompt.replace(/[,;.!?].*$/s,'');
  const match=cleaned.match(UNIT);
  let phrase;
  if(explicit&&match){
    let before=cleaned.slice(0,match.index).trim();
    const cues=before.split(/\b(?:based\s+(?:only\s+)?on|limited\s+to|according\s+to|from|using|use|for|on|about|within|in)\b/i);
    before=cues[cues.length-1].trim();
    before=before.replace(/^(?:(?:please|make|create|generate|write|explain|summarize|summarise|quiz|test|study|guide|flashcards|me|a|an|the)(?:\s+|$))+/i,'');
    if(before&&!/^(?:this|that|these|those|my|current|selected)$/i.test(before))phrase=before;
    else phrase=cleaned.slice(match.index+match[0].length).replace(/^\s*(?:on|about|of|called|named|the)\s+/i,'').split(/\b(?:for|to\s+make|and\s+(?:make|create|generate))\b/i)[0].trim();
  }else{
    const cues=cleaned.split(/\b(?:based\s+(?:only\s+)?on|limited\s+to|according\s+to|from|using|use)\b/i);
    phrase=cues[cues.length-1].trim();
  }
  return keywords((phrase||'').replace(/\b(?:notes?|please)$/i,'').trim());
}

function documentSections(content){
  const sections=[];
  const visiting=new WeakSet();let count=0;
  function inspect(node,depth=0){
    if(!node||typeof node!=='object'||depth>100||++count>200000||visiting.has(node))throw Error('Invalid note section content');
    visiting.add(node);
    const children=Array.isArray(node.content)?node.content:[];
    const parts=children.map(child=>inspect(child,depth+1));
    const text=node.type==='text'&&typeof node.text==='string'?node.text:parts.map(part=>part.text).join('');
    const size=node.type==='text'?text.length:children.length?2+parts.reduce((total,part)=>total+part.size,0):['paragraph','heading','tableCell','tableHeader','tableRow','table','blockquote','listItem','bulletList','orderedList','taskList','taskItem','codeBlock'].includes(node.type)?2:1;
    visiting.delete(node);
    return{text,size};
  }
  let offset=0;
  for(let index=0;index<content.length;index++){
    const node=content[index];const info=inspect(node);
    const title=info.text.trim();
    const boldLabel=node.type==='paragraph'&&title.length<=160&&title.length>0&&Array.isArray(node.content)&&node.content.every(child=>child.type==='text'&&Array.isArray(child.marks)&&child.marks.some(mark=>mark.type==='bold'));
    const plainLabel=node.type==='paragraph'&&title.length<=160&&(/^(?:unit|chapter|section|module|topic)\s+(?:\d+|[ivxlcdm]+)\b(?:\s*[:.\-–—]|\s+[a-z]|$)/i.test(title)||/\b(?:unit|chapter|section|module|topic)$/i.test(title));
    const heading=node.type==='heading';
    if(title&&(heading||boldLabel||plainLabel))sections.push({title,index,from:offset,level:heading&&Number.isInteger(node.attrs?.level)?Math.max(1,Math.min(6,node.attrs.level)):1});
    offset+=info.size;
  }
  return sections.map((section,index)=>{
    const end=sections.slice(index+1).find(next=>next.level<=section.level);
    return{...section,endIndex:end?.index??content.length,to:end?.from??offset};
  });
}

function clarify(sections,missing=false){
  const labels=sections.slice(0,12).map((section,index)=>`${index+1}. ${section.title.slice(0,160)}`).join('\n');
  return missing?`I couldn't identify that unit in this note. ${labels?'Which section should I use?\n'+labels:'Name its heading, or select the unit\'s notes and ask again.'}`:`Which unit or section should I use? Please name its heading or select its notes.${labels?'\n'+labels:''}`;
}

/** Resolve named units locally before any note content is sent to an AI provider. */
function resolveNoteSection(input){
  if(typeof input?.prompt!=='string')return{input};
  if(wholeNoteRequested(input.prompt)){
    if(!input.selection)return{input};
    const{selection:oldSelection,...wholeInput}=input;
    return{input:wholeInput};
  }
  const explicit=UNIT.test(input.prompt);
  const sourceTokens=sourceQuery(input.prompt,explicit);
  const namedSource=RESTRICTED_SOURCE.test(input.prompt)&&sourceTokens.some(token=>!GENERIC_SOURCE.has(token));
  if(input.selection&&!explicit&&!namedSource)return{input};
  const content=input.note?.content?.content;
  if(!Array.isArray(content))return{input};
  const sections=documentSections(content);
  const promptTokens=keywords(input.prompt);
  const bareTitle=sections.some(section=>{
    const tokens=keywords(section.title);
    return tokens.length===promptTokens.length&&tokens.length>0&&tokens.every(token=>promptTokens.includes(token));
  });
  if(!explicit&&!SOURCE.test(input.prompt)&&!bareTitle)return{input};
  const query=bareTitle?promptTokens:sourceQuery(input.prompt,explicit);
  const restricted=RESTRICTED_SOURCE.test(input.prompt)&&query.some(token=>!GENERIC_SOURCE.has(token));
  if(input.selection&&explicit&&(!query.length||query.every(token=>GENERIC_SOURCE.has(token))))return{input};
  if(!sections.length)return explicit||restricted?{input,clarification:clarify([],true)}:{input};
  if(!query.length)return{input,clarification:clarify(sections)};
  const promptWords=new Set(query);
  const namedNumber=input.prompt.match(/\b(?:unit|chapter|section|module|topic)\s+(\d+)\b/i)?.[1];
  const scored=sections.flatMap(section=>{
    const tokens=keywords(section.title);
    if(!tokens.length)return[];
    const sectionNumber=section.title.match(/\b(?:unit|chapter|section|module|topic)\s+(\d+)\b/i)?.[1];
    if(namedNumber&&sectionNumber!==namedNumber)return[];
    if(!query.every(token=>tokens.includes(token)))return[];
    const matched=tokens.filter(token=>promptWords.has(token));
    if(!matched.length)return[];
    const full=matched.length===tokens.length;
    return[{section,score:(namedNumber?1000:0)+(full?100:0)+matched.length}];
  });
  if(!scored.length)return explicit||restricted?{input,clarification:clarify(sections,true)}:{input};
  const best=Math.max(...scored.map(item=>item.score));
  const matches=scored.filter(item=>item.score===best);
  if(matches.length!==1)return{input,clarification:clarify(matches.map(item=>item.section))};
  const section=matches[0].section;
  const {selection:oldSelection,...withoutSelection}=input;
  return{
    input:{...withoutSelection,note:{...input.note,content:{...input.note.content,content:content.slice(section.index,section.endIndex)}},history:[]},
    scope:{title:section.title,from:section.from,to:section.to},
  };
}
module.exports={resolveNoteSection};
