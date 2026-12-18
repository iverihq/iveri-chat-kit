import { afterEach, describe, expect, it } from 'vitest';

import { placePopover } from './popover-fit.js';

interface Rect {
    top: number;
    left: number;
    width: number;
    height: number;
}

const boxOf = (rect: Rect): DOMRect => ({
    ...rect,
    x: rect.left,
    y: rect.top,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    toJSON: () => rect,
});

/** A thread 375 wide that scrolls, as it is on a phone, and a trigger inside it at `anchor`. */
function setUp(anchor: Rect, thread: Rect = { top: 64, left: 0, width: 375, height: 560 }): HTMLElement {
    const scroller = document.createElement('div');
    scroller.style.overflowY = 'auto';
    scroller.getBoundingClientRect = () => boxOf(thread);
    const trigger = document.createElement('button');
    trigger.getBoundingClientRect = () => boxOf(anchor);
    scroller.append(trigger);
    document.body.append(scroller);

    return trigger;
}

afterEach(() => {
    document.body.replaceChildren();
});

describe('a message menu on a phone', () => {
    it('opens whole where it fits, unmoved', () => {
        const trigger = setUp({ top: 400, left: 300, width: 32, height: 32 });

        expect(placePopover(trigger, { width: 224, height: 200 }, { vertical: 'above', align: 'end' })).toEqual({
            vertical: 'above',
            align: 'end',
            maxHeight: null,
            shiftX: 0,
        });
    });

    it('scrolls inside itself when neither side of the thread has room for every entry', () => {
        // 130 above the trigger and 398 below: it opens below and is held to what is there.
        const trigger = setUp({ top: 194, left: 300, width: 32, height: 32 });
        const placed = placePopover(trigger, { width: 224, height: 460 }, { vertical: 'above', align: 'end' });

        expect(placed.vertical).toBe('below');
        expect(placed.maxHeight).toBe(64 + 560 - (194 + 32) - 8 - 8);
    });

    it('moves sideways rather than past the thread when the room beside its trigger is narrower than it', () => {
        // In the middle of the thread: 187 to the left of the trigger's end, 220 to the right of its start.
        const trigger = setUp({ top: 400, left: 155, width: 32, height: 32 });
        const placed = placePopover(trigger, { width: 260, height: 200 }, { vertical: 'above', align: 'end' });
        const left = (placed.align === 'end' ? 187 - 260 : 155) + placed.shiftX;

        expect(left).toBeGreaterThanOrEqual(8);
        expect(left + 260).toBeLessThanOrEqual(375 - 8);
    });

    it('keeps its start in view when it is wider than the thread', () => {
        const trigger = setUp({ top: 400, left: 300, width: 32, height: 32 });
        const placed = placePopover(trigger, { width: 400, height: 200 }, { vertical: 'above', align: 'end' });
        const left = (placed.align === 'end' ? 332 - 400 : 300) + placed.shiftX;

        expect(left).toBe(8);
    });
});
