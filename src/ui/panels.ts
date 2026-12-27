/** Side panels remember whether they were hidden. */
export function bindPanels(): void {
    for (const panel of Array.from(document.querySelectorAll<HTMLDetailsElement>('details.panel'))) {
        const key = `level-editor.${panel.id}.hidden`;
        panel.open = localStorage.getItem(key) !== '1';
        panel.addEventListener('toggle', () => localStorage.setItem(key, panel.open ? '0' : '1'));
    }
}
