import { useEffect, useRef } from 'react';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { MathfieldElement } from 'mathlive';
MathfieldElement.fontsDirectory = new URL('fonts/', window.location.href).href;
MathfieldElement.soundsDirectory = null;

export function EquationView({ node, updateAttributes, selected, editor, getPos }: NodeViewProps) {
  const host = useRef<HTMLSpanElement>(null);
  const math = useRef<MathfieldElement | null>(null);
  const update = useRef(updateAttributes);
  update.current = updateAttributes;
  useEffect(() => {
    const field = new MathfieldElement();
    field.className = 'equation-field';
    field.setAttribute('aria-label', 'Equation. Type slash to create a fraction.');
    field.mathVirtualKeyboardPolicy = 'manual';
    field.smartFence = true;
    field.smartSuperscript = true;
    field.value = node.attrs.latex;
    const save = () => {
      const pos = getPos();
      if (typeof pos !== 'number' || editor.isDestroyed) return;
      const current = editor.state.doc.nodeAt(pos);
      if (current?.type.name === 'equation' && current.attrs.latex !== field.value) update.current({ latex: field.value });
    };
    field.addEventListener('input', save);
    field.addEventListener('change', save);
    field.addEventListener('focusout', save);
    window.addEventListener('beforeunload', save);
    const focusStorage = editor.storage.equation as { pendingFocusPosition: number | null };
    let finished = false;
    let focused = false;
    const initialFocus = () => {
      if (finished || focused || editor.isDestroyed || !field.isConnected) return;
      const pos = getPos();
      const selection = editor.state.selection;
      if (focusStorage.pendingFocusPosition !== pos) return;
      if (typeof pos !== 'number' || !selection.empty || selection.from !== pos + node.nodeSize) { finished = true; return; }
      if (!node.attrs.latex || node.attrs.latex.includes('placeholder')) {
        const sink = field.shadowRoot?.querySelector<HTMLElement>('[part="keyboard-sink"]');
        if (!sink) return;
        focusStorage.pendingFocusPosition = null;
        // Mathlive.focus() queues a 60 ms focus transfer. Focus its input first so
        // a rapid Escape changes the active element and cancels that transfer.
        focused = true; sink.focus(); field.focus(); field.executeCommand('moveToMathfieldStart'); field.executeCommand('moveToNextPlaceholder');
      }
    };
    const finish = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' && event.key !== 'Enter') return;
      finished = true;
      if (focusStorage.pendingFocusPosition === getPos()) focusStorage.pendingFocusPosition = null;
      event.preventDefault();
      event.stopPropagation();
      save();
      const pos = getPos();
      if (typeof pos === 'number') { editor.commands.setTextSelection(pos + node.nodeSize); editor.view.focus(); }
    };
    const cancelPendingOnKey = (event: KeyboardEvent) => {
      if (finished || !['Escape', 'Enter'].includes(event.key)) return;
      if (event.composedPath().includes(field)) return;
      const target = event.target;
      const pos = getPos();
      if (!(target instanceof Node) || !editor.view.dom.contains(target) || typeof pos !== 'number') return;
      const selection = editor.state.selection;
      if (!selection.empty || selection.from !== pos + node.nodeSize) return;
      finish(event);
    };
    const cancelPendingOnPointer = (event: PointerEvent) => {
      if (!event.composedPath().includes(field)) finished = true;
    };
    window.addEventListener('keydown', cancelPendingOnKey, true);
    window.addEventListener('pointerdown', cancelPendingOnPointer, true);
    // Capture before Mathlive’s shadow input handles Escape as a mode switch.
    field.addEventListener('keydown', finish, true);
    field.addEventListener('mount', initialFocus, { once: true });
    host.current?.append(field);
    math.current = field;
    const frame = requestAnimationFrame(initialFocus);
    return () => {
      finished = true; cancelAnimationFrame(frame); field.removeEventListener('mount', initialFocus);
      window.removeEventListener('keydown', cancelPendingOnKey, true);
      window.removeEventListener('pointerdown', cancelPendingOnPointer, true);
      field.removeEventListener('input', save);
      field.removeEventListener('change', save);
      field.removeEventListener('focusout', save);
      window.removeEventListener('beforeunload', save);
      field.removeEventListener('keydown', finish, true);
      field.remove();
    };
  }, []);
  useEffect(() => {
    if (math.current && document.activeElement !== math.current && math.current.value !== node.attrs.latex) math.current.value = node.attrs.latex;
  }, [node.attrs.latex]);
  return <NodeViewWrapper as="span" className={`equation-wrap ${selected ? 'is-selected' : ''}`} contentEditable={false} data-display={String(Boolean(node.attrs.display))}>
    <span ref={host} />

  </NodeViewWrapper>;
}
