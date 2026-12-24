import type { ChatAttachment, ChatConversationSummary } from '@iveri/contracts/chat';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CONVERSATION, conversation, message, sharedMedia } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { ChatInboxScreen } from './ChatInboxScreen.js';
import { ChatNativeProvider } from './ChatNativeProvider.js';
import { ChatThreadScreen } from './ChatThreadScreen.js';

const OLD = 'a0000000-0000-4000-8000-000000000001';

function named(id: string, title: string): ChatConversationSummary {
    return { ...conversation({ id: id as ChatConversationSummary['id'] }), isGroup: true, title, other: null };
}

/** An inbox of two pages: today's group, and one last written to in spring. */
function inbox(options: { showSearch?: boolean; canSearch?: boolean } = {}): {
    harness: TestHarness;
    onSelect: ReturnType<typeof vi.fn>;
} {
    const harness = createHarness({ allowStars: true });
    harness.stub.on('GET', '/conversations', (request) =>
        request.query.get('cursor') === null
            ? { body: { conversations: [named(CONVERSATION, 'Saturday hike')], nextCursor: 'next' } }
            : { body: { conversations: [named(OLD, 'Spring garden')], nextCursor: null } },
    );
    harness.stub.on('GET', '/search/messages', (request) => {
        if (options.canSearch === false) return { status: 500, body: {} };

        return {
            body:
                request.query.get('q') === 'boots'
                    ? [
                          {
                              messageId: 'b0000000-0000-4000-8000-000000000001',
                              conversationId: OLD,
                              conversationTitle: 'Spring garden',
                              senderName: 'Nino',
                              excerpt: 'Bring boots',
                              seq: 14,
                              sentAt: '2026-04-02T10:00:00.000Z',
                          },
                      ]
                    : [],
        };
    });
    const onSelect = vi.fn();
    render(
        <ChatNativeProvider>
            <ChatInboxScreen onSelectConversation={onSelect} showSearch={options.showSearch ?? true} />
        </ChatNativeProvider>,
        { wrapper: harness.wrapper },
    );

    return { harness, onSelect };
}

const typeIn = (value: string): void => {
    fireEvent.change(screen.getByLabelText('chat.inbox.search.label'), { target: { value } });
};

describe('searching the inbox on a phone', () => {
    it('finds a conversation from a later page by its name', async () => {
        const { onSelect } = inbox();
        await screen.findByText('Saturday hike');
        typeIn('garden');
        fireEvent.click(await screen.findByText('Spring garden'));

        expect(onSelect).toHaveBeenCalledWith(OLD);
        expect(screen.queryByText('Saturday hike')).toBeNull();
        expect(screen.queryByText('chat.starred.title')).toBeNull();
    });

    it('finds a message by its text and opens the conversation at it', async () => {
        const { onSelect } = inbox();
        await screen.findByText('Saturday hike');
        typeIn('boots');
        fireEvent.click(await screen.findByText(/Bring boots/u));

        expect(onSelect).toHaveBeenCalledWith(OLD, { seq: 14 });
    });

    it('says when nothing matches, and the cross brings the conversations back', async () => {
        inbox();
        await screen.findByText('Saturday hike');
        typeIn('zebra');
        expect(await screen.findByText(/chat\.inbox\.search\.empty/u)).toBeInTheDocument();

        fireEvent.click(screen.getByLabelText('chat.inbox.search.clear'));
        expect(await screen.findByText('Saturday hike')).toBeInTheDocument();
    });

    it('never says "nothing" when the messages could not be searched', async () => {
        inbox({ canSearch: false });
        await screen.findByText('Saturday hike');
        typeIn('zebra');

        expect(await screen.findByText('chat.thread.search.error')).toBeInTheDocument();
        expect(screen.queryByText(/chat\.inbox\.search\.empty/u)).toBeNull();
    });

    it('is not there until the app asks for it', async () => {
        inbox({ showSearch: false });
        await screen.findByText('Saturday hike');
        expect(screen.queryByLabelText('chat.inbox.search.label')).toBeNull();
    });
});

describe('a photograph on a phone', () => {
    const photo = (id: string): ChatAttachment => ({
        ...sharedMedia().attachment,
        id: `c0000000-0000-4000-8000-00000000000${id}`,
        url: `http://files.test/${id}.jpg`,
        fileName: `${id}.jpg`,
    });

    it('opens over the screen with who sent it and their words, and moves through the message’s others', async () => {
        const harness = createHarness();
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: conversation() }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: {
                hasOlder: false,
                lastSeq: 1,
                messages: [
                    message({ seq: 1, body: 'From the top', attachments: [photo('1'), photo('2'), photo('3')] }),
                ],
            },
        }));
        const openUrl = vi.fn();
        render(
            <ChatNativeProvider capabilities={{ openUrl }}>
                <ChatThreadScreen conversationId={CONVERSATION} />
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );
        const opening = await screen.findAllByLabelText('chat.message.open-photo');
        // Who took it is said even where the bubble shows no name, as between two people.
        expect(screen.queryByLabelText('chat.message.photo {"name":""}')).toBeNull();
        fireEvent.click(opening[1]);
        const isAt = (index: number): Promise<HTMLElement> =>
            screen.findByText((text) => text.startsWith('chat.lightbox.label') && text.includes(String(index)));
        expect(await isAt(2)).toBeInTheDocument();
        expect(screen.getAllByText('From the top')).toHaveLength(2);

        fireEvent.click(screen.getByLabelText('chat.lightbox.next'));
        expect(await isAt(3)).toBeInTheDocument();
        expect(screen.getByLabelText('chat.lightbox.next')).toHaveAttribute('aria-disabled', 'true');
        fireEvent.click(screen.getByLabelText(/chat\.message\.download/u));
        expect(openUrl).toHaveBeenCalledWith('http://files.test/3.jpg');

        fireEvent.click(screen.getByLabelText('chat.common.close'));
        await waitFor(() => {
            expect(screen.queryByLabelText('chat.lightbox.next')).toBeNull();
        });
    });
});
