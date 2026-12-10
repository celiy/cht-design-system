import {
    clampMovablePosition,
    computeCenteredPosition,
    isMovableAttrEnabled,
    isMovableContainer,
    parseMovableStartAt,
    resolveMovableContainer
} from "./movable.ts";

function assert(cond, label) {
    if (!cond) {
        throw new Error(label);
    }
}

function mockElement(attrs = {}, parent = null) {
    const children = [];
    const el = {
        parentElement: parent,
        children,
        getAttribute(name) {
            return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null;
        },
        querySelectorAll(selector) {
            const wantId = selector.includes("movable-id");
            const out = [];

            const visit = (node) => {
                for (const child of node.children) {
                    if (wantId && child.getAttribute("movable-id") !== null) {
                        out.push(child);
                    }

                    visit(child);
                }
            };

            visit(el);

            return out;
        }
    };

    if (parent) {
        parent.children.push(el);
    }

    return el;
}

// 1. parseMovableStartAt
const startAt = parseMovableStartAt("1000 500");
assert(startAt?.x === 1000 && startAt?.y === 500, "parses '1000 500'");

const commaStart = parseMovableStartAt(" 240, 120 ");
assert(commaStart?.x === 240 && commaStart?.y === 120, "parses '240, 120'");

const pxStart = parseMovableStartAt("80px 40px");
assert(pxStart?.x === 80 && pxStart?.y === 40, "parses '80px 40px'");

assert(parseMovableStartAt("") === null, "empty start-at is null");
assert(parseMovableStartAt("1000") === null, "single coordinate is null");
assert(parseMovableStartAt("abc def") === null, "non-numeric start-at is null");

// 2. computeCenteredPosition & clampMovablePosition
const centered = computeCenteredPosition(1920, 1080, 640, 480);
assert(centered.x === 640 && centered.y === 300, "centers 640x480 inside 1920x1080");

const oversized = computeCenteredPosition(400, 300, 640, 480);
assert(oversized.x === 0 && oversized.y === 0, "oversized element clamps center to 0,0");

const clamped = clampMovablePosition(1800, -40, 1920, 1080, 640, 480);
assert(clamped.x === 1280 && clamped.y === 0, "clamps drag within container bounds");

// 3. Attribute enabling
assert(isMovableAttrEnabled("") === true, "bare movable attribute is enabled");
assert(isMovableAttrEnabled("123") === true, "movable with id is enabled");
assert(isMovableAttrEnabled("false") === false, "movable='false' is disabled");
assert(isMovableAttrEnabled(null) === false, "missing movable is disabled");

// 4. Container & handle resolution
const root = mockElement();

// Case A: <div movable="id123" movable-id="id123">
const selfWithId = mockElement({ movable: "id123", "movable-id": "id123" }, root);
assert(isMovableContainer(selfWithId, root) === true, "self movable+movable-id is container");
assert(resolveMovableContainer(selfWithId, root) === selfWithId, "self movable+movable-id resolves to self");

// Case B: <Resizable movable-id="123"><div movable>titlebar</div></Resizable>
const resizableWin = mockElement({ "movable-id": "123" }, root);
const titlebar = mockElement({ movable: "" }, resizableWin);
assert(isMovableContainer(resizableWin, root) === true, "movable-id parent is container");
assert(isMovableContainer(titlebar, root) === false, "inner bare movable handle is NOT a container");
assert(resolveMovableContainer(titlebar, root) === resizableWin, "inner bare movable resolves to movable-id parent");

// Case C: <Resizable movable-id="456"><div movable="456">titlebar</div></Resizable>
const explicitWin = mockElement({ "movable-id": "456" }, root);
const explicitBar = mockElement({ movable: "456" }, explicitWin);
assert(isMovableContainer(explicitBar, root) === false, "inner explicit movable handle is NOT a container");
assert(resolveMovableContainer(explicitBar, root) === explicitWin, "inner explicit movable resolves to matching movable-id");

// Case D: standalone <div movable>
const standalone = mockElement({ movable: "" }, root);
assert(isMovableContainer(standalone, root) === true, "standalone bare movable is container");
assert(resolveMovableContainer(standalone, root) === standalone, "standalone bare movable resolves to self");

console.log("movable ok");
