/* JoeCells local pattern inference, ported from the original JoePattern.py and
 * JoeSmartFill.py. Works in the Calc worker and never reads outside supplied cells. */
(function installSmartFill(root) {
 'use strict';
 const MAX_VALUES=16,MAX_FILL=512;
 const weekdays=['monday','tuesday','wednesday','thursday','friday','saturday','sunday'];
 const months=['january','february','march','april','may','june','july','august','september','october','november','december'];
 const calendars=[[weekdays,'weekday'],[weekdays.map(name=>name.slice(0,3)),'weekday'],[months,'month'],[months.map(name=>name.slice(0,3)),'month']];
 const magnitude=value=>value<0n?-value:value;
 const max=(left,right)=>left>right?left:right;
 const same=(left,right,exact)=>exact?left===right:magnitude(left-right)*1000000000n<=max(magnitude(left),magnitude(right));
 function decimal(value){
  const [mantissa,exponent='0']=String(value).toLowerCase().split('e');
  const parts=mantissa.split('.');
  return {units:BigInt(parts.join('')),exponent:Number(exponent)-(parts[1]?.length||0)};
 }
 function numeric(values){
  const parts=values.map(decimal),exponent=Math.min(...parts.map(part=>part.exponent));
  const numbers=parts.map(part=>part.units*10n**BigInt(part.exponent-exponent));
  const integers=values.every(Number.isSafeInteger);
  const step=numbers[1]-numbers[0];
  const arithmetic=numbers.slice(2).every((value,index)=>same(value-numbers[index+1],step,integers));
  let candidate,reason;
  if(arithmetic){
   const units=numbers[0]+step*BigInt(numbers.length);
   candidate=Number(String(units)+'e'+exponent);
   if(candidate===values.at(-1)&&units!==numbers.at(-1))return null;
   const display=Number(Number(String(step)+'e'+exponent).toPrecision(12));
   reason=step===0n?'Repeats the same value':`Continues by ${display>=0?'+':''}${display} per cell`;
   if(integers&&!Number.isSafeInteger(candidate))return null;
  }else if(numbers.length>=4&&numbers.every(value=>value*numbers[0]>0n)){
   if(!numbers.slice(1).every((value,index)=>same(value*numbers[0],numbers[index]*numbers[1],integers)))return null;
   const numerator=numbers.at(-1)*numbers[1],denominator=numbers[0];
   const precision=Math.max(40,String(magnitude(denominator)).length-String(magnitude(numerator)).length+40);
   const units=numerator*10n**BigInt(precision)/denominator;
   candidate=Number(String(units)+'e'+(exponent-precision));
   if(candidate===values.at(-1)&&numerator!==numbers.at(-1)*denominator)return null;
   reason='Continues the same multiplication factor';
  }else return null;
  return Number.isFinite(candidate)&&!(candidate===0&&numbers.at(-1)!==0n&&!arithmetic)?{value:candidate,reason}:null;
 }
 function suffix(values){
  const matches=values.map(value=>value.match(/^(.*?)([0-9]{1,30})$/s));
  if(matches.some(match=>!match))return null;
  const prefix=matches[0][1];
  if(matches.some(match=>match[1]!==prefix||/[0-9]$/.test(match[1])))return null;
  const strings=matches.map(match=>match[2]),numbers=strings.map(BigInt);
  const width=Math.max(0,...strings.filter(value=>value.startsWith('0')&&value.length>1).map(value=>value.length));
  if(strings.some((value,index)=>String(numbers[index]).padStart(width,'0')!==value))return null;
  const step=numbers[1]-numbers[0];
  if(step===0n||numbers.at(-1)+step<0n||numbers.slice(2).some((value,index)=>value-numbers[index+1]!==step))return null;
  return {value:prefix+String(numbers.at(-1)+step).padStart(width,'0'),reason:`Continues the numeric suffix by ${step>0n?'+':''}${step}`};
 }
 function calendar(values){
  const normalized=values.map(value=>value.toLowerCase());
  const transforms=[value=>value,value=>value.charAt(0).toUpperCase()+value.slice(1),value=>value.toUpperCase()];
  const transform=transforms.find(fn=>normalized.every((value,index)=>fn(value)===values[index]));
  if(!transform)return null;
  for(const [names,category] of calendars){
   if(!normalized.every(value=>names.includes(value)))continue;
   const start=names.indexOf(normalized[0]),length=names.length;
   for(const step of [1,-1]){
    const position=index=>((start+index*step)%length+length)%length;
    if(normalized.every((value,index)=>value===names[position(index)]))return {value:transform(names[position(values.length)]),reason:`Continues the ${category} sequence`};
   }
  }
  return null;
 }
 function cycle(values){
  if(values.every(value=>value===values[0]))return {value:values[0],reason:'Repeats the same value'};
  for(let period=2;period<=Math.floor(values.length/2);period++){
   if(values.every((value,index)=>value===values[index%period]))return {value:values[values.length%period],reason:`Repeats a ${period}-cell cycle`};
  }
  return null;
 }
 function inferNext(values){
  if(!Array.isArray(values)||values.length<3||values.length>MAX_VALUES)return null;
  if(values.every(value=>typeof value==='number'&&Number.isFinite(value)))return numeric(values)||cycle(values);
  if(values.every(value=>typeof value==='string'&&value.trim()&&value.length<=240))return suffix(values)||calendar(values)||cycle(values);
  return null;
 }
 function continuation(values,count){
  if(!Array.isArray(values)||!Number.isInteger(count)||count<1||count>MAX_FILL)return null;
  let examples,prediction;
  for(let start=Math.max(0,values.length-MAX_VALUES);start<values.length-2;start++){
   const candidate=values.slice(start),following=inferNext(candidate);
   if(following){examples=candidate;prediction=following;break;}
  }
  if(!prediction)return null;
  const initialReason=prediction.reason,filled=[];
  for(let index=0;index<count;index++){
   if(index)prediction=inferNext(examples);
   if(!prediction||prediction.reason!==initialReason)return null;
   filled.push(prediction.value);examples=[...examples,prediction.value].slice(-MAX_VALUES);
  }
  return filled;
 }
 function adjacentExamples(values,formulas){
  if(!Array.isArray(values)||!Array.isArray(formulas)||values.length!==formulas.length)return [];
  const result=[];
  for(let index=values.length-1;index>=0&&result.length<MAX_VALUES;index--){
   const value=values[index],formula=formulas[index];
   if(typeof formula!=='string'||!formula||formula.startsWith('='))break;
   if(typeof value==='string'&&(!value.trim()||value.length>240))break;
   if(typeof value!=='string'&&(typeof value!=='number'||!Number.isFinite(value)))break;
   result.unshift(value);
  }
  return result;
 }
 function pickPrediction(predictions,axis){
  if(!Array.isArray(predictions)||predictions.length!==2)return null;
  if((axis===0||axis===1)&&predictions[axis])return predictions[axis];
  const [down,right]=predictions;
  return down&&right&&down.value!==right.value?null:down||right||null;
 }
 function fillExtension(source,result){
  if(!Array.isArray(source)||!Array.isArray(result)||source.length!==5||result.length!==5||source[0]!==result[0]||![...source,...result].every(value=>Number.isInteger(value)&&value>=0))return null;
  const [sheet,left,top,right,bottom]=source,[,newLeft,newTop,newRight,newBottom]=result;
  if(left===right&&left===newLeft&&left===newRight){
   if(top===newTop&&newBottom>bottom)return {axis:0,direction:1,range:[sheet,left,bottom+1,right,newBottom],count:newBottom-bottom};
   if(bottom===newBottom&&newTop<top)return {axis:0,direction:-1,range:[sheet,left,newTop,right,top-1],count:top-newTop};
  }
  if(top===bottom&&top===newTop&&top===newBottom){
   if(left===newLeft&&newRight>right)return {axis:1,direction:1,range:[sheet,right+1,top,newRight,bottom],count:newRight-right};
   if(right===newRight&&newLeft<left)return {axis:1,direction:-1,range:[sheet,newLeft,top,left-1,bottom],count:left-newLeft};
  }
  return null;
 }
 root.JoeCellsSmartFill=Object.freeze({MAX_VALUES,MAX_FILL,inferNext,continuation,adjacentExamples,pickPrediction,fillExtension});
})(globalThis);
