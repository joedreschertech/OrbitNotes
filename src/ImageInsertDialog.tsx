import { useState } from 'react';
import { FileImage, Images } from 'lucide-react';
import { Modal } from './Dialogs';
import './image-insert.css';
export function ImageInsertDialog({ open, busy, error, onClose, onChoose, onURL }: {
  open: boolean; busy: boolean; error: string; onClose: () => void; onChoose: (photos: boolean) => void; onURL: (url: string) => void;
}) {
  const [url, setURL] = useState('');
  const photos=window.joeDesktop?.pickPhotos && navigator.platform.startsWith("Mac");
  return <Modal title="Insert images" description="Choose a photo or file, paste an image link, or drag images straight into your note." open={open} onClose={onClose}>
    <div className="image-source-options">
      {photos&&<button type="button" className="secondary-button" disabled={busy} onClick={() => onChoose(true)}><Images size={22} />Photos</button>}
      <button type="button" className="secondary-button" disabled={busy} onClick={() => onChoose(false)}><FileImage size={22} />Choose files</button>
    </div>
    <p className="image-import-hint">{photos&&"Photos opens your Mac photo library. "}Files supports PNG, JPEG, WebP and GIF, up to 2 MB each.</p>
    <form onSubmit={event => { event.preventDefault(); onURL(url); }}>
      <label className="field-label" htmlFor="image-import-url">Image link</label>
      <input className="form-input" id="image-import-url" placeholder="https://…/image.webp" value={url} onChange={event => setURL(event.target.value)} disabled={busy} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions"><button className="secondary-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={busy || !url.trim()}>{busy ? 'Importing…' : 'Insert image'}</button></div>
    </form>
  </Modal>;
}
