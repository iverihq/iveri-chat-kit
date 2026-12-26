import type { KeyboardEvent, ReactNode } from 'react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { MoreIcon } from './icons.js';
import { clippingBox, placePopover, type PopoverFit, type PopoverPlacement } from './popover-fit.js';
import { cn, FOCUS_RING, ICON_BUTTON } from './style.js';

export type ChatMenuItem =
    | {
          type?: 'item';
          key: string;
          label: string;
          icon?: ReactNode;
          /** Drawn after the label, such as a count. `accessibleName` then says the whole of it. */
          mark?: ReactNode;
          accessibleName?: string;
          tone?: 'default' | 'danger';
          disabled?: boolean;
          onSelect: () => void;
      }
    | { type: 'heading'; key: string; label: string }
    | { type: 'separator'; key: string };

export interface ChatMenuProps {
    /** The trigger's accessible name: "Options for Nino". */
    label: string;
    items: ChatMenuItem[];
    /** The trigger's face; three dots when absent. */
    icon?: ReactNode;
    /** Preferred; the menu takes the other side where this one would be cut off by the thread or the window. */
    align?: 'start' | 'end';
    /** Preferred, as `align` is. */
    placement?: 'below' | 'above';
    triggerClassName?: string;
    /** `-1` where Tab passes the button by, on every message but the one it stops at. */
    triggerTabIndex?: number;
    /** Opens the menu from outside, for a long press or a right click on the thing it belongs to. */
    isOpen?: boolean;
    onOpenChange?: (isOpen: boolean) => void;
}

/**
 * A button that opens a list of actions: arrow keys move between them, Escape closes and hands focus
 * back to the button, a click outside closes. The semantics are the WAI-ARIA menu button's, which is
 * what a screen reader announces as "menu, 6 items".
 */
export function ChatMenu({
    label,
    items,
    icon,
    align = 'end',
    placement = 'below',
    triggerClassName,
    triggerTabIndex,
    isOpen: controlledOpen,
    onOpenChange,
}: Readonly<ChatMenuProps>): React.JSX.Element {
    const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
    const isOpen = controlledOpen ?? uncontrolledOpen;
    const menuId = useId();
    const wrapper = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const list = useRef<HTMLDivElement>(null);
    const preferred: PopoverFit = { vertical: placement === 'above' ? 'above' : 'below', align };
    const [fit, setFit] = useState<PopoverPlacement>({ ...preferred, maxHeight: null, shiftX: 0 });

    // Measured before the first paint of an open menu, so it never shows cut off and then jumps, and again whenever the
    // thread scrolls, since its trigger moves with it. The whole height is read from `scrollHeight`, since a menu held to
    // a height is measured again. A menu whose trigger has scrolled out of the thread, or whose window changed size,
    // closes: it would point at nothing, and a resize moves everything at once.
    useLayoutEffect(() => {
        if (!isOpen) return undefined;
        const close = (): void => {
            setUncontrolledOpen(false);
            onOpenChange?.(false);
        };
        const place = (): void => {
            if (list.current === null || trigger.current === null) return;
            const next = placePopover(
                trigger.current,
                {
                    width: list.current.offsetWidth,
                    height: Math.max(list.current.offsetHeight, list.current.scrollHeight),
                },
                { vertical: placement === 'above' ? 'above' : 'below', align },
            );
            setFit((current) =>
                current.vertical === next.vertical &&
                current.align === next.align &&
                current.maxHeight === next.maxHeight &&
                current.shiftX === next.shiftX
                    ? current
                    : next,
            );
        };
        const onScroll = (event: Event): void => {
            // Scrolling inside the menu itself moves nothing it is measured against.
            if (list.current !== null && event.target instanceof Node && list.current.contains(event.target)) return;
            if (trigger.current === null) return;
            const box = clippingBox(trigger.current);
            const rect = trigger.current.getBoundingClientRect();
            if (rect.bottom <= box.top || rect.top >= box.bottom) close();
            else place();
        };
        place();
        window.addEventListener('resize', close);
        document.addEventListener('scroll', onScroll, { capture: true, passive: true });

        return (): void => {
            window.removeEventListener('resize', close);
            document.removeEventListener('scroll', onScroll, { capture: true });
        };
    }, [isOpen, placement, align, onOpenChange]);

    const setOpen = (next: boolean): void => {
        setUncontrolledOpen(next);
        onOpenChange?.(next);
    };

    useEffect(() => {
        if (!isOpen) return undefined;

        // React runs this before it draws where the menu was just measured to fit, so the entry may still be past the
        // thread's edge. Scrolling to it there would carry the trigger out of view, which closes the menu.
        list.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus({ preventScroll: true });

        const onPointerDown = (event: PointerEvent): void => {
            if (wrapper.current !== null && !wrapper.current.contains(event.target as Node)) {
                setUncontrolledOpen(false);
                onOpenChange?.(false);
            }
        };
        document.addEventListener('pointerdown', onPointerDown);

        return (): void => {
            document.removeEventListener('pointerdown', onPointerDown);
        };
    }, [isOpen, onOpenChange]);

    const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
        const entries = [...(list.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])];
        const index = entries.indexOf(document.activeElement as HTMLElement);

        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            trigger.current?.focus();
        } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            entries[(index + 1) % entries.length]?.focus();
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            entries[(index - 1 + entries.length) % entries.length]?.focus();
        } else if (event.key === 'Home') {
            event.preventDefault();
            entries[0]?.focus();
        } else if (event.key === 'End') {
            event.preventDefault();
            entries.at(-1)?.focus();
        } else if (event.key === 'Tab') {
            setOpen(false);
        }
    };

    return (
        <div ref={wrapper} className="relative inline-flex">
            <button
                ref={trigger}
                type="button"
                tabIndex={triggerTabIndex}
                aria-label={label}
                aria-haspopup="menu"
                aria-expanded={isOpen}
                aria-controls={isOpen ? menuId : undefined}
                onClick={() => {
                    setOpen(!isOpen);
                }}
                className={cn(ICON_BUTTON, triggerClassName)}
            >
                {icon ?? <MoreIcon />}
            </button>
            {isOpen && (
                <div
                    ref={list}
                    id={menuId}
                    role="menu"
                    aria-label={label}
                    onKeyDown={onListKeyDown}
                    // `translate`, not `transform`, which the opening animation owns.
                    style={{
                        maxHeight: fit.maxHeight ?? undefined,
                        translate: fit.shiftX === 0 ? undefined : `${String(fit.shiftX)}px 0`,
                    }}
                    // Never wider than a phone: "Report {name}" is as long as the name, so its words wrap instead.
                    className={cn(
                        'absolute z-40 w-max max-w-[min(22rem,calc(100vw-1rem))] min-w-56 animate-scale-in overflow-y-auto overscroll-contain rounded-chat-card border border-chat-line bg-chat-surface p-1.5 shadow-lg',
                        fit.align === 'end' ? 'end-0' : 'start-0',
                        fit.vertical === 'below' ? 'top-full mt-1.5 origin-top' : 'bottom-full mb-1.5 origin-bottom',
                    )}
                >
                    {items.map((item) => {
                        if (item.type === 'separator') {
                            return <div key={item.key} role="separator" className="my-1 h-px bg-chat-line" />;
                        }
                        if (item.type === 'heading') {
                            return (
                                <div
                                    key={item.key}
                                    role="presentation"
                                    className="px-2.5 pt-2 pb-1 text-caption font-semibold text-chat-faint"
                                >
                                    {item.label}
                                </div>
                            );
                        }

                        return (
                            <button
                                key={item.key}
                                type="button"
                                role="menuitem"
                                aria-label={item.accessibleName}
                                disabled={item.disabled}
                                onClick={() => {
                                    setOpen(false);
                                    trigger.current?.focus();
                                    item.onSelect();
                                }}
                                className={cn(
                                    'flex w-full items-center gap-2.5 rounded-chat-control px-2.5 py-2 text-start text-label',
                                    'transition-colors duration-fast hover:bg-chat-raised focus-visible:bg-chat-raised disabled:opacity-40',
                                    item.tone === 'danger' ? 'text-critical' : 'text-chat-ink',
                                    FOCUS_RING,
                                )}
                            >
                                {item.icon !== undefined && (
                                    <span className={item.tone === 'danger' ? 'text-critical' : 'text-chat-muted'}>
                                        {item.icon}
                                    </span>
                                )}
                                <span className="min-w-0 flex-1 break-words">{item.label}</span>
                                {item.mark}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
