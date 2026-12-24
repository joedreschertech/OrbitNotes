import { useState } from 'react';
import { Modal } from './Dialogs';
export function InsertTableDialog({ open, onClose, onInsert }: { open: boolean; onClose: () => void; onInsert: (rows: number, cols: number) => void }) {
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const valid = Number.isInteger(rows) && Number.isInteger(cols) && rows >= 1 && rows <= 20 && cols >= 1 && cols <= 20;
  return <Modal title="Insert table" description="Choose the size. Add or remove rows and columns later from the table’s right-click menu." open={open} onClose={onClose}>
    <form onSubmit={event => { event.preventDefault(); if (valid) onInsert(rows, cols); }}>
      <label className="field-label" htmlFor="table-rows">Rows</label>
      <input id="table-rows" className="form-input" type="number" min="1" max="20" value={rows} onChange={event => setRows(Number(event.target.value))} autoFocus />
      <label className="field-label" htmlFor="table-cols">Columns</label>
      <input id="table-cols" className="form-input" type="number" min="1" max="20" value={cols} onChange={event => setCols(Number(event.target.value))} />
      {!valid && <p className="form-error" role="alert">Choose 1–20 rows and columns.</p>}
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="primary-button" disabled={!valid}>Insert table</button></div>
    </form>
  </Modal>;
}
