export interface Point { x: number; y: number }

/** The game's design resolution. Level coordinates are relative to its centre, y up. */
export const DESIGN = { width: 1080, height: 1920 };

/** Fits the design screen into the canvas and converts between the two. */
export class Camera {
    static readonly MIN_ZOOM = 0.5;
    static readonly MAX_ZOOM = 6;
    scale = 1;
    /** 1 fits the whole design screen. */
    zoom = 1;
    /** How far the view is dragged from the centre, in screen pixels. */
    private offset = { x: 0, y: 0 };
    private width = 1;
    private height = 1;

    constructor(readonly canvas: HTMLCanvasElement) { }

    fit(): CanvasRenderingContext2D {
        const ratio = window.devicePixelRatio || 1;
        const { width, height } = this.canvas.getBoundingClientRect();
        this.width = width;
        this.height = height;
        this.canvas.width = Math.round(width * ratio);
        this.canvas.height = Math.round(height * ratio);
        this.scale = Math.min(width / DESIGN.width, height / DESIGN.height) * 0.96 * this.zoom;
        const context = this.canvas.getContext('2d')!;
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.clearRect(0, 0, width, height);
        context.translate(width / 2 + this.offset.x, height / 2 + this.offset.y);
        context.scale(this.scale, -this.scale);
        return context;
    }

    /** Zooms keeping what is under `at` in place; without it, the middle of the canvas. */
    zoomTo(zoom: number, at?: { clientX: number; clientY: number }): void {
        const next = Math.max(Camera.MIN_ZOOM, Math.min(Camera.MAX_ZOOM, zoom));
        const box = this.canvas.getBoundingClientRect();
        const x = at ? at.clientX - box.left - box.width / 2 : 0;
        const y = at ? at.clientY - box.top - box.height / 2 : 0;
        const ratio = next / this.zoom;
        this.scale *= ratio;
        this.offset = { x: x - (x - this.offset.x) * ratio, y: y - (y - this.offset.y) * ratio };
        this.zoom = next;
    }

    pan(dx: number, dy: number): void {
        this.offset = { x: this.offset.x + dx, y: this.offset.y + dy };
    }

    reset(): void {
        this.zoom = 1;
        this.offset = { x: 0, y: 0 };
    }

    toLevel(event: PointerEvent): Point {
        const box = this.canvas.getBoundingClientRect();
        return {
            x: (event.clientX - box.left - this.width / 2 - this.offset.x) / this.scale,
            y: -(event.clientY - box.top - this.height / 2 - this.offset.y) / this.scale,
        };
    }
}
