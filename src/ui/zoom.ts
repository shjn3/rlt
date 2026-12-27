import type { Camera } from '../view/camera';
import { dialogOpen } from './dialog';

const STEP = 1.25;

/** Zoom buttons, keys and mouse wheel; Space or the middle button drags the view. */
export function bindZoom(camera: Camera, changed: () => void) {
    const canvas = camera.canvas;
    const label = document.getElementById('zoom-reset')!;
    let space = false;
    let last: { x: number; y: number } | null = null;

    const apply = () => {
        label.textContent = `${Math.round(camera.zoom * 100)}%`;
        changed();
    };
    const zoom = (factor: number, at?: MouseEvent) => {
        camera.zoomTo(camera.zoom * factor, at);
        apply();
    };
    const reset = () => {
        camera.reset();
        apply();
    };
    /** Whether a press drags the view rather than the board. */
    const takes = (event: PointerEvent) => event.button === 1 || (event.button === 0 && space);

    document.getElementById('zoom-in')!.onclick = () => zoom(STEP);
    document.getElementById('zoom-out')!.onclick = () => zoom(1 / STEP);
    label.onclick = reset;

    canvas.addEventListener('wheel', event => {
        event.preventDefault();
        zoom(Math.exp(-event.deltaY * 0.0015), event);
    }, { passive: false });
    canvas.addEventListener('pointerdown', event => {
        if (!takes(event)) return;
        // The middle button would start the browser's scrolling.
        event.preventDefault();
        canvas.setPointerCapture(event.pointerId);
        last = { x: event.clientX, y: event.clientY };
    });
    canvas.addEventListener('pointermove', event => {
        if (!last) return;
        camera.pan(event.clientX - last.x, event.clientY - last.y);
        last = { x: event.clientX, y: event.clientY };
        changed();
    });
    for (const type of ['pointerup', 'pointercancel'] as const) {
        canvas.addEventListener(type, () => { last = null; });
    }

    window.addEventListener('keydown', event => {
        if ((event.target as HTMLElement).matches('input, textarea, select')) return;
        if (event.ctrlKey || event.metaKey || dialogOpen()) return;
        if (event.code === 'Space') {
            event.preventDefault();
            space = true;
        }
        if (event.key === '+' || event.key === '=') zoom(STEP);
        if (event.key === '-') zoom(1 / STEP);
        if (event.key === '0') reset();
    });
    window.addEventListener('keyup', event => { if (event.code === 'Space') space = false; });
    window.addEventListener('blur', () => { space = false; });

    return { takes };
}
