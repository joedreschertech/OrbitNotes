import {type Vault} from './vault';
const text = (text: string) => ({type:'text',text});
const p = (s: string) => ({type:'paragraph',content:[text(s)]});
const h = (s: string,level=2) => ({type:'heading',attrs:{level},content:[text(s)]});
const item = (s: string) => ({type:'listItem',content:[p(s)]});
const time = Date.now();
export const seed: Vault = {
  version:1,activeNoteId:'welcome',
  folders:[{id:'personal',name:'Personal',parentId:null},{id:'learning',name:'Learning',parentId:null},{id:'math',name:'Mathematics',parentId:'learning'},{id:'projects',name:'Projects',parentId:null}],
  notes:[
    {id:'welcome',title:'A little space to think',folderId:'personal',createdAt:time,updatedAt:time,starred:true,content:{type:'doc',content:[
      p('Good ideas deserve a place of their own. Welcome to yours.'),
      h('Make yourself at home'),
      p('OrbitNotes brings the freedom of connected notes together with a proper writing experience. Collect a thought, work through an equation, or turn a messy idea into something clear.'),
      {type:'blockquote',content:[p('A notebook is a place to think, not just a place to remember.')]},
      h('A little structure, a lot of possibility'),
      {type:'bulletList',content:[item('Keep related notes together in folders. Drag a note to move it.'),{type:'listItem',content:[p('Let your thoughts find their shape.'),{type:'bulletList',content:[item('Use Tab to nest a bullet.'),item('Use Shift + Tab to bring it back.')]}]},item('Connect ideas with [[note titles]].')]},
      {type:'horizontalRule'},
      h('Think beyond the page'),
      p('Equations belong in your notes, too. Choose Equation in the toolbar or type /math and a space. Inside the equation, press / for a fraction, ^ for powers, and _ for subscripts.'),
      {type:'paragraph',content:[{type:'equation',attrs:{latex:'x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}'}}]},
      h('Try a few small things'),
      {type:'taskList',content:[{type:'taskItem',attrs:{checked:true},content:[p('Find your own quiet corner.')]},{type:'taskItem',attrs:{checked:false},content:[p('Create your first note.')]},{type:'taskItem',attrs:{checked:false},content:[p('Write something worth keeping.')]}]},
      p('Your changes save automatically on this device. Use the workspace settings to download a backup whenever you like.')
    ]}},
    {id:'daily',title:'Daily notes',folderId:'personal',createdAt:time,updatedAt:time,content:{type:'doc',content:[h('Today',2),p('What is on your mind?'),h('Things to do',2),{type:'taskList',content:[{type:'taskItem',attrs:{checked:false},content:[p('Take a little time to think.')]}]}]}},
    {id:'calculus',title:'Calculus essentials',folderId:'math',createdAt:time,updatedAt:time,content:{type:'doc',content:[p('A few useful tools for understanding change.'),h('The derivative'),{type:'paragraph',content:[{type:'equation',attrs:{latex:"f'(x)=\\lim_{h\\to0}\\frac{f(x+h)-f(x)}{h}"}}]},h('The integral'),{type:'paragraph',content:[{type:'equation',attrs:{latex:'\\int_a^b f(x)\\,dx=F(b)-F(a)'}}]},p('Click an equation to edit it. Type / to create a fraction, and use the arrow keys to navigate between its numerator and denominator.')]}},
    {id:'reading',title:'Reading & discoveries',folderId:'learning',createdAt:time,updatedAt:time,content:{type:'doc',content:[p('A place for things that stay with you.'),h('Reading list'),{type:'bulletList',content:[item('Add a book, article, or idea worth coming back to.')]},h('Connections'),p('Link to another note by typing its title inside double brackets. Try [[Calculus essentials]].')]}},
    {id:'ideas',title:'The next big idea',folderId:'projects',createdAt:time,updatedAt:time,content:{type:'doc',content:[h('The idea'),p('Every project starts with a small thought.'),h('Next steps'),{type:'orderedList',content:[item('Write down the problem.'),item('Explore a possible solution.'),item('Make a small first version.')]}]}}
  ]
};
