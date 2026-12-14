import {
    ChatConversationKind,
    ChatMessageKind,
    ChatParticipantRole,
    type ChatMessage,
    type ChatStarredMessage,
} from '@iveri/contracts/chat';
import { describe, expect, it } from 'vitest';

import type { ChatTranslate } from '../i18n/index.js';

import { starredExcerpt } from './excerpt.js';
import { messagePermissions } from './message-permissions.js';

const keyTranslate: ChatTranslate = (key, values) => (values === undefined ? key : `${key} ${JSON.stringify(values)}`);

const entry: ChatStarredMessage = {
    conversationId: '5f0c3c1e-2d6f-4c55-9a3e-2b7f0f1a9c11',
    conversationTitle: 'Hike',
    messageId: '6a1d4d2f-3e70-4d66-8b4f-3c8f1f2b0d22',
    seq: 4,
    senderName: 'Nino',
    senderIsErased: false,
    isOwn: false,
    kind: ChatMessageKind.TEXT,
    excerpt: 'Meet at nine',
    sentAt: '2026-12-14T09:00:00.000Z',
    starredAt: '2026-12-14T10:00:00.000Z',
};

describe('a starred message in the starred list', () => {
    it('says who said it, since the list mixes every conversation', () => {
        expect(starredExcerpt(entry, keyTranslate)).toBe('chat.preview.sender {"name":"Nino","text":"Meet at nine"}');
    });

    it('says it is mine, and what a photo sent with no text is', () => {
        expect(starredExcerpt({ ...entry, isOwn: true }, keyTranslate)).toBe(
            'chat.preview.own {"text":"Meet at nine"}',
        );
        expect(starredExcerpt({ ...entry, kind: ChatMessageKind.PHOTO, excerpt: null }, keyTranslate)).toBe(
            'chat.preview.sender {"name":"Nino","text":"chat.preview.photo"}',
        );
    });

    it('names a deleted account in its own words, never an empty name', () => {
        expect(starredExcerpt({ ...entry, senderName: '', senderIsErased: true }, keyTranslate)).toBe(
            'chat.preview.sender {"name":"chat.person.deleted-account","text":"Meet at nine"}',
        );
    });
});

describe('who may star', () => {
    const conversation = { kind: ChatConversationKind.DIRECT, myRole: ChatParticipantRole.MEMBER, canSend: false };
    const message: ChatMessage = {
        id: entry.messageId,
        conversationId: entry.conversationId,
        seq: 4,
        clientMessageId: null,
        sender: null,
        kind: ChatMessageKind.TEXT,
        body: 'hi',
        systemKey: null,
        systemVariables: null,
        replyTo: null,
        attachments: [],
        reactions: [],
        mentions: [],
        poll: null,
        isForwarded: false,
        pinnedAt: null,
        isOwn: false,
        editedAt: null,
        isDeleted: false,
        sentAt: entry.sentAt,
    };

    it('stars a message in a conversation nobody may write in any more, but never a notice or a deleted one', () => {
        const now = new Date('2026-12-14T11:00:00.000Z');

        expect(messagePermissions(message, conversation, now).canStar).toBe(true);
        expect(messagePermissions({ ...message, isDeleted: true }, conversation, now).canStar).toBe(false);
        expect(messagePermissions({ ...message, systemKey: 'chat.system.closed' }, conversation, now).canStar).toBe(
            false,
        );
    });
});
