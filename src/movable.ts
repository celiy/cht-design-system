/**
 * Movable elements module
 * This module turns elements with `movable` / `movable-id` attributes into draggable floating containers.
 */

export type MovablePoint = {
    x: number;
    y: number;
};

type ContainerState = {
    userMoved: boolean;
    startAtRaw: string | null;
    lastAutoWidth: number;
    lastAutoHeight: number;
};

type ActiveDrag = {
    container: HTMLElement;
    startX: number;
    startY: number;
    startLeft: number;
    startTop: number;
};

const MOVABLE_BOX_ATTR = "data-cht-movable-box";
const BASE_MOVABLE_Z_INDEX = 30;
const INTERACTIVE_SELECTOR = "button, a, input, textarea, select, [role='button'], [data-no-drag]";

const containers = new Map<HTMLElement, ContainerState>();
const stackOrder: HTMLElement[] = [];

let activeDrag: ActiveDrag | null = null;
let started = false;

/**
 * Checks whether a `movable` attribute value is enabled (not absent and not `"false"`).
 * @param {string | null} value Raw attribute value
 * @returns {boolean} True when enabled
 */
export function isMovableAttrEnabled(value: string | null): boolean {
    return value !== null && value.trim().toLowerCase() !== "false";
}

/**
 * Parses `movable-start-at="1000 500"` (or `"1000, 500"`, `"1000px 500px"`) into `{ x, y }`.
 * @param {string | null | undefined} raw Raw attribute string
 * @returns {MovablePoint | null} Parsed coordinates or null when unset/invalid
 */
export function parseMovableStartAt(raw: string | null | undefined): MovablePoint | null {
    if (!raw) {
        return null;
    }

    const parts = raw
        .trim()
        .split(/[\s,]+/)
        .filter(Boolean);

    if (parts.length < 2) {
        return null;
    }

    const clean = (token: string | undefined): number => {
        if (!token) {
            return Number.NaN;
        }

        return Number(token.replace(/px$/i, ""));
    };

    const x = clean(parts[0]);
    const y = clean(parts[1]);

    if (!Number.isFinite(x) || !Number.isFinite(y)) {
        return null;
    }

    return {
        x: Math.round(x),
        y: Math.round(y)
    };
}

/**
 * Computes the centered top-left coordinates inside a containing box.
 * @param {number} boundsWidth Containing box width
 * @param {number} boundsHeight Containing box height
 * @param {number} elWidth Element width
 * @param {number} elHeight Element height
 * @returns {MovablePoint} Centered coordinates clamped to >= 0
 */
export function computeCenteredPosition(
    boundsWidth: number,
    boundsHeight: number,
    elWidth: number,
    elHeight: number
): MovablePoint {
    return {
        x: Math.max(0, Math.round((boundsWidth - elWidth) / 2)),
        y: Math.max(0, Math.round((boundsHeight - elHeight) / 2))
    };
}

/**
 * Clamps dragged coordinates so the floating element stays within its containing box.
 * @param {number} x Candidate left coordinate
 * @param {number} y Candidate top coordinate
 * @param {number} boundsWidth Containing box width
 * @param {number} boundsHeight Containing box height
 * @param {number} elWidth Element width
 * @param {number} elHeight Element height
 * @returns {MovablePoint} Clamped coordinates
 */
export function clampMovablePosition(
    x: number,
    y: number,
    boundsWidth: number,
    boundsHeight: number,
    elWidth: number,
    elHeight: number
): MovablePoint {
    const maxX = Math.max(0, boundsWidth - elWidth);
    const maxY = Math.max(0, boundsHeight - elHeight);

    return {
        x: Math.min(Math.max(0, Math.round(x)), maxX),
        y: Math.min(Math.max(0, Math.round(y)), maxY)
    };
}

function findByMovableId(id: string, scope: ParentNode | null): HTMLElement | null {
    if (!scope) {
        return null;
    }

    const nodes = scope.querySelectorAll<HTMLElement>("[movable-id]");

    for (const node of nodes) {
        if ((node.getAttribute("movable-id") ?? "").trim() === id) {
            return node;
        }
    }

    return null;
}

function findNearestMovableIdAncestor(el: HTMLElement, expectedId?: string): HTMLElement | null {
    let node: HTMLElement | null = el;

    while (node) {
        const candidate = (node.getAttribute("movable-id") ?? "").trim();

        if (candidate !== "" && (expectedId === undefined || candidate === expectedId)) {
            return node;
        }

        node = node.parentElement;
    }

    return null;
}

/**
 * Resolves which floating container a `[movable]` drag handle controls.
 * @param {HTMLElement} handle Element carrying the `movable` attribute
 * @param {ParentNode} [root] Search root fallback (defaults to `document`)
 * @returns {HTMLElement | null} Target floating container, or null when unbound
 */
export function resolveMovableContainer(
    handle: HTMLElement,
    root?: ParentNode
): HTMLElement | null {
    const raw = handle.getAttribute("movable");

    if (!isMovableAttrEnabled(raw)) {
        return null;
    }

    const id = (raw ?? "").trim();

    if (id !== "") {
        const ancestorMatch = findNearestMovableIdAncestor(handle, id);

        if (ancestorMatch) {
            return ancestorMatch;
        }

        const siblingScopeMatch = findByMovableId(id, handle.parentElement);

        if (siblingScopeMatch) {
            return siblingScopeMatch;
        }

        const fallbackRoot = root ?? (typeof document !== "undefined" ? document : null);
        const docMatch = findByMovableId(id, fallbackRoot);

        if (docMatch) {
            return docMatch;
        }

        if (id.toLowerCase() === "true") {
            return findNearestMovableIdAncestor(handle) ?? handle;
        }

        return null;
    }

    return findNearestMovableIdAncestor(handle) ?? handle;
}

/**
 * Checks whether an element is itself a floating movable container (rather than an inner handle).
 * @param {HTMLElement} el Candidate element
 * @param {ParentNode} [root] Optional root scope
 * @returns {boolean} True when `el` should float with `position: absolute`
 */
export function isMovableContainer(el: HTMLElement, root?: ParentNode): boolean {
    const ownId = (el.getAttribute("movable-id") ?? "").trim();

    if (ownId !== "") {
        return true;
    }

    if (!isMovableAttrEnabled(el.getAttribute("movable"))) {
        return false;
    }

    return resolveMovableContainer(el, root) === el;
}

function getContainingSize(el: HTMLElement): { width: number; height: number } {
    const parent = el.offsetParent as HTMLElement | null;

    if (parent && parent !== document.body && parent !== document.documentElement) {
        return {
            width: parent.clientWidth,
            height: parent.clientHeight
        };
    }

    if (
        typeof document !== "undefined" &&
        typeof window !== "undefined" &&
        parent === document.body &&
        window.getComputedStyle(document.body).position !== "static" &&
        document.body.clientHeight > 0
    ) {
        return {
            width: document.body.clientWidth,
            height: document.body.clientHeight
        };
    }

    return {
        width: typeof window !== "undefined" ? window.innerWidth : 0,
        height: typeof window !== "undefined" ? window.innerHeight : 0
    };
}

function resolveStartAtRaw(container: HTMLElement): string | null {
    const direct = container.getAttribute("movable-start-at");

    if (direct && direct.trim() !== "") {
        return direct;
    }

    const innerHandles = container.querySelectorAll<HTMLElement>("[movable][movable-start-at]");

    for (const handle of innerHandles) {
        if (resolveMovableContainer(handle) === container) {
            const candidate = handle.getAttribute("movable-start-at");

            if (candidate && candidate.trim() !== "") {
                return candidate;
            }
        }
    }

    return null;
}

function syncZIndices(): void {
    for (let i = stackOrder.length - 1; i >= 0; i--) {
        const node = stackOrder[i];

        if (!node || !node.isConnected || !containers.has(node)) {
            stackOrder.splice(i, 1);
        }
    }

    for (let i = 0; i < stackOrder.length; i++) {
        const node = stackOrder[i];

        if (node) {
            node.style.zIndex = String(BASE_MOVABLE_Z_INDEX + i);
        }
    }
}

function bringToFront(container: HTMLElement): void {
    const existingIdx = stackOrder.indexOf(container);

    if (existingIdx !== -1) {
        stackOrder.splice(existingIdx, 1);
    }

    stackOrder.push(container);
    syncZIndices();
}

function applyCenteredPosition(container: HTMLElement, state: ContainerState): void {
    const bounds = getContainingSize(container);
    const width = container.offsetWidth;
    const height = container.offsetHeight;
    const pos = computeCenteredPosition(bounds.width, bounds.height, width, height);

    container.style.left = `${pos.x}px`;
    container.style.top = `${pos.y}px`;
    state.lastAutoWidth = width;
    state.lastAutoHeight = height;
}

function teardownContainer(el: HTMLElement): void {
    if (!containers.has(el)) {
        return;
    }

    containers.delete(el);
    el.removeAttribute(MOVABLE_BOX_ATTR);
    el.style.position = "";
    el.style.left = "";
    el.style.top = "";
    el.style.zIndex = "";
    syncZIndices();
}

function initOrSyncContainer(el: HTMLElement): void {
    el.setAttribute(MOVABLE_BOX_ATTR, "");
    el.style.position = "absolute";

    const startAtRaw = resolveStartAtRaw(el);
    const existing = containers.get(el);

    if (!existing) {
        const state: ContainerState = {
            userMoved: false,
            startAtRaw,
            lastAutoWidth: 0,
            lastAutoHeight: 0
        };

        containers.set(el, state);
        bringToFront(el);

        const explicit = parseMovableStartAt(startAtRaw);

        if (explicit) {
            el.style.left = `${explicit.x}px`;
            el.style.top = `${explicit.y}px`;

            return;
        }

        applyCenteredPosition(el, state);

        if (typeof window !== "undefined") {
            window.requestAnimationFrame(() => {
                const current = containers.get(el);

                if (
                    !current ||
                    !el.isConnected ||
                    current.userMoved ||
                    parseMovableStartAt(resolveStartAtRaw(el))
                ) {
                    return;
                }

                if (
                    el.offsetWidth !== current.lastAutoWidth ||
                    el.offsetHeight !== current.lastAutoHeight
                ) {
                    applyCenteredPosition(el, current);
                }
            });
        }

        return;
    }

    if (startAtRaw !== existing.startAtRaw) {
        existing.startAtRaw = startAtRaw;
        const explicit = parseMovableStartAt(startAtRaw);

        if (explicit) {
            el.style.left = `${explicit.x}px`;
            el.style.top = `${explicit.y}px`;
        }
    }
}

/**
 * Scans `root` and initializes or updates any movable containers.
 * @param {ParentNode} [root] Root node to scan (defaults to `document`)
 * @returns {void}
 */
export function applyMovableLayout(root?: ParentNode): void {
    if (typeof document === "undefined") {
        return;
    }

    const scope = root ?? document;

    for (const tracked of [...containers.keys()]) {
        if (!tracked.isConnected || !isMovableContainer(tracked)) {
            teardownContainer(tracked);
        }
    }

    const candidates = scope.querySelectorAll<HTMLElement>("[movable-id], [movable]");

    for (const el of candidates) {
        if (isMovableContainer(el)) {
            initOrSyncContainer(el);
        } else if (containers.has(el)) {
            teardownContainer(el);
        }
    }
}

function readPixelStyle(inlineValue: string, fallback: number): number {
    const parsed = Number.parseFloat(inlineValue);

    return Number.isFinite(parsed) ? parsed : fallback;
}

function findTrackedAncestor(target: Element): HTMLElement | null {
    let node: Element | null = target;

    while (node) {
        if (node instanceof HTMLElement && containers.has(node)) {
            return node;
        }

        node = node.parentElement;
    }

    return null;
}

function onWindowPointerMove(event: PointerEvent): void {
    if (!activeDrag) {
        return;
    }

    const { container, startX, startY, startLeft, startTop } = activeDrag;

    if (!container.isConnected) {
        stopActiveDrag();

        return;
    }

    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    const bounds = getContainingSize(container);
    const next = clampMovablePosition(
        startLeft + dx,
        startTop + dy,
        bounds.width,
        bounds.height,
        container.offsetWidth,
        container.offsetHeight
    );

    container.style.left = `${next.x}px`;
    container.style.top = `${next.y}px`;
}

function stopActiveDrag(): void {
    if (typeof window !== "undefined") {
        window.removeEventListener("pointermove", onWindowPointerMove);
        window.removeEventListener("pointerup", stopActiveDrag);
        window.removeEventListener("pointercancel", stopActiveDrag);
    }

    if (typeof document !== "undefined" && document.body) {
        document.body.style.userSelect = "";
        document.body.style.cursor = "";
    }

    activeDrag = null;
}

function onDocumentPointerDown(event: PointerEvent): void {
    if (event.button !== 0) {
        return;
    }

    const target = event.target instanceof Element ? event.target : null;

    if (!target) {
        return;
    }

    const clickedWindow = findTrackedAncestor(target);

    if (clickedWindow) {
        bringToFront(clickedWindow);
    }

    const handle = target.closest<HTMLElement>("[movable]");

    if (!handle || !isMovableAttrEnabled(handle.getAttribute("movable"))) {
        return;
    }

    const interactive = target.closest(INTERACTIVE_SELECTOR);

    if (
        interactive &&
        interactive !== handle &&
        handle.contains(interactive) &&
        !interactive.hasAttribute("movable")
    ) {
        return;
    }

    const container = resolveMovableContainer(handle);

    if (!container) {
        return;
    }

    initOrSyncContainer(container);
    bringToFront(container);

    const state = containers.get(container);

    if (state) {
        state.userMoved = true;
    }

    event.preventDefault();

    stopActiveDrag();
    activeDrag = {
        container,
        startX: event.clientX,
        startY: event.clientY,
        startLeft: readPixelStyle(container.style.left, container.offsetLeft),
        startTop: readPixelStyle(container.style.top, container.offsetTop)
    };

    if (document.body) {
        document.body.style.userSelect = "none";
        document.body.style.cursor = "move";
    }

    window.addEventListener("pointermove", onWindowPointerMove);
    window.addEventListener("pointerup", stopActiveDrag);
    window.addEventListener("pointercancel", stopActiveDrag);
}

/**
 * Starts the global observer and delegated drag handlers for `movable` / `movable-id`.
 * @returns {void}
 */
export function startMovableObserver(): void {
    if (started || typeof document === "undefined" || typeof window === "undefined") {
        return;
    }

    started = true;

    let raf = 0;

    const schedule = () => {
        if (raf) {
            return;
        }

        raf = window.requestAnimationFrame(() => {
            raf = 0;
            applyMovableLayout();
        });
    };

    const boot = () => {
        applyMovableLayout();
        document.addEventListener("pointerdown", onDocumentPointerDown);

        if (typeof MutationObserver !== "undefined") {
            const observer = new MutationObserver(schedule);

            observer.observe(document.body, {
                subtree: true,
                childList: true,
                attributes: true,
                attributeFilter: ["movable", "movable-id", "movable-start-at"]
            });
        }
    };

    if (document.body) {
        boot();

        return;
    }

    document.addEventListener("DOMContentLoaded", boot, { once: true });
}
