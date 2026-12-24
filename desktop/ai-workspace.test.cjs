'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createAIService}=require('./ai-service.cjs');
const {prepareInput}=require('./ai-context.cjs');

const workspace={
  activeFolderId:'school',
  folders:[{id:'school',name:'School',parentId:null}],
  notes:[
    {id:'typed',title:'Lecture notes',kind:'note',folderId:'school'},
    {id:'written',title:'Writing',kind:'notebook',folderId:'school',pages:[{id:'page-a',label:'Page 1'},{id:'page-b',label:'Page 2'}]},
  ],
};
const base={requestId:'fixture',note:{id:'written',title:'Writing',content:{type:'doc',content:[]}},workspace};
const envelope=(workspaceActions)=>({reply:'Ready for review.',placement:'reply',blocks:[],workspaceActions});
const mockService=(answer,assertRequest=()=>{})=>createAIService({
  credentials:{read:()=>({groq:'fixture'}),available:()=>true},
  fetch:async(url,options)=>{
    const messages=JSON.parse(options.body).messages;
    assertRequest(messages);
    return Response.json({choices:[{message:{content:JSON.stringify(answer)}}]});
  },
});

test('validates and minimizes workspace metadata before it reaches the model',()=>{
  const input={...base,prompt:'Move this notebook to School',workspace:{...workspace,private:'private-field',notes:workspace.notes.map(note=>({...note,content:'not in scope'}))}};
  assert.deepEqual(prepareInput(input).workspace,workspace);
  const invalid={...workspace,notes:[{...workspace.notes[0],kind:'file'}]};
  assert.throws(()=>prepareInput({...input,workspace:invalid}),/workspace/i);
});

test('plans page moves from a notebook without treating from as a typed-note section',async()=>{
  const actions=[{type:'move_pages',sourceNotebookId:'written',pageIds:['page-b'],newNotebook:{title:'Exam',folderId:'school'}}];
  let checked=false;
  const service=mockService(envelope(actions),messages=>{
    const payload=JSON.parse(messages.at(-1).content);
    assert.deepEqual(payload.workspace,workspace);
    assert.match(messages[0].content,/workspaceActions/);
    checked=true;
  });
  const result=await service.request({...base,prompt:'Move page 2 from Writing into a new notebook called Exam'});
  assert.ok(checked);
  assert.equal(result.ok,true);
  assert.deepEqual(result.workspaceActions,actions);
});

test('rejects unknown workspace targets, unsupported operations, and actions without a catalog',async()=>{
  const cases=[
    [{...base,prompt:'Move a note'},[{type:'move_note',noteId:'unknown',folderId:null}]],
    [{...base,prompt:'Move a note'},[{type:'delete_note',noteId:'typed'}]],
    [{...base,workspace:undefined,prompt:'Move a note'},[{type:'move_note',noteId:'typed',folderId:null}]],
    [{...base,prompt:'Move pages'},[{type:'move_pages',sourceNotebookId:'written',pageIds:['wrong-page'],newNotebook:{title:'Exam'}}]],
  ];
  for(const [input,actions] of cases) {
    const result=await mockService(envelope(actions)).request(input);
    assert.equal(result.ok,false);
    assert.deepEqual(result.failureReasons,['invalid_response']);
  }
});

test('supports references to newly created folders and preserves ordinary edit responses',async()=>{
  const actions=[
    {type:'create_folder',name:'Review',parentId:'school',ref:'review'},
    {type:'create_note',title:'Checklist',folderId:'@review',markdown:'- Review chapter 1'},
    {type:'move_note',noteId:'typed',folderId:'@review'},
  ];
  const result=await mockService(envelope(actions)).request({...base,prompt:'Create Review with Checklist and move Lecture notes into it.'});
  assert.ok(result.ok);
  assert.deepEqual(result.workspaceActions,actions);
  const paragraph={type:'paragraph',content:[{type:'text',text:'New paragraph',marks:[{type:'bold'}]}]};
  const edited=await mockService({reply:'Drafted.',placement:'append',blocks:[paragraph]}).request({...base,prompt:'Write a paragraph.'});
  assert.equal(edited.ok,true);
  assert.equal(edited.placement,'append');
  assert.deepEqual(edited.blocks,[paragraph]);
});

test('keeps quick greetings free of the workspace directory and note contents',async()=>{
  let checked=false;
  const service=mockService({reply:'Hi!',placement:'reply',blocks:[]},messages=>{
    assert.deepEqual(JSON.parse(messages.at(-1).content),{request:'Hi!',selected:false});
    assert.doesNotMatch(messages[0].content,/workspaceActions/);
    checked=true;
  });
  assert.equal((await service.request({...base,prompt:'Hi!'})).ok,true);
  assert.ok(checked);
});

test('reads handwritten notes before planning a new typed note from the reading',async()=>{
  let imageCalls=0,planCalls=0;
  const actions=[{type:'create_note',title:'Supply',markdown:'Supply rises with price.'}];
  const service=createAIService({credentials:{read:()=>({groq:'fixture'}),available:()=>true},fetch:async(url,options)=>{
    const messages=JSON.parse(options.body).messages;
    const input=messages.at(-1).content;
    if (Array.isArray(input)) {
      assert.ok(input.some(item=>item.type==='image_url'));
      imageCalls++;
      return Response.json({choices:[{message:{content:'Supply rises with price.'}}]});
    }
    assert.equal(JSON.parse(input).reference,'Supply rises with price.');
    planCalls++;
    return Response.json({choices:[{message:{content:JSON.stringify(envelope(actions))}}]});
  }});
  const result=await service.request({...base,prompt:'Make a new note summarizing this page',handwriting:{scope:'pages',pages:[{
    pageNumber:1,label:'Page 1',image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=',
  }]}});
  assert.equal(imageCalls,1);
  assert.equal(planCalls,1);
  assert.equal(result.ok,true);
  assert.deepEqual(result.workspaceActions,actions);
});

test('retries a prose-only completion for an explicit workspace command',async()=>{
  const actions=[{type:'create_notebook',title:'Exam',folderId:'school'}];
  let attempts=0;
  const service=createAIService({credentials:{read:()=>({groq:'fixture'})},fetch:async(_url,options)=>{
    const messages=JSON.parse(options.body).messages;
    assert.match(messages[0].content,/workspaceClarification/);
    const answer=++attempts===1?{reply:'I created your notebook.',placement:'reply',blocks:[]}:envelope(actions);
    return Response.json({choices:[{message:{content:JSON.stringify(answer)}}]});
  }});
  const result=await service.request({...base,prompt:'Make a notebook called Exam'});
  assert.equal(attempts,2);
  assert.deepEqual(result.workspaceActions,actions);
});

test('returns an explicit clarification and refuses to report unexecuted changes',async()=>{
  const prompt='Move a note to School';
  const question='Which note should I move?';
  const clarification=await mockService({...envelope([]),reply:'Wrong reply',workspaceClarification:question}).request({...base,prompt});
  assert.equal(clarification.ok,true);
  assert.equal(clarification.reply,question);
  const missing=await mockService({...envelope([]),reply:'I moved a note.'}).request({...base,prompt});
  assert.equal(missing.ok,false);
  assert.match(missing.message,/No workspace changes/i);
});

test('recognizes direct creation with casual phrasing without classifying chart insertion as workspace creation',()=>{
  const {workspaceOrganization}=require('./ai-workspace.cjs');
  assert.equal(workspaceOrganization('Could you create a notebook for economics?'),true);
  assert.equal(workspaceOrganization('Please set up a new empty folder called school'),true);
  assert.equal(workspaceOrganization('Make me a note about derivatives'),true);
  assert.equal(workspaceOrganization('Add a chart to my note'),false);
  assert.equal(workspaceOrganization('Summarize this notebook for me'),false);
});
