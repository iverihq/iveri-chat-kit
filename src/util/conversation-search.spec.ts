import type { UUID } from '@iveri/contracts';
import type { ChatMessageSearchHit } from '@iveri/contracts/chat';
import { describe, expect, it } from 'vitest';

import { conversationSearchPosition, stepConversationSearch } from './conversation-search.js';

const A: UUID = '00000000-0000-4000-8000-00000000000a';
const B: UUID = '00000000-0000-4000-8000-00000000000b';
const C: UUID = '00000000-0000-4000-8000-00000000000c';
const GONE: UUID = '00000000-0000-4000-8000-0000000000ff';

function hit(messageId: UUID, seq: number): ChatMessageSearchHit {
    return {
        conversationId: '00000000-0000-4000-8000-000000000001',
        conversationTitle: 'Saturday hike',
        messageId,
        seq,
        senderName: 'Nino',
        excerpt: 'map',
        sentAt: '2026-12-05T10:00:00.000Z',
    };
}

// Newest first, as the server answers.
const HITS = [hit(C, 30), hit(B, 20), hit(A, 10)];

describe('conversationSearchPosition', () => {
    it('starts at the newest match', () => {
        expect(conversationSearchPosition(HITS, null)).toEqual({ hit: HITS[0], position: 1, count: 3 });
    });

    it('stays on the match the reader moved to while it is still a result', () => {
        expect(conversationSearchPosition(HITS, B)).toMatchObject({ position: 2, count: 3 });
    });

    it('goes back to the newest when the chosen match is no longer a result', () => {
        expect(conversationSearchPosition(HITS, GONE).hit?.messageId).toBe(C);
    });

    it('answers no match for no results', () => {
        expect(conversationSearchPosition([], C)).toEqual({ hit: null, position: 0, count: 0 });
    });
});

describe('stepConversationSearch', () => {
    it('moves older up the thread and newer down it', () => {
        expect(stepConversationSearch(HITS, C, 'older')).toBe(B);
        expect(stepConversationSearch(HITS, B, 'newer')).toBe(C);
    });

    it('stops at either end rather than wrapping', () => {
        expect(stepConversationSearch(HITS, A, 'older')).toBeNull();
        expect(stepConversationSearch(HITS, C, 'newer')).toBeNull();
        expect(stepConversationSearch([], null, 'older')).toBeNull();
    });
});
