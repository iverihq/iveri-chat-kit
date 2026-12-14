import type { UUID } from '@iveri/contracts';
import { ChatMessageKind } from '@iveri/contracts/chat';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CONVERSATION, conversation, message } from '../testing/fixtures.js';
import { createHarness } from '../testing/render.js';

import { ChatInboxScreen } from './ChatInboxScreen.js';
import { ChatNativeProvider } from './ChatNativeProvider.js';
import { ChatThreadScreen } from './ChatThreadScreen.js';

describe('stars on a phone', () => {
    it('opens the starred list from the inbox and a conversation at the starred message', async () => {
        const harness = createHarness({ allowStars: true });
        harness.stub.on('GET', '/conversations', () => ({
            body: { nextCursor: null, conversations: [conversation()] },
        }));
        harness.stub.on('GET', '/me/starred', () => ({
            body: {
                nextCursor: null,
                messages: [
                    {
                        conversationId: CONVERSATION,
                        conversationTitle: 'Hike',
                        messageId: '44444444-4444-4444-8444-444444444444' as UUID,
                        seq: 7,
                        senderName: 'Nino',
                        senderIsErased: false,
                        isOwn: false,
                        kind: ChatMessageKind.PHOTO,
                        excerpt: null,
                        sentAt: '2026-12-14T09:00:00.000Z',
                        starredAt: '2026-12-14T10:00:00.000Z',
                    },
                ],
            },
        }));
        const selected: { id: string; seq?: number }[] = [];

        render(
            <ChatNativeProvider>
                <ChatInboxScreen onSelectConversation={(id, options) => selected.push({ id, seq: options?.seq })} />
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );

        fireEvent.click(await screen.findByText('★ chat.starred.title'));
        fireEvent.click(await screen.findByText('Hike'));
        expect(screen.getByText('chat.preview.sender {"name":"Nino","text":"chat.preview.photo"}')).toBeInTheDocument();
        expect(selected).toEqual([{ id: CONVERSATION, seq: 7 }]);
    });

    it('marks a starred message in the thread only when the app turned stars on', async () => {
        const harness = createHarness({ allowStars: true });
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: conversation() }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 1, messages: [message({ seq: 1, body: 'Kept', isStarred: true })] },
        }));

        render(
            <ChatNativeProvider>
                <ChatThreadScreen conversationId={CONVERSATION} />
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );

        expect(await screen.findByText('Kept')).toBeInTheDocument();
        expect(screen.getByLabelText('chat.message.starred')).toBeInTheDocument();
    });
});
