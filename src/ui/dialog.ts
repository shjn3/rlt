/** The editor's own panels in place of the browser's alert and confirm. */
interface Panel {
    title: string;
    message?: string;
    /** The button that goes ahead. */
    ok?: string;
    /** A second button that backs out. Without one the panel only informs. */
    cancel?: string;
    /** Going ahead loses something: the button is red, and Cancel has the focus. */
    danger?: boolean;
}

function open({ title, message = '', ok = 'OK', cancel, danger }: Panel): Promise<boolean> {
    const dialog = document.createElement('dialog');
    dialog.className = 'ask';
    const form = document.createElement('form');
    form.method = 'dialog';
    const heading = document.createElement('h3');
    heading.textContent = title;
    const text = document.createElement('p');
    text.textContent = message;
    text.hidden = !message;
    const actions = document.createElement('div');
    const button = (label: string, value: string, className = '') => {
        const element = document.createElement('button');
        element.textContent = label;
        element.value = value;
        element.className = className;
        actions.append(element);
        return element;
    };
    const back = cancel ? button(cancel, '') : null;
    const go = button(ok, 'ok', danger ? 'danger' : 'primary');
    form.append(heading, text, actions);
    dialog.append(form);
    document.body.append(dialog);
    dialog.showModal();
    (danger && back ? back : go).focus();
    // Esc closes it with no value, which is the same as Cancel.
    return new Promise(resolve => dialog.addEventListener('close', () => {
        dialog.remove();
        resolve(dialog.returnValue === 'ok');
    }, { once: true }));
}

/** Asks before going ahead; false when it is cancelled. */
export const ask = (title: string, message: string, ok: string, danger = false): Promise<boolean> =>
    open({ title, message, ok, cancel: 'Cancel', danger });

/** Says something and waits for it to be closed. */
export async function tell(title: string, message = ''): Promise<void> {
    await open({ title, message });
}

/** While a panel is open, the keys belong to it. */
export const dialogOpen = (): boolean => !!document.querySelector('dialog[open]');
