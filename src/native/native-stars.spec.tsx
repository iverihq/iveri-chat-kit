import type { UUID } from '@iveri/contracts';
import { ChatConversationKind, ChatMessageKind } from '@iveri/contracts/chat';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CONVERSATION, conversation, message, NINO } from '../testing/fixtures.js';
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

        fireEvent.click(await screen.findByText('chat.starred.title'));
        fireEvent.click(await screen.findByText('Hike'));
        expect(screen.getByText('chat.preview.sender {"name":"Nino","text":"chat.preview.photo"}')).toBeInTheDocument();
        expect(selected).toEqual([{ id: CONVERSATION, seq: 7 }]);

        // The list says what it is, and its one button leads back to the links and the conversations.
        expect(screen.getByRole('heading', { name: 'chat.starred.title' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'chat.starred.title' })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'chat.starred.back' }));
        expect(screen.getByRole('button', { name: 'chat.starred.title' })).toBeInTheDocument();
        expect(screen.queryByText('Hike')).toBeNull();
    });

    it('asks for the stars of the product its inbox shows, and names a two-person product chat by the person', async () => {
        const harness = createHarness({ allowStars: true });
        harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: [] } }));
        harness.stub.on('GET', '/me/starred', () => ({
            body: {
                nextCursor: null,
                messages: [
                    {
                        conversationId: CONVERSATION,
                        conversationTitle: 'chat.title.hr-direct',
                        conversation: {
                            kind: ChatConversationKind.CONTEXT,
                            title: 'chat.title.hr-direct',
                            subtitle: null,
                            avatar: null,
                            other: {
                                userId: NINO,
                                externalId: null,
                                displayName: 'Ana Beridze',
                                handle: null,
                                avatar: null,
                                lastActiveAt: null,
                                isErased: false,
                            },
                            isGroup: false,
                            context: { product: 'hr', type: 'direct', id: 'pair-1', link: null },
                        },
                        messageId: '44444444-4444-4444-8444-444444444444' as UUID,
                        seq: 7,
                        senderName: 'Ana Beridze',
                        senderIsErased: false,
                        isOwn: false,
                        kind: ChatMessageKind.TEXT,
                        excerpt: 'The rota',
                        sentAt: '2026-12-14T09:00:00.000Z',
                        starredAt: '2026-12-14T10:00:00.000Z',
                    },
                ],
            },
        }));

        render(
            <ChatNativeProvider>
                <ChatInboxScreen product="hr" onSelectConversation={() => undefined} />
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );

        fireEvent.click(await screen.findByText('chat.starred.title'));
        expect(await screen.findByText('Ana Beridze')).toBeInTheDocument();
        expect(screen.getByText('chat.title.hr-direct')).toBeInTheDocument();
        expect(
            harness.stub.requests
                .filter((request) => request.path === '/me/starred')
                .map((request) => request.query.get('product')),
        ).toEqual(['hr']);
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

    it('forget a jump whose conversation was closed on the way', async () => {
        const harness = createHarness({ allowStars: true });
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: conversation() }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 1, messages: [message({ seq: 1, body: 'Kept' })] },
        }));
        const frames: FrameRequestCallback[] = [];
        vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run));
        const { unmount } = render(
            <ChatNativeProvider>
                <ChatThreadScreen conversationId={CONVERSATION} focusSeq={1} />
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );
        await screen.findByText('Kept');
        await waitFor(() => {
            expect(frames.length).toBeGreaterThan(0);
        });
        unmount();
        const timers = vi.spyOn(globalThis, 'setTimeout');
        for (let turn = 0; turn < 4; turn += 1) {
            for (const run of frames.splice(0)) run(0);
            await Promise.resolve();
            await Promise.resolve();
        }

        expect(timers.mock.calls.filter(([, delay]) => delay === 1_800)).toEqual([]);
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });
});
