import type { RefObject } from 'react';
import { useEffect, useRef, useState } from 'react';

/**
 * For a panel that opens beside or over what it was opened from: focus goes to its heading, which needs `tabIndex={-1}`,
 * and back to where it was when the panel closes. A panel that is always there passes `isClosable: false`.
 */
export function usePanelFocus(isClosable: boolean): RefObject<HTMLHeadingElement | null> {
    const heading = useRef<HTMLHeadingElement>(null);
    const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));

    useEffect(() => {
        if (!isClosable) return undefined;
        heading.current?.focus();

        return (): void => {
            const active = document.activeElement;
            const isLost = active === null || active === document.body;
            if (isLost && opener instanceof HTMLElement && opener.isConnected) opener.focus();
        };
    }, [isClosable, opener]);

    return heading;
}

/** Focuses the button again once what it opened in its own place has closed. */
export function useReturnFocus(isOpen: boolean): RefObject<HTMLButtonElement | null> {
    const button = useRef<HTMLButtonElement>(null);
    const wasOpen = useRef(isOpen);

    useEffect(() => {
        if (wasOpen.current && !isOpen) button.current?.focus();
        wasOpen.current = isOpen;
    }, [isOpen]);

    return button;
}
