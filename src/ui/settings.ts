import { dialogOpen } from './dialog';

const KEY = 'level-editor.ui-scale';
const SIZES = [90, 100, 115, 130, 150, 175];

/**
 * How large the panels, text and controls are. The board is left out: it has its own zoom, and it fills
 * whatever room the panels leave.
 */
export function bindSettings(changed: () => void) {
    const dialog = document.getElementById('settings') as HTMLDialogElement;
    let size = Number(localStorage.getItem(KEY));
    if (!SIZES.includes(size)) size = 100;

    const apply = () => {
        document.documentElement.style.setProperty('--ui', String(size / 100));
        for (const button of buttons) button.setAttribute('aria-pressed', String(Number(button.value) === size));
    };
    const buttons = SIZES.map(option => {
        const button = document.createElement('button');
        // A plain button would submit the form and close the panel.
        button.type = 'button';
        button.value = String(option);
        button.textContent = `${option}%`;
        button.onclick = () => {
            size = option;
            localStorage.setItem(KEY, String(size));
            apply();
            changed();
        };
        return button;
    });
    document.getElementById('ui-sizes')!.append(...buttons);
    document.getElementById('open-settings')!.onclick = () => { if (!dialogOpen()) dialog.showModal(); };
    apply();

    return {
        /** 1 at the normal size; what is drawn on the board as text grows by it. */
        get scale(): number { return size / 100; },
    };
}
