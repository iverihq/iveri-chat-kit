import { ChatConversationKind, ChatMessageKind, type ChatPoll } from '@iveri/contracts/chat';
import { describe, expect, it } from 'vitest';

import { conversation, message } from '../testing/fixtures.js';

import { isForwardable, messagePermissions } from './message-permissions.js';
import { applyMyVote, nextVote, pollDraftProblem, pollShare } from './poll.js';

const poll = (overrides: Partial<ChatPoll> = {}): ChatPoll => ({
    options: [
        { index: 0, text: 'Saturday', voteCount: 2, isMine: false },
        { index: 1, text: 'Sunday', voteCount: 1, isMine: true },
        { index: 2, text: 'Monday', voteCount: 0, isMine: false },
    ],
    allowsMultiple: false,
    isAnonymous: true,
    voterCount: 3,
    closedAt: null,
    canClose: false,
    ...overrides,
});

describe('polls', () => {
    it('replaces my one answer, and takes it back when I choose it again', () => {
        expect(nextVote(poll(), 0)).toEqual([0]);
        expect(nextVote(poll(), 1)).toEqual([]);
    });

    it('toggles an answer where several are allowed, in order', () => {
        const several = poll({ allowsMultiple: true });

        expect(nextVote(several, 0)).toEqual([0, 1]);
        expect(nextVote(several, 1)).toEqual([]);
    });

    it('moves my vote in the counts at once, counting me once however many answers I chose', () => {
        const moved = applyMyVote(poll(), [0]);

        expect(moved.options.map((option) => [option.voteCount, option.isMine])).toEqual([
            [3, true],
            [0, false],
            [0, false],
        ]);
        expect(moved.voterCount).toBe(3);
        expect(applyMyVote(poll(), []).voterCount).toBe(2);
        expect(
            applyMyVote(poll({ options: poll().options.map((o) => ({ ...o, isMine: false })) }), [0, 2]).voterCount,
        ).toBe(4);
    });

    it('shares by voters, and nothing before anybody voted', () => {
        expect(pollShare(1, 3)).toBe(33);
        expect(pollShare(0, 0)).toBe(0);
    });

    it('says what a draft lacks, the way chat-api would refuse it', () => {
        expect(pollDraftProblem(' ', ['a', 'b'])).toBe('chat.poll.create.need-question');
        expect(pollDraftProblem('Q', ['a', ' '])).toBe('chat.poll.create.need-answers');
        expect(pollDraftProblem('Q', ['Yes', 'yes '])).toBe('chat.poll.create.same-answers');
        expect(pollDraftProblem('Q', ['a', 'b', ''])).toBeNull();
    });
});

describe('forwarding and polls in permissions', () => {
    const now = new Date('2026-11-11T12:00:00.000Z');

    it('forwards what somebody wrote in a conversation people made, never a poll or a product’s', () => {
        const text = message({ sentAt: now.toISOString() });

        expect(messagePermissions(text, conversation(), now).canForward).toBe(true);
        expect(messagePermissions({ ...text, kind: ChatMessageKind.POLL }, conversation(), now).canForward).toBe(false);
        expect(messagePermissions(text, conversation({ kind: ChatConversationKind.CONTEXT }), now).canForward).toBe(
            false,
        );
        expect(isForwardable({ kind: ChatConversationKind.GROUP })).toBe(true);
    });

    it('never offers to change or copy a poll', () => {
        const mine = message({
            kind: ChatMessageKind.POLL,
            isOwn: true,
            body: 'Which day?',
            sentAt: now.toISOString(),
        });
        const permissions = messagePermissions(mine, conversation(), now);

        expect([permissions.canEdit, permissions.canCopy]).toEqual([false, false]);
    });
});
