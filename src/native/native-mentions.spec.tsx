import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CONVERSATION, conversation, ME, mentionedMessage, message } from '../testing/fixtures.js';
import { createHarness } from '../testing/render.js';

import { ChatInboxScreen } from './ChatInboxScreen.js';
import { ChatNativeProvider } from './ChatNativeProvider.js';
import { ThreadJumps } from './ThreadJumps.js';

describe('the messages that name me, on a phone', () => {
    it('are a list from the inbox, those not read said so, each opening its conversation at it', async () => {
        const harness = createHarness({ allowMentions: true });
        harness.stub.on('GET', '/conversations', () => ({
            body: { nextCursor: null, conversations: [conversation()] },
        }));
        harness.stub.on('GET', '/me/mentions', () => ({
            body: {
                messages: [mentionedMessage({ conversationTitle: 'Choir', isUnread: true })],
                nextCursor: null,
            },
        }));
        const selected: { id: string; seq?: number }[] = [];
        render(
            <ChatNativeProvider>
                <ChatInboxScreen onSelectConversation={(id, options) => selected.push({ id, seq: options?.seq })} />
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );

        fireEvent.click(await screen.findByRole('button', { name: 'chat.mentions.title' }));
        fireEvent.click(await screen.findByRole('button', { name: /^Choir\. chat\.mentions\.unread\. /u }));

        expect(selected).toEqual([{ id: CONVERSATION, seq: 7 }]);
        expect(screen.getByRole('heading', { name: 'chat.mentions.title' })).toBeInTheDocument();
    });

    it('offer to try again when they cannot be loaded', async () => {
        const harness = createHarness({ allowMentions: true });
        harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: [] } }));
        harness.stub.on('GET', '/me/mentions', () => ({ status: 500, body: { code: 'INTERNAL', message: 'no' } }));
        render(
            <ChatNativeProvider>
                <ChatInboxScreen onSelectConversation={() => undefined} />
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );

        fireEvent.click(await screen.findByRole('button', { name: 'chat.mentions.title' }));
        expect(await screen.findByText('chat.mentions.failed')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'chat.common.retry' })).toBeInTheDocument();
    });
});

it('marks a conversation that names me in the inbox on a phone, and says it, muted or not', async () => {
    const harness = createHarness();
    harness.stub.on('GET', '/conversations', () => ({
        body: {
            nextCursor: null,
            conversations: [
                conversation({ unreadCount: 5, unreadMentionCount: 2, mutedUntil: '2099-01-01T00:00:00.000Z' }),
            ],
        },
    }));
    render(
        <ChatNativeProvider>
            <ChatInboxScreen onSelectConversation={() => undefined} />
        </ChatNativeProvider>,
        { wrapper: harness.wrapper },
    );

    expect(await screen.findByRole('button', { name: /chat\.inbox\.mentioned \{"count":2\}/u })).toHaveTextContent('@');
});

describe('the buttons over an open conversation, on a phone', () => {
    const draw = (seqs: number[], isAwayFromNewest: boolean) => {
        const harness = createHarness({ allowMentions: true });
        const went: (number | 'newest')[] = [];
        const seen: number[] = [];
        const { container } = render(
            <ChatNativeProvider>
                <ThreadJumps
                    mentions={{ seqs, markSeen: (now) => seen.push(...now) }}
                    onJumpTo={(seq) => went.push(seq)}
                    isAwayFromNewest={isAwayFromNewest}
                    onJumpToNewest={() => went.push('newest')}
                />
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );

        return { went, seen, container };
    };

    it('go to the oldest message naming me, and down to the newest one', () => {
        const { went, seen } = draw([12, 30], true);

        fireEvent.click(screen.getByRole('button', { name: 'chat.mentions.jump {"count":2}' }));
        fireEvent.click(screen.getByRole('button', { name: 'chat.thread.jump-latest' }));

        expect(went).toEqual([12, 'newest']);
        expect(seen).toEqual([12]);
    });

    it('are not there for a reader at the end whom nobody named', () => {
        draw([], false);

        expect(screen.queryByRole('button')).toBeNull();
    });
});

it('counts a message naming me that is not on screen in a group opened on a phone', async () => {
    const { ChatThreadScreen } = await import('./ChatThreadScreen.js');
    const harness = createHarness({ allowMentions: true });
    harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({
        body: conversation({ isGroup: true, myLastReadSeq: 1, lastSeq: 3 }),
    }));
    harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
        body: {
            hasOlder: false,
            lastSeq: 3,
            messages: [
                message({ seq: 2, mentions: [{ userId: ME, displayName: 'Me' }] }),
                message({ seq: 3, body: 'later' }),
            ],
        },
    }));
    harness.stub.on('POST', `/conversations/${CONVERSATION}/read`, () => ({ status: 204 }));
    render(
        <ChatNativeProvider>
            <ChatThreadScreen conversationId={CONVERSATION} />
        </ChatNativeProvider>,
        { wrapper: harness.wrapper },
    );

    expect(await screen.findByRole('button', { name: 'chat.mentions.jump {"count":1}' })).toBeInTheDocument();
});
