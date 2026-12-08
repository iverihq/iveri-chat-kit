import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { UUID } from '@iveri/contracts';
import { ChatAttachmentKind, ChatConversationKind, ChatMessageKind, ChatRefusal } from '@iveri/contracts/chat';
import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeAll, describe, expect, it } from 'vitest';

import { CHAT_KIT_DEFAULT_CATALOGUE } from '../i18n/index.js';
import { CONVERSATION, conversation, ME, message, NINO, ownMessage, participant } from '../testing/fixtures.js';
import { createHarness } from '../testing/render.js';
import type { ChatTheme } from '../theme/index.js';

import { ChatDialog } from './ChatDialog.js';
import { ChatInbox } from './ChatInbox.js';
import { ChatThread } from './ChatThread.js';

beforeAll(() => {
    // jsdom lays nothing out; the thread scrolls a message into view when a quote is followed.
    Element.prototype.scrollIntoView = function scrollIntoView(): void {
        return undefined;
    };
});

function threadHarness(overrides: Parameters<typeof conversation>[0] = {}): ReturnType<typeof createHarness> {
    const harness = createHarness();
    harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({
        body: conversation({ myLastReadSeq: 5, ...overrides }),
    }));
    harness.stub.on('GET', '/me', () => ({ body: { userId: ME, isNetwork: true } }));
    harness.stub.on('GET', '/blocks', () => ({ body: [] }));

    return harness;
}

describe('ChatThread', () => {
    it('draws a notice as a notice, a deleted message as deleted, an edit, and a reply’s quote', async () => {
        const harness = threadHarness();
        const quoted = message({ seq: 1, body: 'Where are you?' });
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: {
                hasOlder: false,
                lastSeq: 5,
                messages: [
                    quoted,
                    message({
                        seq: 2,
                        sender: null,
                        kind: ChatMessageKind.SYSTEM,
                        body: null,
                        systemKey: 'chat.system.member-added',
                        systemVariables: { actor: 'Nino', name: 'Giorgi' },
                    }),
                    message({ seq: 3, body: null, isDeleted: true }),
                    message({ seq: 4, body: 'Changed my mind', editedAt: '2026-11-11T10:05:00.000Z' }),
                    ownMessage({
                        seq: 5,
                        body: 'Outside the bakery',
                        replyTo: {
                            id: quoted.id,
                            seq: 1,
                            senderName: 'Nino Beridze',
                            senderIsErased: false,
                            kind: ChatMessageKind.TEXT,
                            excerpt: 'Where are you?',
                            isDeleted: false,
                        },
                    }),
                ],
            },
        }));

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        const log = await screen.findByRole('log', { name: 'chat.thread.messages' });
        const notice = await within(log).findByText('chat.system.member-added {"actor":"Nino","name":"Giorgi"}');
        // A notice is never a person's bubble: no time, no sender, no actions beside it.
        expect(notice.closest('[data-message-id]')).toBeNull();
        expect(within(log).getByText('chat.message.deleted')).toBeInTheDocument();
        expect(within(log).getByText('Changed my mind').closest('[data-message-id]')).toHaveTextContent(
            'chat.message.edited',
        );

        const quote = within(log).getByRole('button', { name: 'chat.message.reply-quote {"name":"Nino Beridze"}' });
        expect(quote).toHaveTextContent('Where are you?');
        await userEvent.click(quote);
        await waitFor(() => {
            expect(log.querySelector('[data-seq="1"] > div')).toHaveClass('ring-2');
        });
    });

    it('searches in this conversation, newest match first, and steps up the thread to an earlier one', async () => {
        const harness = threadHarness();
        const messages = [1, 2, 3, 4, 5].map((seq) =>
            message({ seq, body: seq === 2 || seq === 4 ? `the map, ${seq}` : `nothing ${seq}` }),
        );
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 5, messages },
        }));
        harness.stub.on('GET', '/search/messages', () => ({
            body: [4, 2].map((seq) => ({
                conversationId: CONVERSATION,
                conversationTitle: 'Nino',
                messageId: messages[seq - 1].id,
                seq,
                senderName: 'Nino',
                excerpt: `the map, ${seq}`,
                sentAt: messages[seq - 1].sentAt,
            })),
        }));

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        const log = await screen.findByRole('log', { name: 'chat.thread.messages' });
        await within(log).findByText('the map, 4');

        await userEvent.click(screen.getByRole('button', { name: 'chat.thread.search.open' }));
        await userEvent.type(screen.getByRole('searchbox', { name: 'chat.thread.search.open' }), 'map');

        expect(await screen.findByText('chat.thread.search.position {"index":1,"count":2}')).toBeInTheDocument();
        const searched = harness.stub.requests.find((request) => request.path === '/search/messages');
        expect(searched?.query.get('conversationId')).toBe(CONVERSATION);
        await waitFor(() => {
            expect(log.querySelector('[data-seq="4"] > div')).toHaveClass('ring-2');
        });
        expect(screen.getByRole('button', { name: 'chat.thread.search.newer' })).toBeDisabled();

        await userEvent.click(screen.getByRole('button', { name: 'chat.thread.search.older' }));

        expect(await screen.findByText('chat.thread.search.position {"index":2,"count":2}')).toBeInTheDocument();
        await waitFor(() => {
            expect(log.querySelector('[data-seq="2"] > div')).toHaveClass('ring-2');
        });
        expect(screen.getByRole('button', { name: 'chat.thread.search.older' })).toBeDisabled();

        await userEvent.type(screen.getByRole('searchbox', { name: 'chat.thread.search.open' }), '{Escape}');
        expect(screen.queryByRole('search')).not.toBeInTheDocument();
    });

    it('closes the composer with the refusal in words, and offers to accept a request', async () => {
        const harness = threadHarness({ canSend: false, refusal: ChatRefusal.REQUEST_PENDING, isRequest: true });
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 0, messages: [] },
        }));

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        expect(await screen.findByText('chat.refusal.request-pending')).toBeInTheDocument();
        expect(screen.queryByRole('textbox', { name: 'chat.composer.label' })).toBeNull();
        expect(screen.getByRole('button', { name: 'chat.thread.request.accept' })).toBeInTheDocument();
    });

    it('sends on Enter and keeps Shift+Enter for a new line', async () => {
        const harness = threadHarness();
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 0, messages: [] },
        }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/messages`, (request) => ({
            status: 201,
            body: ownMessage({ seq: 1, body: (request.body as { body: string }).body }),
        }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/typing`, () => ({ body: { accepted: true } }));

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        const field = await screen.findByRole('textbox', { name: 'chat.composer.label' });

        await userEvent.type(field, 'first line{Shift>}{Enter}{/Shift}second{Enter}');

        await waitFor(() => {
            const post = harness.stub.requests.find(
                (request) => request.method === 'POST' && request.path.endsWith('/messages'),
            );
            expect((post?.body as { body: string } | undefined)?.body).toBe('first line\nsecond');
        });
        expect(field).toHaveValue('');
    });

    it('tells the others I stopped when I erase everything and when I send, and starts again at once', async () => {
        const harness = threadHarness();
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 0, messages: [] },
        }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/messages`, (request) => ({
            status: 201,
            body: ownMessage({ seq: 1, body: (request.body as { body: string }).body }),
        }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/typing`, () => ({ body: { accepted: true } }));
        const signals = (): unknown[] =>
            harness.stub.requests
                .filter((request) => request.path.endsWith('/typing'))
                .map((request) => (request.body as { isTyping?: boolean } | undefined)?.isTyping ?? 'start');

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        const field = await screen.findByRole('textbox', { name: 'chat.composer.label' });

        await userEvent.type(field, 'ab');
        await userEvent.clear(field);
        await userEvent.type(field, 'c{Enter}');

        await waitFor(() => {
            expect(signals()).toEqual(['start', false, 'start', false]);
        });
    });

    it('leads a ride’s chat with the other person and their translated label', async () => {
        const harness = threadHarness({
            kind: ChatConversationKind.CONTEXT,
            title: 'chat.title.taxi-ride',
            other: null,
            participants: [
                participant({ userId: ME, isMe: true, label: 'chat.label.passenger' }),
                participant({ displayName: 'Giorgi B.', label: 'chat.label.driver' }),
            ],
        });
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 0, messages: [] },
        }));

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        const header = await screen.findByRole('banner');
        expect(within(header).getByText('Giorgi B.')).toBeInTheDocument();
        expect(within(header).getByText('chat.label.driver')).toBeInTheDocument();
        expect(within(header).getByText('chat.title.taxi-ride')).toBeInTheDocument();
    });

    it('heads a conversation with somebody who deleted their account "Deleted account", never an empty name', async () => {
        const gone = { displayName: '', handle: null, isErased: true };
        const harness = threadHarness({
            title: '',
            other: { userId: NINO, externalId: null, avatar: null, lastActiveAt: null, ...gone },
            participants: [participant({ userId: ME, displayName: 'Me', isMe: true }), participant(gone)],
            canSend: false,
            refusal: ChatRefusal.CLOSED,
        });
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: {
                hasOlder: false,
                lastSeq: 1,
                messages: [
                    message({
                        seq: 1,
                        body: null,
                        isDeleted: true,
                        sender: { userId: NINO, displayName: '', avatar: null, isErased: true },
                    }),
                ],
            },
        }));

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        const header = await screen.findByRole('banner');
        expect(within(header).getByText('chat.person.deleted-account')).toBeInTheDocument();
    });
});

describe('ChatThread with no translate, as a customer mounts it', () => {
    it('reads in the words the kit carries, in the reader’s language, and in the app’s own notice words', async () => {
        const harness = createHarness({
            translate: 'bundled',
            locale: 'ka',
            messages: { en: { 'acme.order.shipped': 'Order {order} is on its way' } },
        });
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: conversation({ myLastReadSeq: 2 }) }));
        harness.stub.on('GET', '/me', () => ({ body: { userId: ME, isNetwork: true } }));
        harness.stub.on('GET', '/blocks', () => ({ body: [] }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: {
                hasOlder: false,
                lastSeq: 3,
                messages: [
                    message({
                        seq: 1,
                        sender: null,
                        kind: ChatMessageKind.SYSTEM,
                        body: null,
                        systemKey: 'acme.order.shipped',
                        systemVariables: { order: 'A-17' },
                    }),
                    message({
                        seq: 2,
                        sender: null,
                        kind: ChatMessageKind.SYSTEM,
                        body: null,
                        systemKey: 'acme.unheard-of',
                        systemVariables: {},
                    }),
                    message({
                        seq: 3,
                        sender: null,
                        kind: ChatMessageKind.SYSTEM,
                        body: null,
                        systemKey: 'chat.system.closed',
                    }),
                ],
            },
        }));

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        const log = await screen.findByRole('log');
        // The app's notice has only English words, so a Georgian reader gets them rather than a key.
        expect(await within(log).findByText('Order A-17 is on its way')).toBeInTheDocument();
        const ka = (key: string): string => CHAT_KIT_DEFAULT_CATALOGUE.messages.ka?.[key] ?? key;
        expect(within(log).getByText(ka('chat.system.unknown'))).toBeInTheDocument();
        expect(within(log).getByText(ka('chat.system.closed'))).toBeInTheDocument();
        expect(screen.getByRole('textbox', { name: ka('chat.composer.label') })).toBeInTheDocument();
        expect(document.body.textContent).not.toMatch(/\bchat\.[a-z-]+\.[a-z-]/u);
    });
});

describe('ChatThread after a request is accepted', () => {
    it('reports reading once accepted, without a reload, and never while it was a request', async () => {
        const harness = createHarness();
        let accepted = false;
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({
            body: accepted
                ? conversation({ lastSeq: 2, unreadCount: 2 })
                : conversation({
                      isRequest: true,
                      canSend: false,
                      refusal: ChatRefusal.REQUEST_PENDING,
                      lastSeq: 2,
                      unreadCount: 2,
                  }),
        }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 2, messages: [message({ seq: 1 }), message({ seq: 2 })] },
        }));
        harness.stub.on('GET', '/me', () => ({ body: { userId: ME, isNetwork: true } }));
        harness.stub.on('GET', '/blocks', () => ({ body: [] }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/accept`, () => {
            accepted = true;

            return { body: conversation({ lastSeq: 2, unreadCount: 2 }) };
        });
        harness.stub.on('POST', `/conversations/${CONVERSATION}/read`, () => ({ status: 204 }));
        const reads = (): number => harness.stub.requests.filter((request) => request.path.endsWith('/read')).length;

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findByText('Message 2');
        await new Promise((resolve) => setTimeout(resolve, 700));
        expect(reads()).toBe(0);

        await userEvent.click(screen.getByRole('button', { name: 'chat.thread.request.accept' }));

        await waitFor(
            () => {
                expect(harness.stub.requests.find((request) => request.path.endsWith('/read'))?.body).toEqual({
                    seq: 2,
                });
            },
            { timeout: 3000 },
        );
    });
});

describe('ChatThread in an embedding', () => {
    it('offers only the attachments and controls the embedding allows, and names its back control', async () => {
        const harness = threadHarness();
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 0, messages: [] },
        }));

        render(
            <ChatThread
                conversationId={CONVERSATION}
                onBack={() => undefined}
                backLabel="Back to the ride"
                attachmentKinds={[ChatAttachmentKind.PHOTO]}
                allowVoice={false}
            />,
            { wrapper: harness.wrapper },
        );

        expect(await screen.findByRole('button', { name: 'Back to the ride' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'chat.composer.record' })).toBeNull();
        expect(screen.getByRole('button', { name: 'chat.composer.send' })).toBeDisabled();
        await userEvent.click(screen.getByRole('button', { name: 'chat.composer.attach' }));
        expect(screen.getByRole('menuitem', { name: 'chat.composer.attach-photo' })).toBeInTheDocument();
        expect(screen.queryByRole('menuitem', { name: 'chat.composer.attach-file' })).toBeNull();
    });

    it('offers no Accept on a request that has closed', async () => {
        const harness = threadHarness({
            isRequest: true,
            canSend: false,
            refusal: ChatRefusal.CLOSED,
            closedAt: '2026-11-11T10:00:00.000Z',
        });
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 0, messages: [] },
        }));

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        expect(await screen.findByText('chat.refusal.closed')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'chat.thread.request.accept' })).toBeNull();
    });
});

describe('ChatThread layout', () => {
    it('grows the reaction picker toward the bubble, and lets the day label scroll with its day', async () => {
        const harness = threadHarness();
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: {
                hasOlder: false,
                lastSeq: 2,
                messages: [message({ seq: 1, body: 'Theirs' }), ownMessage({ seq: 2, body: 'Mine' })],
            },
        }));

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        const log = await screen.findByRole('log');
        await within(log).findByText('Mine');

        const [theirs, mine] = within(log).getAllByRole('button', { name: 'chat.reaction.add' });
        // The toolbar sits beside the bubble, to the right of theirs and to the left of mine, so the picker grows
        // back over the bubble, where the thread has room.
        await userEvent.click(theirs);
        expect(within(log).getByRole('group', { name: 'chat.reaction.quick' })).toHaveClass('end-0');
        await userEvent.click(theirs);
        await userEvent.click(mine);
        expect(within(log).getByRole('group', { name: 'chat.reaction.quick' })).toHaveClass('start-0');

        expect(log.querySelector('.sticky')).toBeNull();
    });

    it('closes the reaction picker on a click outside and on Escape, and never shows it with the menu', async () => {
        const harness = threadHarness();
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 1, messages: [message({ seq: 1, body: 'Theirs' })] },
        }));

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        const log = await screen.findByRole('log');
        await within(log).findByText('Theirs');
        const picker = (): HTMLElement | null => within(log).queryByRole('group', { name: 'chat.reaction.quick' });
        const react = within(log).getByRole('button', { name: 'chat.reaction.add' });
        const more = within(log).getByRole('button', { name: 'chat.action.more' });

        await userEvent.click(react);
        expect(picker()).not.toBeNull();
        await userEvent.click(within(log).getByText('Theirs'));
        expect(picker()).toBeNull();

        // Focus is on the button after clicking it, not in the picker, and Escape still closes it.
        await userEvent.click(react);
        expect(react).toHaveFocus();
        await userEvent.keyboard('{Escape}');
        expect(picker()).toBeNull();

        // One click opens the menu while the picker is open, and the picker goes; the picker then takes the menu's place.
        await userEvent.click(react);
        await userEvent.click(more);
        expect(picker()).toBeNull();
        expect(screen.getByRole('menu', { name: 'chat.action.more' })).toBeInTheDocument();
        await userEvent.click(react);
        expect(picker()).not.toBeNull();
        expect(screen.queryByRole('menu', { name: 'chat.action.more' })).toBeNull();
    });
});

describe('Polls and forwarding', () => {
    const POLL_ID = '6a4b2f0e-0000-4000-8000-000000000098' as UUID;
    const pollMessage = (isMine = false) =>
        message({
            id: POLL_ID,
            seq: 1,
            kind: ChatMessageKind.POLL,
            body: 'Which day?',
            poll: {
                options: [
                    { index: 0, text: 'Saturday', voteCount: isMine ? 1 : 0, isMine },
                    { index: 1, text: 'Sunday', voteCount: 0, isMine: false },
                ],
                allowsMultiple: false,
                isAnonymous: true,
                voterCount: isMine ? 1 : 0,
                closedAt: null,
                canClose: false,
            },
        });

    it('votes with a tap, shows the bars only after my vote, and never says who voted in an anonymous poll', async () => {
        const harness = threadHarness({ kind: ChatConversationKind.GROUP, isGroup: true });
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 1, messages: [pollMessage()] },
        }));
        harness.stub.on('PUT', `/messages/${POLL_ID}/poll/vote`, () => ({ body: pollMessage(true) }));

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        const log = await screen.findByRole('log');
        const saturday = await within(log).findByRole('radio', { name: 'Saturday' });

        expect(within(log).queryByText('0%')).toBeNull();
        expect(within(log).queryByRole('button', { name: 'chat.poll.see-votes' })).toBeNull();
        await userEvent.click(saturday);

        await waitFor(() => {
            expect(harness.stub.requests.some((request) => request.path.endsWith('/poll/vote'))).toBe(true);
        });
        const vote = harness.stub.requests.find((request) => request.path.endsWith('/poll/vote'));
        expect(vote?.body).toEqual({ optionIndexes: [0] });
        expect(await within(log).findByText('100%')).toBeInTheDocument();
    });

    it('forwards to the chosen conversations and closes when every one took it', async () => {
        const harness = threadHarness();
        const other = conversation({
            id: '6a4b2f0e-0000-4000-8000-000000000099',
            title: 'Hiking group',
            kind: ChatConversationKind.GROUP,
        });
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 1, messages: [message({ seq: 1, body: 'Meet at nine' })] },
        }));
        harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: [other] } }));
        harness.stub.on('POST', /\/forward$/u, () => ({
            body: { results: [{ conversationId: other.id, message: null, refusal: null }] },
        }));

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        const log = await screen.findByRole('log');
        await within(log).findByText('Meet at nine');
        await userEvent.click(within(log).getByRole('button', { name: 'chat.action.more' }));
        await userEvent.click(screen.getByRole('menuitem', { name: 'chat.action.forward' }));

        const dialog = await screen.findByRole('dialog', { name: 'chat.forward.title' });
        await userEvent.click(await within(dialog).findByRole('checkbox', { name: 'Hiking group' }));
        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.forward.send {"count":1}' }));

        await waitFor(() => {
            expect(screen.queryByRole('dialog', { name: 'chat.forward.title' })).toBeNull();
        });
        const sent = harness.stub.requests.find((request) => request.path.endsWith('/forward'));
        expect(
            (sent?.body as { targets: { conversationId: string }[] }).targets.map((target) => target.conversationId),
        ).toEqual([other.id]);
    });
});

describe('MessageList', () => {
    it('puts the thread back when the browser scrolls it sideways to reach a menu past its edge', async () => {
        const harness = threadHarness();
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 1, messages: [message({ seq: 1, body: 'Theirs' })] },
        }));

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        const log = await screen.findByRole('log');
        log.scrollLeft = 55;
        log.dispatchEvent(new Event('scroll'));

        expect(log.scrollLeft).toBe(0);
    });
});

describe('ChatInbox', () => {
    it('lists conversations with unread counts in words, and moves between folders', async () => {
        const harness = createHarness();
        harness.stub.on('GET', '/conversations', (request) => ({
            body: {
                nextCursor: null,
                conversations:
                    request.query.get('folder') === 'requests'
                        ? []
                        : [
                              conversation({
                                  unreadCount: 140,
                                  lastMessage: {
                                      seq: 3,
                                      kind: ChatMessageKind.TEXT,
                                      excerpt: 'See you',
                                      systemKey: null,
                                      systemVariables: null,
                                      senderName: 'Nino',
                                      senderIsErased: false,
                                      isOwn: false,
                                      isDeleted: false,
                                      sentAt: '2026-11-11T09:00:00.000Z',
                                  },
                              }),
                          ],
            },
        }));
        harness.stub.on('GET', '/search/messages', () => ({ body: [] }));
        const selected: string[] = [];

        render(<ChatInbox onSelectConversation={(id) => selected.push(id)} />, { wrapper: harness.wrapper });

        const row = await screen.findByRole('button', { name: /^Nino Beridze/u });
        expect(row).toHaveTextContent('99+');
        expect(row).toHaveTextContent('chat.inbox.unread {"count":140}');
        await userEvent.click(row);
        expect(selected).toEqual([CONVERSATION]);

        await userEvent.click(screen.getByRole('tab', { name: 'chat.inbox.tab.requests' }));
        expect(await screen.findByText('chat.inbox.empty.requests')).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: 'chat.inbox.tab.requests' })).toHaveAttribute('aria-selected', 'true');
    });
});

describe('Marking a conversation unread', () => {
    it('marks a read conversation unread from its row, and the row says so with a dot', async () => {
        const harness = createHarness();
        let marked = false;
        harness.stub.on('GET', '/conversations', () => ({
            body: {
                nextCursor: null,
                conversations: [conversation({ lastSeq: 4, myLastReadSeq: 4, isMarkedUnread: marked })],
            },
        }));
        harness.stub.on('GET', '/search/messages', () => ({ body: [] }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({
            body: conversation({ lastSeq: 4, myLastReadSeq: 4, isMarkedUnread: marked }),
        }));
        harness.stub.on('PATCH', `/conversations/${CONVERSATION}/me`, () => {
            marked = true;

            return { body: conversation({ lastSeq: 4, myLastReadSeq: 4, isMarkedUnread: true }) };
        });

        render(<ChatInbox onSelectConversation={() => undefined} />, { wrapper: harness.wrapper });
        const row = await screen.findByRole('button', { name: /^Nino Beridze/u });
        expect(row).not.toHaveTextContent('chat.inbox.marked-unread');

        await userEvent.click(screen.getByRole('button', { name: /chat\.inbox\.options/u }));
        expect(screen.queryByRole('menuitem', { name: 'chat.action.mark-read' })).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('menuitem', { name: 'chat.action.mark-unread' }));

        await waitFor(() => {
            expect(row).toHaveTextContent('chat.inbox.marked-unread');
        });
        expect(harness.stub.requests.find((request) => request.method === 'PATCH')?.body).toEqual({
            isMarkedUnread: true,
        });
    });

    it('marks it read from its row by reporting the newest message, which takes the mark and the count away', async () => {
        const harness = createHarness();
        let read = false;
        const current = (): ReturnType<typeof conversation> =>
            read
                ? conversation({ lastSeq: 6, myLastReadSeq: 6 })
                : conversation({ lastSeq: 6, myLastReadSeq: 4, unreadCount: 2, isMarkedUnread: true });
        harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: [current()] } }));
        harness.stub.on('GET', '/search/messages', () => ({ body: [] }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: current() }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/read`, () => {
            read = true;

            return { status: 204 };
        });

        render(<ChatInbox onSelectConversation={() => undefined} />, { wrapper: harness.wrapper });
        const row = await screen.findByRole('button', { name: /^Nino Beridze/u });
        expect(row).toHaveTextContent('chat.inbox.unread {"count":2}');
        // A count already says it; the dot is only for a mark with nothing unread behind it.
        expect(row).not.toHaveTextContent('chat.inbox.marked-unread');

        await userEvent.click(screen.getByRole('button', { name: /chat\.inbox\.options/u }));
        await userEvent.click(screen.getByRole('menuitem', { name: 'chat.action.mark-read' }));

        await waitFor(() => {
            expect(row).not.toHaveTextContent('chat.inbox.unread');
        });
        expect(harness.stub.requests.find((request) => request.path.endsWith('/read'))?.body).toEqual({ seq: 6 });
    });

    it('offers neither on a request, which waits in its own list', async () => {
        const harness = createHarness();
        harness.stub.on('GET', '/conversations', () => ({
            body: { nextCursor: null, conversations: [conversation({ isRequest: true, canSend: false })] },
        }));
        harness.stub.on('GET', '/search/messages', () => ({ body: [] }));

        render(<ChatInbox onSelectConversation={() => undefined} />, { wrapper: harness.wrapper });
        await screen.findByRole('button', { name: /^Nino Beridze/u });
        await userEvent.click(screen.getByRole('button', { name: /chat\.inbox\.options/u }));

        expect(screen.queryByRole('menuitem', { name: 'chat.action.mark-unread' })).not.toBeInTheDocument();
        expect(screen.queryByRole('menuitem', { name: 'chat.action.mark-read' })).not.toBeInTheDocument();
    });

    it('takes the mark away when the conversation is opened, once, at the position already read', async () => {
        const harness = threadHarness({ lastSeq: 5, isMarkedUnread: true });
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 5, messages: [message({ seq: 5 })] },
        }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/read`, () => ({ status: 204 }));
        const reads = (): unknown[] =>
            harness.stub.requests.filter((request) => request.path.endsWith('/read')).map((request) => request.body);

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findByText('Message 5');

        await waitFor(() => {
            expect(reads()).toEqual([{ seq: 5 }]);
        });
        await new Promise((resolve) => setTimeout(resolve, 700));
        expect(reads()).toEqual([{ seq: 5 }]);
    });

    it('leaves a conversation nobody marked alone when it opens', async () => {
        const harness = threadHarness({ lastSeq: 5 });
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 5, messages: [message({ seq: 5 })] },
        }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/read`, () => ({ status: 204 }));

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findByText('Message 5');
        await new Promise((resolve) => setTimeout(resolve, 700));

        expect(harness.stub.requests.filter((request) => request.path.endsWith('/read'))).toHaveLength(0);
    });
});

describe('A draft', () => {
    const KEPT = { text: 'Half a thought', updatedAt: '2026-12-08T09:00:00.000Z' };

    const draftHarness = (): ReturnType<typeof createHarness> => {
        const harness = threadHarness({ draft: KEPT });
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: {
                hasOlder: false,
                lastSeq: 1,
                messages: [ownMessage({ seq: 1, body: 'Sent before', sentAt: new Date().toISOString() })],
            },
        }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/messages`, (request) => ({
            status: 201,
            body: ownMessage({ seq: 2, body: (request.body as { body: string }).body }),
        }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/typing`, () => ({ body: { accepted: true } }));
        harness.stub.on('PATCH', `/conversations/${CONVERSATION}/me`, () => ({ body: conversation() }));

        return harness;
    };
    const drafts = (harness: ReturnType<typeof createHarness>): unknown[] =>
        harness.stub.requests
            .filter((request) => request.method === 'PATCH' && request.path.endsWith('/me'))
            .map((request) => request.body);

    it('starts the field with what was kept, keeps what I type once I pause, and nothing more once it is sent', async () => {
        const harness = draftHarness();

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        const field = await screen.findByRole('textbox', { name: 'chat.composer.label' });
        await waitFor(() => {
            expect(field).toHaveValue('Half a thought');
        });

        await userEvent.type(field, ' and more');
        await waitFor(
            () => {
                expect(drafts(harness)).toEqual([{ draft: 'Half a thought and more' }]);
            },
            { timeout: 2500 },
        );

        await userEvent.type(field, '!{Enter}');
        await waitFor(() => {
            expect(field).toHaveValue('');
        });
        await new Promise((resolve) => setTimeout(resolve, 1300));
        expect(drafts(harness)).toEqual([{ draft: 'Half a thought and more' }]);
    });

    it('gives back what I was writing when an edit of a sent message ends, and does not keep the edit as a draft', async () => {
        const harness = draftHarness();

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        const field = await screen.findByRole('textbox', { name: 'chat.composer.label' });
        await waitFor(() => {
            expect(field).toHaveValue('Half a thought');
        });

        await userEvent.click(screen.getByRole('button', { name: 'chat.action.more' }));
        await userEvent.click(screen.getByRole('menuitem', { name: 'chat.action.edit' }));
        expect(field).toHaveValue('Sent before');
        await userEvent.type(field, ' (edited)');
        await userEvent.keyboard('{Escape}');

        await waitFor(() => {
            expect(field).toHaveValue('Half a thought');
        });
        await new Promise((resolve) => setTimeout(resolve, 1300));
        expect(drafts(harness)).toEqual([]);
    });

    it('names a kept draft on its inbox row in place of the last message', async () => {
        const harness = createHarness();
        harness.stub.on('GET', '/conversations', () => ({
            body: { nextCursor: null, conversations: [conversation({ draft: KEPT })] },
        }));
        harness.stub.on('GET', '/search/messages', () => ({ body: [] }));

        render(<ChatInbox onSelectConversation={() => undefined} />, { wrapper: harness.wrapper });
        const row = await screen.findByRole('button', { name: /^Nino Beridze/u });

        expect(row).toHaveTextContent('chat.inbox.draft Half a thought');
    });
});

describe('an inbox row menu', () => {
    it('lifts its row above the rows below while the menu is open, so they cannot cover it', async () => {
        const harness = createHarness();
        harness.stub.on('GET', '/conversations', () => ({
            body: { nextCursor: null, conversations: [conversation()] },
        }));
        harness.stub.on('GET', '/search/messages', () => ({ body: [] }));

        render(<ChatInbox onSelectConversation={() => undefined} />, { wrapper: harness.wrapper });
        await screen.findByRole('button', { name: /^Nino Beridze/u });
        await userEvent.click(screen.getByRole('button', { name: /chat\.inbox\.options/u }));

        const row = screen.getByRole('menu').closest('li');
        expect(row).toHaveClass('focus-within:z-10');
        expect(row).toContainElement(document.activeElement as HTMLElement);
    });
});

describe('a ChatProvider theme on the web', () => {
    function brandedThread(theme: Partial<ChatTheme> | undefined): ReturnType<typeof createHarness> {
        const harness = createHarness({ theme });
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: conversation({ myLastReadSeq: 2 }) }));
        harness.stub.on('GET', '/me', () => ({ body: { userId: ME, isNetwork: true } }));
        harness.stub.on('GET', '/blocks', () => ({ body: [] }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: {
                hasOlder: false,
                lastSeq: 2,
                messages: [message({ seq: 1, body: 'From them' }), ownMessage({ seq: 2, body: 'From me' })],
            },
        }));

        return harness;
    }

    it('reaches every component through --baasi-* custom properties on the element around them', async () => {
        const harness = brandedThread({
            colorAccent: '#c2410c',
            colorBubbleOwn: '#ffedd5',
            radius: 18,
            fontFamily: 'Georgia, serif',
        });

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        const own = await screen.findByText('From me');
        const scope = own.closest<HTMLElement>('[data-baasi-theme]');
        expect(scope).not.toBeNull();
        expect(scope?.style.getPropertyValue('--baasi-color-accent')).toBe('#c2410c');
        expect(scope?.style.getPropertyValue('--baasi-color-bubble-own')).toBe('#ffedd5');
        expect(scope?.style.getPropertyValue('--baasi-radius')).toBe('18px');
        expect(scope?.style.display).toBe('contents');
        expect(scope?.style.fontFamily).toBe('var(--baasi-font-family)');
        // The bubbles read the theme's tokens, and nothing names a colour of its own.
        expect(own.closest('[data-message-id]')?.querySelector('.bg-chat-bubble-own')).not.toBeNull();
        expect(
            screen.getByText('From them').closest('[data-message-id]')?.querySelector('.bg-chat-bubble-other'),
        ).not.toBeNull();
    });

    it('carries the theme into a dialog, which a portal takes out from under the thread', () => {
        const harness = brandedThread({ colorAccent: '#c2410c' });

        render(
            <ChatDialog title="Branded" onClose={() => undefined}>
                body
            </ChatDialog>,
            { wrapper: harness.wrapper },
        );

        const dialog = screen.getByRole('dialog', { name: 'Branded' });
        expect(dialog.closest<HTMLElement>('[data-baasi-theme]')?.style.getPropertyValue('--baasi-color-accent')).toBe(
            '#c2410c',
        );
    });

    it('renders today’s look untouched with no theme: no element, no property, the same tokens', async () => {
        const harness = brandedThread(undefined);

        const { container } = render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        const own = await screen.findByText('From me');
        expect(document.querySelector('[data-baasi-theme]')).toBeNull();
        expect(container.innerHTML).not.toContain('--baasi-');
        // The token falls back to the app's own `accent-soft`, the colour an own bubble has always had.
        expect(own.closest('[data-message-id]')?.querySelector('.bg-chat-bubble-own')).not.toBeNull();
    });

    it('falls back to the app’s own token for every chat token the stylesheet declares', () => {
        const stylesheet = readFileSync(path.resolve(process.cwd(), 'styles/web.css'), 'utf8');
        const tokens = [...stylesheet.matchAll(/^\s*(--(?:color|radius|font)-chat-[\w-]+):\s*([^;]+);/gm)];

        expect(tokens.length).toBeGreaterThan(15);
        for (const [, name, value] of tokens) {
            // Every chain ends in the app's own theme variable, never in a colour the kit chose.
            expect(value, name).toMatch(/var\(--(?:color|radius|font)-(?!chat-)[\w-]+\)[\s)]*$/);
            expect(value, name).not.toMatch(/#[0-9a-f]{3,6}/i);
        }
    });
});
