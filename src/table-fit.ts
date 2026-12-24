/** Display-only scaling keeps table columns and text together without changing saved content. */
export function fitTable(wrapper: HTMLElement, table: HTMLTableElement): () => void {
  let frame = 0;
  let disposed = false;
  const measure = () => {
    frame = 0;
    if (disposed || !wrapper.isConnected || wrapper.clientWidth === 0) return;
    const columns = Array.from(table.querySelectorAll('colgroup > col'));
    const resizedWidth = columns.reduce((total, column) => total + (parseFloat((column as HTMLElement).style.width) || 0), 0);
    const width = Math.max(740, resizedWidth);
    const scale = Math.min(1, wrapper.clientWidth / width);
    table.style.setProperty('--table-render-width', `${width}px`);
    table.style.setProperty('--table-fit-scale', `${scale}`);
  };
  const schedule = () => {
    if (!disposed && !frame) frame = requestAnimationFrame(measure);
  };
  const resize = new ResizeObserver(schedule);
  resize.observe(wrapper);
  const columns = new MutationObserver(schedule);
  const colgroup = table.querySelector('colgroup');
  if (colgroup) columns.observe(colgroup, { attributes: true, childList: true, subtree: true, attributeFilter: ['style', 'span'] });
  schedule();
  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    resize.disconnect();
    columns.disconnect();
  };
}
