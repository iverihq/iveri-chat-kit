/** Whether a locale tag is Georgian, with or without a region: `ka`, `ka-GE`. */
export function isGeorgian(locale: string): boolean {
    return /^ka(-|$)/iu.test(locale);
}

/**
 * A number in the reader's language: `1.5`, `1,5`. Georgian is written here and never asked for: Chrome has no Georgian
 * numbers and answers in English. As CLDR has them, a decimal comma, and thousands apart from five digits up.
 */
export function formatNumber(value: number, locale: string, options: Intl.NumberFormatOptions = {}): string {
    if (!isGeorgian(locale)) return new Intl.NumberFormat(locale, options).format(value);
    const [whole, fraction = ''] = new Intl.NumberFormat('en-US', options).format(value).split('.');
    const separator = whole.replaceAll(/\D/gu, '').length > 4 ? '\u00a0' : '';

    return whole.replaceAll(',', separator) + (fraction === '' ? '' : `,${fraction}`);
}

/** The largest unread count a badge spells out; above it the badge reads `99+`. */
export const UNREAD_BADGE_MAX = 99;

/**
 * An unread badge's text: empty for nothing unread, `99+` past the cap, the count otherwise.
 *
 * The cap is the badge's width, not a judgement about the number: a three-digit count stretches a
 * circle into a lozenge on every row it appears on, and nobody acts differently on 140 than on 99+.
 * The digits come from the locale so the badge matches every other number on the screen.
 */
export function formatUnreadBadge(count: number, locale: string): string {
    if (!Number.isFinite(count) || count <= 0) return '';

    if (count > UNREAD_BADGE_MAX) return `${formatNumber(UNREAD_BADGE_MAX, locale)}+`;

    return formatNumber(Math.floor(count), locale);
}

const BYTE_UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte'] as const;
/** As CLDR writes them, and as `@iveri/react-kit` does. */
const GEORGIAN_BYTE_UNITS = ['ბაიტი', 'კბაიტი', 'მეგაბაიტი', 'გიგაბაიტი'] as const;

/**
 * A file's size in the reader's language: `340 kB`, `1,5 МБ`, `2,1 მეგაბაიტი`.
 *
 * `Intl.NumberFormat`'s unit style rather than a hand-made `KB`, because each language abbreviates
 * the units in its own script and puts its own separator in the decimal. Decimal units (1000), as
 * every operating system's file browser shows a size.
 */
export function formatByteSize(bytes: number, locale: string): string {
    let value = Math.max(0, bytes);
    let unit = 0;

    while (value >= 1000 && unit < BYTE_UNITS.length - 1) {
        value /= 1000;
        unit += 1;
    }

    const maximumFractionDigits = unit === 0 || value >= 100 ? 0 : 1;
    if (isGeorgian(locale)) {
        return `${formatNumber(value, locale, { maximumFractionDigits })} ${GEORGIAN_BYTE_UNITS[unit]}`;
    }

    return new Intl.NumberFormat(locale, {
        style: 'unit',
        unit: BYTE_UNITS[unit],
        unitDisplay: 'short',
        maximumFractionDigits,
    }).format(value);
}
