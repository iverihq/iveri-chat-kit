import { useChatText } from '../provider/index.js';
import type { FolderEntry } from '../util/index.js';

/** An entry as a screen reader says it: its name and what is unread in it. */
export function useFolderEntryLabel(): (entry: FolderEntry) => string {
    const t = useChatText();

    return (entry) =>
        entry.unreadCount > 0
            ? `${entry.name}, ${t('chat.inbox.unread', { count: entry.unreadCount })}`
            : entry.hasMarkedUnread
              ? `${entry.name}, ${t('chat.inbox.marked-unread')}`
              : entry.name;
}
