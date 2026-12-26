import type { Nullable, UUID } from '@iveri/contracts';
import type { FocusEvent, KeyboardEvent, RefObject } from 'react';
import { useLayoutEffect, useRef, useState } from 'react';

/** On the element of one message or notice, with its id. */
export const THREAD_ITEM = 'data-thread-item';
/** On a message's toolbar: its buttons are stops for Tab only in the message Tab stops at. */
export const MESSAGE_TOOLBAR = 'data-message-toolbar';
/** On what stands for a message while messages are being chosen: its checkbox takes focus instead of it. */
export const SELECT_TARGET = 'data-select-target';

export interface MessageFocus {
    /** The one message Tab stops at. The newest until another was reached. */
    currentId: Nullable<UUID>;
    onFocus: (event: FocusEvent) => void;
    onBlur: (event: FocusEvent) => void;
    onKeyDown: (event: KeyboardEvent) => void;
    onPointerDown: () => void;
}

/** The message, the checkbox that stands for it while choosing, or one of its own buttons. */
function isMessageItself(element: Element): boolean {
    return element.matches(`[${THREAD_ITEM}], [${SELECT_TARGET}], [${MESSAGE_TOOLBAR}] *`);
}

/** Puts focus on a message, or on its checkbox while messages are being chosen. */
export function focusThreadItem(scroller: Nullable<HTMLElement>, id: string, options?: FocusOptions): void {
    const item = scroller?.querySelector<HTMLElement>(`[${THREAD_ITEM}="${id}"]`);
    (item?.querySelector<HTMLElement>(`[${SELECT_TARGET}]:not(:disabled)`) ?? item)?.focus(options);
}

/**
 * Moving through a conversation with the keyboard: Tab stops at one message, the arrows go from message to message,
 * Home and End to the oldest one loaded and the newest. Without it every message is three stops for its buttons, and a
 * page of fifty is a hundred and fifty presses of Tab.
 *
 * Focus also outlives what held it. A message that is deleted, or a reaction that is taken away, leaves the page with
 * focus on nothing, and the next Tab starts again from the top; here it goes to the message, or to its neighbour. Only for
 * somebody at a keyboard: a message focused after a click would hold its toolbar open.
 */
export function useMessageFocus(ids: readonly UUID[], scroller: RefObject<HTMLElement | null>): MessageFocus {
    const [chosenId, setChosenId] = useState<Nullable<string>>(null);
    const currentId = ids.find((id) => id === chosenId) ?? ids.at(-1) ?? null;
    /** The message focus is in, a dialog opened from it included; null while it is anywhere else. */
    const heldId = useRef<Nullable<string>>(null);
    const lastIds = useRef<readonly UUID[]>(ids);
    const isByKeyboard = useRef(false);

    useLayoutEffect(() => {
        const before = lastIds.current;
        lastIds.current = ids;
        const held = heldId.current;
        const active = document.activeElement;
        if (held === null || !isByKeyboard.current || (active !== null && active !== document.body)) return;
        const isThere = ids.some((id) => id === held);
        const place = before.findIndex((id) => id === held);
        const next = isThere ? held : ids.at(Math.min(Math.max(place, 0), ids.length - 1));
        if (next !== undefined) focusThreadItem(scroller.current, next, { preventScroll: true });
    });

    const onFocus = (event: FocusEvent): void => {
        if (scroller.current?.contains(event.target) !== true) {
            // A dialog opened from a message is drawn elsewhere on the page, and still belongs to the message.
            heldId.current = currentId;

            return;
        }
        const id = event.target.closest(`[${THREAD_ITEM}]`)?.getAttribute(THREAD_ITEM) ?? null;
        // The buttons between messages (older ones, one that was not sent) can go too, and then focus goes to a message.
        heldId.current = id ?? currentId;
        // Passing a link or a vote inside a message does not choose it: its own buttons would become stops as well, and
        // Tab would take four presses more for every such message on the way.
        if (id !== null && isMessageItself(event.target)) setChosenId(id);
    };

    const onBlur = (event: FocusEvent): void => {
        const next = event.relatedTarget;
        if (!(next instanceof Node) || scroller.current?.contains(next) !== true) heldId.current = null;
    };

    const onKeyDown = (event: KeyboardEvent): void => {
        isByKeyboard.current = true;
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const target = event.target as HTMLElement;
        const item = target.closest(`[${THREAD_ITEM}]`);
        if (item === null || scroller.current?.contains(item) !== true) return;
        // From a link or a button inside a message too; a slider and a field keep the arrows for themselves.
        if (!isMessageItself(target) && !target.matches('a, button')) return;
        const isInside = target !== item && !target.matches(`[${SELECT_TARGET}]`);

        const index = ids.findIndex((id) => id === item.getAttribute(THREAD_ITEM));
        const place = new Map([
            ['ArrowUp', index - 1],
            ['ArrowDown', index + 1],
            ['Home', 0],
            ['End', ids.length - 1],
            ...(isInside ? ([['Escape', index]] as const) : []),
        ]).get(event.key);
        if (index === -1 || place === undefined) return;
        event.preventDefault();
        focusThreadItem(scroller.current, ids[Math.min(Math.max(place, 0), ids.length - 1)]);
    };

    const onPointerDown = (): void => {
        isByKeyboard.current = false;
    };

    return { currentId, onFocus, onBlur, onKeyDown, onPointerDown };
}
