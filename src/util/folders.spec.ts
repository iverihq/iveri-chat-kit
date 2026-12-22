import type { UUID } from '@iveri/contracts';
import { ChatFolderRefusal } from '@iveri/contracts/chat';
import { describe, expect, it } from 'vitest';

import { ChatApiError } from '../client/index.js';

import { canChooseFolders, choiceChanges, describeFolderError, fitFolders, folderEntries, movedBy } from './folders.js';

const id = (name: string): UUID => name as UUID;
const t = (key: string, values?: Record<string, unknown>): string =>
    values === undefined ? key : `${key} ${JSON.stringify(values)}`;

describe('which folders fit in the row', () => {
    const fit = (widths: number[], available: number, selectedIndex = 0): number[] =>
        fitFolders({ widths, available, moreWidth: 50, gap: 10, selectedIndex });

    it('draws all of them when they fit exactly', () => {
        expect(fit([50, 60, 70], 200)).toEqual([0, 1, 2]);
    });

    it('leaves room for the button that holds the rest', () => {
        expect(fit([50, 60, 70], 199)).toEqual([0, 1]);
        expect(fit([50, 60, 70], 179)).toEqual([0]);
    });

    it('always draws the chosen one, in its own place', () => {
        expect(fit([50, 60, 70, 40], 230, 3)).toEqual([0, 1, 3]);
        expect(fit([50, 60, 70, 400], 200, 3)).toEqual([0, 3]);
    });

    it('does not let a short folder jump over a longer one before it', () => {
        expect(fit([50, 200, 20], 200)).toEqual([0]);
    });
});

describe('arranging folders', () => {
    it('moves one a place and stops at the ends', () => {
        const ids = [id('a'), id('b'), id('c')];
        expect(movedBy(ids, id('b'), -1)).toEqual(['b', 'a', 'c']);
        expect(movedBy(ids, id('b'), 1)).toEqual(['a', 'c', 'b']);
        expect(movedBy(ids, id('a'), -1)).toEqual(ids);
        expect(movedBy(ids, id('c'), 1)).toEqual(ids);
        expect(movedBy(ids, id('z'), 1)).toEqual(ids);
    });

    it('sends only what a choice changed', () => {
        expect(choiceChanges(new Set([id('a'), id('b')]), new Set([id('b'), id('c')]))).toEqual({
            added: ['c'],
            removed: ['a'],
        });
    });

    it('puts everything first, with what is unread in the whole inbox', () => {
        const work = { id: id('w'), name: 'Work', conversationCount: 2, unreadCount: 1, hasMarkedUnread: false };
        expect(folderEntries({ folders: [work], unreadCount: 4, hasMarkedUnread: true }, 'All')).toEqual([
            { id: null, name: 'All', unreadCount: 4, hasMarkedUnread: true },
            work,
        ]);
    });
});

describe('what a folder refuses', () => {
    it('files neither a request nor a conversation of a server without folders', () => {
        expect(canChooseFolders({ isRequest: false, folderIds: [] })).toBe(true);
        expect(canChooseFolders({ isRequest: true, folderIds: [] })).toBe(false);
        expect(canChooseFolders({ isRequest: false })).toBe(false);
    });

    it.each([
        [ChatFolderRefusal.LIMIT, 'chat.folders.problem.limit {"max":10}'],
        [ChatFolderRefusal.FULL, 'chat.folders.problem.full {"max":200}'],
        [ChatFolderRefusal.NAME_TAKEN, 'chat.folders.problem.name-taken'],
    ])('says why: %s', (reason, text) => {
        expect(describeFolderError(new ChatApiError({ status: 409, message: 'no', details: { reason } }), t)).toBe(
            text,
        );
    });
});
