import type { FocusEvent, RefObject } from 'react';
import { useLayoutEffect, useRef } from 'react';

export interface KeptFocus {
    onFocus: (event: FocusEvent) => void;
    onBlur: (event: FocusEvent) => void;
    onKeyDown: () => void;
    onPointerDown: () => void;
}

/**
 * Keeps somebody at a keyboard in a list whose rows go when something is done to them: a conversation that is archived or
 * deleted hands focus to the one that takes its place, where it would otherwise be on nothing and Tab start from the top.
 */
export function useKeptFocus(list: RefObject<HTMLElement | null>): KeptFocus {
    const heldRow = useRef<number | null>(null);
    const lastRow = useRef(0);
    const isByKeyboard = useRef(false);

    useLayoutEffect(() => {
        const active = document.activeElement;
        if (heldRow.current === null || !isByKeyboard.current || (active !== null && active !== document.body)) return;
        const rows = [...(list.current?.querySelectorAll('li') ?? [])];
        rows.at(Math.min(heldRow.current, rows.length - 1))
            ?.querySelector<HTMLElement>('button')
            ?.focus();
    });

    return {
        onFocus: (event): void => {
            const rows = [...(list.current?.querySelectorAll('li') ?? [])];
            const place = rows.findIndex((row) => row.contains(event.target));
            // A dialog opened from a row is drawn elsewhere on the page, and still belongs to the row.
            if (place !== -1) lastRow.current = place;
            heldRow.current = lastRow.current;
        },
        onBlur: (event): void => {
            if (!(event.relatedTarget instanceof Node) || list.current?.contains(event.relatedTarget) !== true) {
                heldRow.current = null;
            }
        },
        onKeyDown: (): void => {
            isByKeyboard.current = true;
        },
        onPointerDown: (): void => {
            isByKeyboard.current = false;
        },
    };
}
