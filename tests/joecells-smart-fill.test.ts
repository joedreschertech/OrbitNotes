import {beforeAll,describe,expect,it} from 'vitest';
let smart:any;
beforeAll(async()=>{
 await import('../public/joecells/smart-fill.js');
 smart=(globalThis as any).JoeCellsSmartFill;
});
describe('JoeCells browser Smart Fill',()=>{
 it.each([
  [[10,20,30],40],[[9,6,3],0],[[7,7,7],7],[[.1,.2,.1+.2],.4],[[4.75,4.5,4.25],4],
  [[2,6,18,54],162],[[81,27,9,3],1],[[-8,-4,-2,-1],-.5],
  [['Friday','Saturday','Sunday'],'Monday'],[['TUE','MON','SUN'],'SAT'],[['DEC','JAN','FEB'],'MAR'],
  [['Item-003','Item-005','Item-007'],'Item-009'],[['ID8','ID9','ID10'],'ID11'],[['003','002','001'],'000'],
  [['A','B','A','B'],'A'],[[1,4,1,4],1],
 ])('continues %j conservatively',(input,expected)=>{expect(smart.inferNext(input)?.value).toBe(expected);});
 it.each([
  [],[1],[1,2],[1,4,9],[2,4,8],[2,4,8,17],[1e12,1e12+1,1e12+2.1],
  ['Mon','Wed','Fri'],['MON','tue','WED'],['ID01','ID2','ID03'],['ID2','ID1','ID0'],
  ['A','B','C','A','B'],[false,1,2],[1,2,NaN],[1,2,Infinity],
  [2**53-2,2**53-1,2**53],[5e307,9e307,1.3e308,1.7e308],Array.from({length:17},(_,i)=>i),
 ])('rejects uncertain sequence %j',(...values)=>{expect(smart.inferNext(values)).toBeNull();});
 it('does not mutate the input and maintains reason across fills',()=>{
  const values=[10,20,30];expect(smart.continuation(values,3)).toEqual([40,50,60]);expect(values).toEqual([10,20,30]);
  expect(smart.continuation(['ID01','ID02','ID03'],3)).toEqual(['ID04','ID05','ID06']);
  expect(smart.continuation(values,513)).toBeNull();expect(smart.continuation(values,0)).toBeNull();
 });
 it('uses only the contiguous literal suffix nearest the cell',()=>{
  expect(smart.adjacentExamples([1,2,10,20,30],['1','=A1','10','20','30'])).toEqual([10,20,30]);
  expect(smart.adjacentExamples([1,2,3],['1','2','=A1'])).toEqual([]);
  expect(smart.continuation([123,10,20,30],2)).toEqual([40,50]);
 });
 it('rejects incompatible predictions unless the direction is known',()=>{
  const down={value:10,reason:'test'},right={value:20,reason:'test'};
  expect(smart.pickPrediction([down,right])).toBeNull();expect(smart.pickPrediction([down,right],1)).toEqual(right);
 });
 it('identifies native fill extensions without crossing sheets or rectangles',()=>{
  expect(smart.fillExtension([0,1,2,1,4],[0,1,2,1,8])).toEqual({axis:0,direction:1,range:[0,1,5,1,8],count:4});
  expect(smart.fillExtension([0,2,1,4,1],[0,0,1,4,1])).toEqual({axis:1,direction:-1,range:[0,0,1,1,1],count:2});
  expect(smart.fillExtension([0,1,2,1,4],[1,1,2,1,8])).toBeNull();
 });
});
