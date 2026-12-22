import type { UUID } from '@iveri/contracts';
import { CHAT_SELECTED_MESSAGES, ChatMessageKind, ChatRefusal } from '@iveri/contracts/chat';
import { describe, expect, it } from 'vitest';

import { conversation, message, ownMessage, uuid } from '../testing/fixtures.js';

import { isSelectable, selectedMessages, selectionPermissions, selectionText, toggleSelected } from './selection.js';

const NOW = new Date('2026-11-11T10:05:00.000Z');

describe('choosing several messages', () => {
    it('takes what somebody wrote, never a notice or something deleted', () => {
        expect(isSelectable(message())).toBe(true);
        expect(isSelectable(message({ systemKey: 'chat.system.group-created' }))).toBe(false);
        expect(isSelectable(message({ isDeleted: true }))).toBe(false);
    });

    it('adds, lets go, and stops at the most the server takes', () => {
        const first = uuid();
        expect(toggleSelected([], first)).toEqual([first]);
        expect(toggleSelected([first], first)).toEqual([]);

        const full: UUID[] = Array.from({ length: CHAT_SELECTED_MESSAGES }, () => uuid());
        expect(toggleSelected(full, first)).toEqual(full);
        expect(toggleSelected(full, full[0])).toHaveLength(CHAT_SELECTED_MESSAGES - 1);
    });

    it('keeps the order things were said in and drops what was deleted meanwhile', () => {
        const one = message({ seq: 1 });
        const two = message({ seq: 2, isDeleted: true });
        const three = message({ seq: 3 });

        expect(selectedMessages([one, two, three], [three.id, two.id, one.id])).toEqual([one, three]);
    });

    it('allows only what every one of them allows', () => {
        const mine = ownMessage({ seq: 1, sentAt: '2026-11-11T10:00:00.000Z' });
        const theirs = message({ seq: 2 });
        const poll = message({ seq: 3, kind: ChatMessageKind.POLL, body: 'Where?' });

        expect(selectionPermissions([mine], conversation(), NOW)).toEqual({
            canCopy: true,
            canForward: true,
            canDeleteForEveryone: true,
            canDeleteForMe: true,
        });
        expect(selectionPermissions([mine, theirs], conversation(), NOW)).toMatchObject({
            canForward: true,
            canDeleteForEveryone: false,
            canDeleteForMe: true,
        });
        expect(selectionPermissions([mine, poll], conversation(), NOW).canForward).toBe(false);
        expect(
            selectionPermissions([mine], conversation({ canSend: false, refusal: ChatRefusal.CLOSED }), NOW)
                .canDeleteForEveryone,
        ).toBe(false);
        expect(selectionPermissions([], conversation(), NOW)).toEqual({
            canCopy: false,
            canForward: false,
            canDeleteForEveryone: false,
            canDeleteForMe: false,
        });
    });

    it('copies the words of each on a line of its own and passes over what has none', () => {
        const chosen = [
            message({ seq: 1, body: 'Meet at nine' }),
            message({ seq: 2, body: null, kind: ChatMessageKind.PHOTO }),
            message({ seq: 3, body: 'By the bridge' }),
        ];

        expect(selectionText(chosen)).toBe('Meet at nine\nBy the bridge');
        expect(selectionPermissions([chosen[1]], conversation(), NOW).canCopy).toBe(false);
    });
});
