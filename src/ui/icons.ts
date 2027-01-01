/** Line icons, drawn on a 24×24 grid. */
const PATHS = {
    settings: 'M4 6h10m4 0h2M4 12h2m4 0h10M4 18h12m4 0h0M16 4v4M8 10v4m10 2v4',
    dice: 'M4 4h16v16H4zM9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01',
    folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    import: 'M12 3v12m-5-5 5 5 5-5M4 20h16',
    export: 'M12 15V3m-5 5 5-5 5 5M4 20h16',
    archive: 'M3 4h18v4H3zm2 4v12h14V8M10 12h4',
    check: 'M4 12l5 5L20 6',
    checks: 'M2 12l5 5L17 6m-5 10 1 1L23 6',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12 5 5',
    save: 'M5 3h11l5 5v13H3V3zm2 0v6h8V3M7 21v-7h10v7',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    play: 'M7 4l13 8-13 8z',
    restart: 'M4 12a8 8 0 1 0 3-6.2M7 2v4h4',
    forward: 'M4 5l8 7-8 7zm9 0 8 7-8 7z',
    help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7m0 3.2v.1',
    layers: 'M12 3l9 5-9 5-9-5zm-9 9 9 5 9-5M3 16l9 5 9-5',
    stats: 'M4 20V10m8 10V4m8 16v-7',
    plus: 'M12 5v14M5 12h14',
    trash: 'M4 7h16M9 7V4h6v3m-9 0 1 14h10l1-14',
    pin: 'M12 3a6 6 0 0 0-6 6c0 5 6 12 6 12s6-7 6-12a6 6 0 0 0-6-6zm0 4v4',
    select: 'M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4M11 4h2m-2 16h2M4 11v2m16-2v2',
    lock: 'M6 11h12v10H6zm2 0V7a4 4 0 0 1 8 0v4',
    latch: 'M7 8h10v8H7zm5-5v5m0 8v5',
    'align-left': 'M4 3v18M8 6h12v4H8zm0 8h7v4H8z',
    'align-center': 'M12 3v3m0 4v4m0 4v3M6 6h12v4H6zm3 8h6v4H9z',
    'align-right': 'M20 3v18M4 6h12v4H4zm5 8h7v4H9z',
    'align-top': 'M3 4h18M6 8h4v12H6zm8 0h4v7h-4z',
    'align-middle': 'M3 12h3m4 0h4m4 0h3M6 6h4v12H6zm8 3h4v6h-4z',
    'align-bottom': 'M3 20h18M6 4h4v12H6zm8 5h4v7h-4z',
    'distribute-x': 'M4 3v18M20 3v18M10 7h4v10h-4z',
    'distribute-y': 'M3 4h18M3 20h18M7 10h10v4H7z',
    // A dashed line with a triangle either side: what is there, and its copy.
    'mirror-vertical': 'M12 3v3m0 3v3m0 3v3m0 3v0M9 7v10H3zm6 0v10h6z',
    'mirror-horizontal': 'M3 12h3m3 0h3m3 0h3m3 0h0M7 9h10V3zm0 6h10v6z',
    cursor: 'M5 3l14 8-6 2-3 6z',
    circle: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
    arc: 'M17 5.7A8 8 0 1 1 7 5.7',
    line: 'M12 3v18',
    'l-stick': 'M7 3v13a4 4 0 0 0 4 4h8',
    'u-stick': 'M6 4v10a6 6 0 0 0 12 0V4',
    bezier: 'M3 18C7 2 17 2 21 18',
    composite: 'M4 4h7v7H4zm9 9h7v7h-7z',
};

export type IconName = keyof typeof PATHS;

export function icon(name: IconName): SVGSVGElement {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', PATHS[name]);
    svg.append(path);
    return svg;
}

/** An icon, a name and, at the far end, the shortcut. The name is in `.label`, so it can change alone. */
export function dress(element: HTMLElement, name: IconName, text: string, key = ''): void {
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = text;
    element.replaceChildren(icon(name), label);
    if (!key) return;
    const badge = document.createElement('kbd');
    badge.textContent = key;
    element.append(badge);
}

/** Dresses everything in the page that asks with `data-icon`, and `data-key` for its shortcut. */
export function dressPage(): void {
    for (const element of Array.from(document.querySelectorAll<HTMLElement>('[data-icon]'))) {
        dress(element, element.dataset.icon as IconName, element.textContent!.trim(), element.dataset.key);
    }
}
