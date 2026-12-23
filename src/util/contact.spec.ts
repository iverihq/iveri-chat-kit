import { ChatConversationKind } from '@iveri/contracts/chat';
import { describe, expect, it } from 'vitest';

import {
    contactMessage as contactFixture,
    conversation,
    keyTranslate,
    message,
    personCard,
} from '../testing/fixtures.js';

import { contactMessage } from './contact.js';
import { messageExcerpt } from './excerpt.js';
import { messagePermissions } from './message-permissions.js';

describe('a person passed on', () => {
    it('is recognised by what the message carries', () => {
        expect(contactMessage(contactFixture())?.contact.person?.handle).toBe('giorgi');
        expect(contactMessage(contactFixture(null))?.contact.person).toBeNull();
        expect(contactMessage(message())).toBeNull();
        expect(contactMessage(null)).toBeNull();
    });

    it('reads as a contact in a preview or a quote', () => {
        expect(messageExcerpt(contactFixture(), keyTranslate)).toBe(
            'chat.preview.contact {"name":"Giorgi Maisuradze"}',
        );
    });

    it('may be forwarded and starred, not copied', () => {
        const direct = conversation({ kind: ChatConversationKind.DIRECT });
        const allowed = messagePermissions(contactFixture(personCard()), direct, new Date());
        expect(allowed.canCopy).toBe(false);
        expect(allowed.canStar).toBe(true);
        expect(allowed.canEdit).toBe(false);
    });
});
