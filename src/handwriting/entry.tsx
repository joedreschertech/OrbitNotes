import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import {validateNotebook} from './model';
import {resolveNotebookHost} from './embed-types';
import './styles.css';
import './extras.css';
import './writing-flow.css';
import './embed.css';

// Independently authored JoeWrites engine is embedded here without its standalone
// notebook store. Each iframe holds exactly one parent-owned OrbitNotes notebook.
const root=createRoot(document.getElementById('root')!);
try{
 const token=decodeURIComponent(location.hash.slice(1));
 const host=resolveNotebookHost(window.parent,token);
 validateNotebook(host.load());
 window.__joeNotebookHost=host;
 const theme=()=>{document.documentElement.dataset.theme=host.theme;};
 theme();window.addEventListener('joenotes-notebook-theme',theme);
 root.render(<React.StrictMode><App/></React.StrictMode>);
}catch(cause){
 root.render(<main className="embedded-recovery" role="alert"><h1>Notebook unavailable</h1><p>{cause instanceof Error?cause.message:'Reopen this notebook from OrbitNotes.'}</p></main>);
}
