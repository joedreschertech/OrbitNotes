import {createRoot} from 'react-dom/client';
import AccessGate from './AccessGate';
import './styles.css';
import {installAutoscroll} from './autoscroll';
import './autoscroll.css';
import './pwa';
const disposeAutoscroll=installAutoscroll(document);
if(import.meta.hot)import.meta.hot.dispose(disposeAutoscroll);
createRoot(document.getElementById('root')!).render(<AccessGate/>);
