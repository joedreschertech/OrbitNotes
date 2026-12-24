export const NOTE_ICON_IDS=['file-text','notebook','graduation-cap','book-open','pencil','calculator','chart-line','flask','atom','globe','languages','landmark','brain','code','music','palette'] as const;
export const NOTE_COLOR_IDS=['purple','blue','teal','green','amber','orange','rose','gray'] as const;
export type NoteIconId=typeof NOTE_ICON_IDS[number];
export type NoteColorId=typeof NOTE_COLOR_IDS[number];
export const DEFAULT_NOTE_ICON:NoteIconId='file-text';
export const DEFAULT_NOTE_COLOR:NoteColorId='purple';
export const isNoteIcon=(value:unknown):value is NoteIconId=>typeof value==='string'&&(NOTE_ICON_IDS as readonly string[]).includes(value);
export const isNoteColor=(value:unknown):value is NoteColorId=>typeof value==='string'&&(NOTE_COLOR_IDS as readonly string[]).includes(value);
