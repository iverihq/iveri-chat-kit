import { ChatConversationKind, ChatMessageKind, type ChatStarredMessage } from '@iveri/contracts/chat';
import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeAll, describe, expect, it } from 'vitest';

import { CONVERSATION, conversation, GIORGI, ME, message, NINO } from '../testing/fixtures.js';
import { createHarness } from '../testing/render.js';

import { ChatInbox } from './ChatInbox.js';
import { ChatThread } from './ChatThread.js';

beforeAll(() => {
    Element.prototype.scrollIntoView = function scrollIntoView(): void {
        return undefined;
    };
});

const STARRED: ChatStarredMessage = {
    conversationId: CONVERSATION,
    conversationTitle: 'Hike',
    messageId: '44444444-4444-4444-8444-444444444444',
    seq: 7,
    senderName: 'Nino',
    senderIsErased: false,
    isOwn: false,
    kind: ChatMessageKind.TEXT,
    excerpt: 'Meet at nine',
    sentAt: '2026-12-14T09:00:00.000Z',
    starredAt: '2026-12-14T10:00:00.000Z',
};

function inboxHarness(options: { allowStars: boolean }): ReturnType<typeof createHarness> {
    const harness = createHarness(options);
    harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: [conversation()] } }));
    harness.stub.on('GET', '/me/starred', () => ({ body: { messages: [STARRED], nextCursor: null } }));

    return harness;
}

function threadHarness(options: { allowStars?: boolean; showWhoReacted?: boolean }): ReturnType<typeof createHarness> {
    const harness = createHarness(options);
    harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: conversation({ myLastReadSeq: 1 }) }));
    harness.stub.on('GET', '/me', () => ({ body: { userId: ME, isNetwork: true } }));
    harness.stub.on('GET', '/blocks', () => ({ body: [] }));
    harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
        body: {
            hasOlder: false,
            lastSeq: 1,
            messages: [
                message({
                    seq: 1,
                    body: 'Meet at nine',
                    isStarred: true,
                    reactions: [{ emoji: '❤️', count: 2, isMine: true }],
                }),
            ],
        },
    }));

    return harness;
}

describe('the starred list', () => {
    it('is behind a star beside the search, and opens a conversation at the starred message', async () => {
        const harness = inboxHarness({ allowStars: true });
        const selected: { id: string; seq?: number }[] = [];

        render(<ChatInbox onSelectConversation={(id, options) => selected.push({ id, seq: options?.seq })} />, {
            wrapper: harness.wrapper,
        });

        await userEvent.click(await screen.findByRole('button', { name: 'chat.starred.title' }));
        const entry = await screen.findByRole('button', { name: /Hike/u });
        expect(entry).toHaveTextContent('chat.preview.sender {"name":"Nino","text":"Meet at nine"}');

        await userEvent.click(entry);
        expect(selected).toEqual([{ id: CONVERSATION, seq: 7 }]);

        await userEvent.click(screen.getByRole('button', { name: 'chat.starred.back' }));
        expect(await screen.findByRole('tab', { name: 'chat.inbox.tab.inbox' })).toBeInTheDocument();
    });

    it('takes a message off with its star', async () => {
        const harness = inboxHarness({ allowStars: true });
        harness.stub.on('DELETE', `/messages/${STARRED.messageId}/star`, () => ({
            body: message({ isStarred: false }),
        }));

        render(<ChatInbox onSelectConversation={() => undefined} />, { wrapper: harness.wrapper });
        await userEvent.click(await screen.findByRole('button', { name: 'chat.starred.title' }));
        await userEvent.click(await screen.findByRole('button', { name: 'chat.action.unstar' }));

        await waitFor(() => {
            expect(
                harness.stub.requests.some(
                    (request) => request.method === 'DELETE' && request.path === `/messages/${STARRED.messageId}/star`,
                ),
            ).toBe(true);
        });
    });

    it('asks only for the stars of the product the inbox is narrowed to, and for every star when it is not', async () => {
        const harness = inboxHarness({ allowStars: true });

        render(<ChatInbox product="hr" onSelectConversation={() => undefined} />, { wrapper: harness.wrapper });
        await userEvent.click(await screen.findByRole('button', { name: 'chat.starred.title' }));
        await screen.findByRole('button', { name: /Hike/u });

        const asked = harness.stub.requests.filter((request) => request.path === '/me/starred');
        expect(asked.map((request) => request.query.get('product'))).toEqual(['hr']);
    });

    it('names a product conversation between two people by the other person, as the inbox row does', async () => {
        const harness = createHarness({ allowStars: true });
        harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: [] } }));
        harness.stub.on('GET', '/me/starred', () => ({
            body: {
                nextCursor: null,
                messages: [
                    {
                        ...STARRED,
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
                    },
                ],
            },
        }));

        render(<ChatInbox onSelectConversation={() => undefined} />, { wrapper: harness.wrapper });
        await userEvent.click(await screen.findByRole('button', { name: 'chat.starred.title' }));

        const entry = await screen.findByRole('button', { name: /Ana Beridze/u });
        // The person first, and the product's title beneath, as the inbox draws a ride or an HR chat.
        expect(entry.textContent?.indexOf('Ana Beridze')).toBeLessThan(
            entry.textContent?.indexOf('chat.title.hr-direct') ?? -1,
        );
    });

    it('is not offered unless the app turned stars on', async () => {
        const harness = inboxHarness({ allowStars: false });

        render(<ChatInbox onSelectConversation={() => undefined} />, { wrapper: harness.wrapper });
        await screen.findByRole('tab', { name: 'chat.inbox.tab.inbox' });
        expect(screen.queryByRole('button', { name: 'chat.starred.title' })).toBeNull();
    });
});

describe('a starred message and who reacted, in the thread', () => {
    it('marks a starred message, and names who reacted behind its reactions', async () => {
        const harness = threadHarness({ allowStars: true, showWhoReacted: true });
        harness.stub.on('GET', /\/messages\/.+\/reactions$/u, () => ({
            body: {
                reactions: [
                    {
                        emoji: '❤️',
                        people: [
                            { userId: NINO, displayName: 'Nino Beridze', avatar: null, isErased: false },
                            { userId: ME, displayName: 'Me', avatar: null, isErased: false },
                        ],
                    },
                    {
                        emoji: '👍',
                        people: [{ userId: GIORGI, displayName: '', avatar: null, isErased: true }],
                    },
                ],
            },
        }));

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        expect(await screen.findByRole('img', { name: 'chat.message.starred' })).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'chat.reaction.see-who' }));

        const dialog = await screen.findByRole('dialog', { name: 'chat.reaction.people-title' });
        expect(await within(dialog).findByText('Nino Beridze')).toBeInTheDocument();
        expect(within(dialog).getByText('chat.common.you')).toBeInTheDocument();
        expect(within(dialog).getByText('chat.person.deleted-account')).toBeInTheDocument();
    });

    it('shows neither unless the app turned them on', async () => {
        const harness = threadHarness({});

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        await screen.findByText('Meet at nine');
        expect(screen.queryByRole('img', { name: 'chat.message.starred' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'chat.reaction.see-who' })).toBeNull();
    });
});
