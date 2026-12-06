import { describe, expect, it } from 'vitest';

import { isConversationUnread, isOnlyMarkedUnread } from './unread.js';

describe('isConversationUnread', () => {
    it('is unread with unread messages, with a mark, or with both', () => {
        expect(isConversationUnread({ unreadCount: 3, isMarkedUnread: false })).toBe(true);
        expect(isConversationUnread({ unreadCount: 0, isMarkedUnread: true })).toBe(true);
        expect(isConversationUnread({ unreadCount: 2, isMarkedUnread: true })).toBe(true);
    });

    it('is read with neither, and reads an older chat-api that sends no mark as unmarked', () => {
        expect(isConversationUnread({ unreadCount: 0, isMarkedUnread: false })).toBe(false);
        expect(isConversationUnread({ unreadCount: 0 })).toBe(false);
    });
});

describe('isOnlyMarkedUnread', () => {
    it('draws the dot only where no count shows', () => {
        expect(isOnlyMarkedUnread({ unreadCount: 0, isMarkedUnread: true })).toBe(true);
        expect(isOnlyMarkedUnread({ unreadCount: 4, isMarkedUnread: true })).toBe(false);
        expect(isOnlyMarkedUnread({ unreadCount: 0, isMarkedUnread: false })).toBe(false);
    });
});
