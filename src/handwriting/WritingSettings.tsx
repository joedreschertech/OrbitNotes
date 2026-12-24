import type {Settings} from './types';
import {PenPreferences} from './PenPreferences';

export type WritingSettingsProps={settings:Settings;onChange:(patch:Partial<Settings>)=>void;onClose?:()=>void};
function Toggle({title,detail,value,onChange}:{title:string;detail:string;value:boolean;onChange:(value:boolean)=>void}){
 return <label className="writing-setting-toggle"><span>{title}<small>{detail}</small></span><input type="checkbox" checked={value} onChange={event=>onChange(event.target.checked)}/></label>;
}
export function WritingSettings({settings,onChange}:WritingSettingsProps){
 const smoothing=Math.round(settings.stabilization/.85*100);
 return <div className="writing-settings">
  <p className="writing-settings-intro">Set the feel of your Apple Pencil. Stabilization is remembered for each pen style and writing tool.</p>
  <h3>Stroke feel</h3>
  <label className="writing-setting-range"><span>Stroke stabilization <output>{smoothing}%</output></span><input aria-label="Stroke stabilization" type="range" min="0" max="100" value={smoothing} onChange={event=>onChange({stabilization:Number(event.target.value)*.85/100})}/><small>Reduce small shakes in your line. Lower settings follow your Pencil more closely.</small></label>
  <PenPreferences settings={settings} onChange={onChange}/>
  <h3>Writing gestures</h3>
  <Toggle title="Scribble to erase" detail="Scratch back and forth or make three or more connected circular loops to erase the handwriting they touch. Undo brings it back." value={settings.scribbleErase} onChange={value=>onChange({scribbleErase:value})}/>
  <Toggle title="Circle to lasso" detail="Draw a closed circle, lift your Pencil, then hold inside until the selection completes." value={settings.circleLasso} onChange={value=>onChange({circleLasso:value})}/>
  <Toggle title="Draw and hold" detail="Pause at the end to snap a line, angle, arrow or closed shape. Keep dragging to resize the same shape." value={settings.holdToShape} onChange={value=>onChange({holdToShape:value})}/>
  <h3>Apple Pencil & fingers</h3>
  <Toggle title="Apple Pencil only" detail="Your Pencil writes. Fingers scroll the page and can still use the controls." value={settings.stylusOnly} onChange={value=>onChange({stylusOnly:value,fingerPan:true})}/>
  <p className="writing-settings-note">If rapid Pencil strokes still go missing, try turning off Scribble in iPad Settings → Apple Pencil → Scribble. iPadOS handwriting-to-text is separate from OrbitNotes’ scribble-to-erase gesture, which can stay on.</p>
  <Toggle title="Return after erasing" detail="Automatically switch back to the previous writing tool after using the eraser." value={settings.autoDeselectEraser} onChange={value=>onChange({autoDeselectEraser:value})}/>
  <p className="writing-settings-note">Handwriting saves with this OrbitNotes notebook. Keep an editable backup for an extra copy of your pages.</p>
 </div>;
}
