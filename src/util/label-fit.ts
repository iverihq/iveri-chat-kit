/**
 * The narrowest a product's label is drawn beside a name, in pixels: a few readable letters, a pill's padding included.
 * The web's `LABEL_BADGE` says the same in `rem` (3.5rem).
 */
export const LABEL_MIN_PX = 56;

/**
 * The narrowest a row holding a name and a product's label may be for the label to be drawn at all: the name's 120px
 * (7.5rem), the 8px gap and {@link LABEL_MIN_PX}. Narrower, the label is left out rather than squeezed to its own
 * padding, a coloured sliver; the details show it in full.
 */
export const LABEL_ROW_MIN_PX = 184;

/** Whether a label fits beside the name in a row this wide. Not yet measured, it does not: a sliver is never drawn. */
export function labelFitsBeside(rowWidth: number | null): boolean {
    return rowWidth !== null && rowWidth >= LABEL_ROW_MIN_PX;
}
