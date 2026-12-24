import {FileText,Notebook,GraduationCap,BookOpen,Pencil,Calculator,ChartLine,FlaskConical,Atom,Globe,Languages,Landmark,Brain,Code,Music,Palette,type LucideIcon} from 'lucide-react';
import {DEFAULT_NOTE_ICON,DEFAULT_NOTE_COLOR,isNoteIcon,isNoteColor,type NoteIconId,type NoteColorId} from './note-identity';
import './note-identity.css';
export const NOTE_ICONS:{id:NoteIconId;label:string;Icon:LucideIcon}[]=[
 {id:'file-text',label:'Note',Icon:FileText},{id:'notebook',label:'Notebook',Icon:Notebook},
 {id:'graduation-cap',label:'School',Icon:GraduationCap},{id:'book-open',label:'Reading',Icon:BookOpen},
 {id:'pencil',label:'Writing',Icon:Pencil},{id:'calculator',label:'Math',Icon:Calculator},
 {id:'chart-line',label:'Economics',Icon:ChartLine},{id:'flask',label:'Chemistry',Icon:FlaskConical},
 {id:'atom',label:'Physics',Icon:Atom},{id:'globe',label:'Geography',Icon:Globe},
 {id:'languages',label:'Languages',Icon:Languages},{id:'landmark',label:'History',Icon:Landmark},
 {id:'brain',label:'Psychology',Icon:Brain},{id:'code',label:'Computer science',Icon:Code},
 {id:'music',label:'Music',Icon:Music},{id:'palette',label:'Art',Icon:Palette},
];
export const NOTE_COLORS:{id:NoteColorId;label:string;color:string}[]=[
 {id:'purple',label:'Purple',color:'#ac8ddb'},{id:'blue',label:'Blue',color:'#80a9eb'},
 {id:'teal',label:'Teal',color:'#65bdb7'},{id:'green',label:'Green',color:'#94bc80'},
 {id:'amber',label:'Amber',color:'#d4b66c'},{id:'orange',label:'Orange',color:'#d89a72'},
 {id:'rose',label:'Rose',color:'#d68fa9'},{id:'gray',label:'Gray',color:'#a3a5ae'},
];
type Identity={icon?:string;iconColor?:string;kind?:string};
export function NoteIcon({note,size=16,className=''}:{note:Identity;size?:number;className?:string}){
 const icon=isNoteIcon(note.icon)?note.icon:note.kind==='notebook'?'notebook':DEFAULT_NOTE_ICON;
 const color=isNoteColor(note.iconColor)?note.iconColor:DEFAULT_NOTE_COLOR;
 const Icon=NOTE_ICONS.find(item=>item.id===icon)!.Icon;
 return <Icon size={size} className={`note-identity-icon ${className}`} style={{color:NOTE_COLORS.find(item=>item.id===color)!.color}} data-note-icon={icon} data-note-color={color} aria-hidden="true"/>;
}
export function NoteIconPicker({icon,iconColor,onChange}:{icon:NoteIconId;iconColor:NoteColorId;onChange:(value:{icon:NoteIconId;iconColor:NoteColorId})=>void}){
 return <div className="note-identity-picker"><fieldset><legend>Icon</legend><div className="note-icon-grid">{NOTE_ICONS.map(item=><button key={item.id} type="button" className="note-icon-choice" aria-label={`${item.label} icon`} aria-pressed={icon===item.id} onClick={()=>onChange({icon:item.id,iconColor})}><NoteIcon note={{icon:item.id,iconColor}} size={21}/></button>)}</div></fieldset><fieldset><legend>Icon color</legend><div className="note-color-grid">{NOTE_COLORS.map(item=><button key={item.id} type="button" className="note-color-choice" aria-label={`${item.label} icon color`} aria-pressed={iconColor===item.id} onClick={()=>onChange({icon,iconColor:item.id})}><span style={{backgroundColor:item.color}}/></button>)}</div></fieldset></div>;
}
