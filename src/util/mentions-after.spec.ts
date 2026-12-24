import type { ChatMentionedMessage } from '@iveri/contracts/chat';
import { describe, expect, it } from 'vitest';

import { ME, mentionedMessage, message, NINO, ownMessage } from '../testing/fixtures.js';

import { mentionsAfter } from './mention.js';

const naming = [{ userId: ME, displayName: 'Me' }];
const listed = (...seqs: number[]): ChatMentionedMessage[] => seqs.map((seq) => mentionedMessage({ seq }));

describe('where a conversation names me after I last read it', () => {
    it('finds those held, oldest first, and none I had read, wrote, or that names somebody else', () => {
        const held = [
            message({ seq: 3, mentions: naming }),
            message({ seq: 5, mentions: naming }),
            message({ seq: 6, mentions: [{ userId: NINO, displayName: 'Nino' }] }),
            ownMessage({ seq: 7, mentions: naming }),
            message({ seq: 8, mentions: naming }),
        ];

        expect(mentionsAfter(held, [], { after: 3, myUserId: ME })).toEqual([5, 8]);
    });

    it('adds what the server listed further back, and lets what is held decide for itself', () => {
        const held = [message({ seq: 40 }), message({ seq: 41, mentions: naming, isDeleted: true })];

        // 40 no longer names me and 41 was deleted since they were listed; 9 was read before.
        expect(mentionsAfter(held, listed(41, 40, 22, 15, 9), { after: 9, myUserId: ME })).toEqual([15, 22]);
    });
});
