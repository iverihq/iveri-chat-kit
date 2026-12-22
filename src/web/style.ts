type ClassValue = string | false | null | undefined;

/** Joins class names, keeping the kit free of a styling runtime. */
export function cn(...values: ClassValue[]): string {
    return values.filter(Boolean).join(' ');
}

/**
 * The keyboard focus indicator, character for character `@iveri/react-kit`'s `FOCUS_RING`, so a chat
 * dropped into any panel focuses exactly like the panel around it. A ring, not a colour change, because
 * colour never carries meaning alone; `focus-visible`, so a mouse click draws nothing.
 */
export const FOCUS_RING =
    'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-chat-accent focus-visible:ring-offset-2 focus-visible:ring-offset-chat-surface';

/** A round icon button: 36px to sight, the whole circle to the pointer. */
export const ICON_BUTTON = cn(
    'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-chat-muted',
    'transition-colors duration-fast hover:bg-chat-raised hover:text-chat-ink disabled:pointer-events-none disabled:opacity-40',
    FOCUS_RING,
);

/** The two button styles the kit needs. A primary is navy; a quiet one is text on the surface. */
export const PRIMARY_BUTTON = cn(
    'inline-flex min-h-10 items-center justify-center gap-2 rounded-chat-control bg-chat-accent px-4 py-1.5 text-label font-semibold text-chat-accent-ink',
    'shadow-sm transition-colors duration-fast hover:bg-chat-accent-hover disabled:pointer-events-none disabled:opacity-50',
    FOCUS_RING,
);

export const QUIET_BUTTON = cn(
    'inline-flex min-h-10 items-center justify-center gap-2 rounded-chat-control border border-chat-line bg-chat-surface px-4 py-1.5 text-label font-medium text-chat-ink',
    'transition-colors duration-fast hover:border-chat-line-strong hover:bg-chat-raised disabled:pointer-events-none disabled:opacity-50',
    FOCUS_RING,
);

export const DANGER_BUTTON = cn(
    'inline-flex min-h-10 items-center justify-center gap-2 rounded-chat-control bg-critical px-4 py-1.5 text-label font-semibold text-white',
    'shadow-sm transition duration-fast hover:brightness-95 disabled:pointer-events-none disabled:opacity-50',
    FOCUS_RING,
);

export const TEXT_INPUT = cn(
    'block w-full rounded-chat-control border border-chat-line bg-chat-surface px-3 py-2 text-body text-chat-ink placeholder:text-chat-faint',
    'transition-colors duration-fast hover:border-chat-line-strong focus:border-chat-accent',
    FOCUS_RING,
);

/**
 * The row holding a name and its {@link LABEL_BADGE}, and nothing else: it is the container the badge measures itself
 * against. A row that also holds a time or a button wraps the name and the badge in this and keeps the rest outside.
 */
export const LABEL_ROW = '@container flex min-w-0 gap-2 overflow-hidden';

/**
 * A product's label beside a person's name ("Driver", a job title). It gives way before the name does: it shrinks first
 * and is cut with an ellipsis, never takes more than about half the row, and never below 3.5rem, a few readable letters.
 * Where the {@link LABEL_ROW} cannot hold the name's 7.5rem beside those 3.5rem (11.5rem with the gap) the label is not
 * drawn at all: shrunk further, a pill was its own padding, a 16px coloured sliver (round 15, the restaurant panel at
 * 375). The full label is in its `title`, and the details panel shows it. `LABEL_ROW_MIN_PX` is the same rule on a
 * phone.
 */
export const LABEL_BADGE = 'min-w-[3.5rem] max-w-[45%] shrink-[100] truncate @max-[11.5rem]:hidden';

/**
 * The name beside a {@link LABEL_BADGE}: never narrower than the whole row or 7.5rem, whichever is less. A thread header
 * at 375 has about 95px for it beside its buttons, and a long Georgian job title used to leave the name no width at all.
 */
export const NAME_BESIDE_LABEL = 'min-w-[min(100%,7.5rem)]';

/**
 * A card inside a bubble keeps a readable width, and gives it up where the bubble has less. A plain `min-w-56` did not
 * give way: in a bubble beside an avatar at 375 the card stuck out past its edge. The width comes from an empty line of
 * that width, which `max-w-full` can shorten. `CARD_WIDTH` is for a column with `gap-2`; the parts of a row use
 * `ROW_TEXT_WIDTH` on the column that holds their text.
 */
export const CARD_WIDTH =
    "min-w-0 before:-mb-2 before:block before:h-0 before:w-56 before:max-w-full before:content-['']";
export const ROW_TEXT_WIDTH = "min-w-0 before:block before:h-0 before:w-36 before:max-w-full before:content-['']";
