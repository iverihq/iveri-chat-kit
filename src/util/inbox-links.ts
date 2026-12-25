/** A list of my own that stands in place of the inbox on a phone. */
export type InboxOwnList = 'starred' | 'mentions' | 'events' | 'reminders';
export type InboxLink = InboxOwnList | 'folders';

/** What stands side by side on the narrowest phone, "More" among them. */
const MOST = 3;

/** The links drawn over the list, and those behind "More", which is never there for a single one. */
export function splitInboxLinks(links: readonly InboxLink[]): { shown: InboxLink[]; hidden: InboxLink[] } {
    const room = links.length > MOST ? MOST - 1 : links.length;

    return { shown: links.slice(0, room), hidden: links.slice(room) };
}
