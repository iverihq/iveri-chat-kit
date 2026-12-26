import { ChatConversationKind, ChatMessageKind, ChatRefusal } from '@iveri/contracts/chat';
import type { SendChatMessageRequest } from '@iveri/contracts/chat';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FlatList } from 'react-native';
import { describe, expect, it, vi } from 'vitest';

import { chatQueryKeys } from '../query/index.js';
import { CONVERSATION, conversation, keyTranslate, message, ownMessage } from '../testing/fixtures.js';
import { createHarness } from '../testing/render.js';
import { defaultChatTheme } from '../theme/index.js';
import { shouldPinToNewest } from '../util/index.js';

import { ChatInboxScreen } from './ChatInboxScreen.js';
import { ChatNativeProvider } from './ChatNativeProvider.js';
import { ChatText } from './ChatText.js';
import { ChatThreadScreen } from './ChatThreadScreen.js';
import { DEFAULT_CHAT_NATIVE_THEME, toUploadFile, useChatNative, type ChatNativeTheme } from './native-context.js';
import { applyChatTheme } from './native-theme.js';

// React Native cannot run in a test runner (its entry point is Flow), so this project renders the same
// components through `react-native-web`. It proves they mount and draw the right things; the gestures,
// the keyboard and the device capabilities are verified on a phone.
describe('ChatThreadScreen', () => {
    it('draws messages, a notice, read state, and the composer with only the controls the app supplied', async () => {
        const harness = createHarness({
            translate: (key, values) =>
                key === 'chat.system.closed' ? 'This conversation has closed' : keyTranslate(key, values),
        });
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: conversation() }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: {
                hasOlder: false,
                lastSeq: 3,
                messages: [
                    message({ seq: 1, body: 'Hello from Nino' }),
                    message({
                        seq: 2,
                        sender: null,
                        kind: ChatMessageKind.SYSTEM,
                        body: null,
                        systemKey: 'chat.system.closed',
                    }),
                    ownMessage({ seq: 3, body: 'Hi' }),
                ],
            },
        }));

        render(
            <ChatNativeProvider capabilities={{ pickImage: () => Promise.resolve(null) }}>
                <ChatThreadScreen conversationId={CONVERSATION} />
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );

        expect(await screen.findByText('Hello from Nino')).toBeInTheDocument();
        expect(screen.getByText('This conversation has closed')).toBeInTheDocument();
        // A notice is reachable by a screen reader as one element, by its sentence.
        expect(screen.getByLabelText('This conversation has closed')).toBeInTheDocument();
        expect(screen.getByLabelText('chat.message.sent')).toBeInTheDocument();
        expect(screen.getByLabelText('chat.composer.attach-photo')).toBeInTheDocument();
        // No `pickFile` and no `recordVoice` were supplied, so neither control exists.
        expect(screen.queryByLabelText('chat.composer.attach-file')).toBeNull();
        expect(screen.queryByLabelText('chat.composer.record')).toBeNull();
    });

    it('replaces the composer with the refusal when the conversation is closed', async () => {
        const harness = createHarness();
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({
            body: conversation({ canSend: false, refusal: ChatRefusal.CLOSED }),
        }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 0, messages: [] },
        }));

        render(<ChatThreadScreen conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        expect(await screen.findByText('chat.refusal.closed')).toBeInTheDocument();
        expect(screen.queryByLabelText('chat.composer.label')).toBeNull();
    });
});

describe('staying at the newest message', () => {
    it('moves to the newest row only when it changed and the reader was there or sent it', () => {
        expect(
            shouldPinToNewest({ previousNewestKey: 'a', newestKey: 'b', wasAtNewest: true, newestIsOwn: false }),
        ).toBe(true);
        expect(
            shouldPinToNewest({ previousNewestKey: 'a', newestKey: 'b', wasAtNewest: false, newestIsOwn: true }),
        ).toBe(true);
        expect(
            shouldPinToNewest({ previousNewestKey: 'a', newestKey: 'b', wasAtNewest: false, newestIsOwn: false }),
        ).toBe(false);
        // Older pages, an edit or a reaction leave the newest row where it was: the view does not move.
        expect(
            shouldPinToNewest({ previousNewestKey: 'b', newestKey: 'b', wasAtNewest: true, newestIsOwn: true }),
        ).toBe(false);
        expect(
            shouldPinToNewest({ previousNewestKey: null, newestKey: 'a', wasAtNewest: false, newestIsOwn: false }),
        ).toBe(true);
    });

    it('scrolls the thread to its newest message after the reader sends one', async () => {
        const scrollToOffset = vi.spyOn(FlatList.prototype, 'scrollToOffset');
        const harness = createHarness();
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: conversation() }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 2, messages: [message({ seq: 1 }), message({ seq: 2 })] },
        }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/messages`, (request) => ({
            status: 201,
            body: ownMessage({
                seq: 3,
                body: 'On my way',
                clientMessageId: (request.body as SendChatMessageRequest).clientMessageId,
            }),
        }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/typing`, () => ({ body: { accepted: true } }));

        render(<ChatThreadScreen conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findByText('Message 2');
        scrollToOffset.mockClear();

        fireEvent.change(screen.getByLabelText('chat.composer.label'), { target: { value: 'On my way' } });
        await act(async () => {
            fireEvent.click(screen.getByLabelText('chat.composer.send'));
            await Promise.resolve();
        });

        await waitFor(() => {
            expect(scrollToOffset).toHaveBeenCalledWith(expect.objectContaining({ offset: 0 }));
        });
        expect(await screen.findByText('On my way')).toBeInTheDocument();
        scrollToOffset.mockRestore();
    });

    it('tells the others I stopped when I erase everything and when I send', async () => {
        const harness = createHarness();
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: conversation() }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 1, messages: [message({ seq: 1 })] },
        }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/messages`, (request) => ({
            status: 201,
            body: ownMessage({
                seq: 2,
                body: 'Here',
                clientMessageId: (request.body as SendChatMessageRequest).clientMessageId,
            }),
        }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/typing`, () => ({ body: { accepted: true } }));

        render(<ChatThreadScreen conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findByText('Message 1');
        const field = screen.getByLabelText('chat.composer.label');

        fireEvent.change(field, { target: { value: 'H' } });
        fireEvent.change(field, { target: { value: '' } });
        fireEvent.change(field, { target: { value: 'Here' } });
        await act(async () => {
            fireEvent.click(screen.getByLabelText('chat.composer.send'));
            await Promise.resolve();
        });

        await waitFor(() => {
            expect(
                harness.stub.requests
                    .filter((request) => request.path.endsWith('/typing'))
                    .map((request) => (request.body as { isTyping?: boolean } | undefined)?.isTyping ?? 'start'),
            ).toEqual(['start', false, 'start', false]);
        });
    });
});

describe('MessageBubble', () => {
    it('names every bubble by who sent it, when, and what it says', async () => {
        const harness = createHarness();
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: conversation() }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: {
                hasOlder: false,
                lastSeq: 2,
                messages: [
                    message({ seq: 1, body: 'Where are you?', sentAt: '2026-11-11T08:05:00.000Z' }),
                    ownMessage({ seq: 2, body: null, isDeleted: true, sentAt: '2026-11-11T08:06:00.000Z' }),
                ],
            },
        }));

        render(<ChatThreadScreen conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        expect(
            await screen.findByRole('button', {
                name: 'chat.message.label {"name":"Nino Beridze","time":"12:05 PM","text":"Where are you?"}',
            }),
        ).toBeInTheDocument();
        expect(
            screen.getByLabelText(
                'chat.message.label {"name":"chat.common.you","time":"12:06 PM","text":"chat.message.deleted"}',
            ),
        ).toBeInTheDocument();
    });
});

describe('what a phone’s screen reader is told', () => {
    it('hears the whole of a long message, and one that arrives, once', async () => {
        const harness = createHarness();
        const long = message({ seq: 1, body: `${'word '.repeat(60)}end` });
        const arrived = message({ seq: 2, body: 'I am here' });
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: conversation() }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 1, messages: [long] },
        }));
        render(<ChatThreadScreen conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        expect(await screen.findByRole('button', { name: /word end"\}$/u })).toBeInTheDocument();
        expect(screen.getByTestId('arriving-messages')).toBeEmptyDOMElement();

        await act(async () => {
            harness.queryClient.setQueryData(chatQueryKeys.messages(CONVERSATION), {
                messages: [long, arrived],
                hasOlder: false,
                lastSeq: 2,
            });
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
        expect(screen.getByTestId('arriving-messages')).toHaveTextContent('Nino Beridze. I am here');
    });
});

describe('polls and forwarded messages on a phone', () => {
    it('draws a poll’s answers to vote on and a forwarded message’s mark', async () => {
        const harness = createHarness();
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({
            body: conversation({ kind: ChatConversationKind.GROUP, isGroup: true }),
        }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: {
                hasOlder: false,
                lastSeq: 2,
                messages: [
                    message({
                        seq: 1,
                        kind: ChatMessageKind.POLL,
                        body: 'Which day?',
                        poll: {
                            options: [
                                { index: 0, text: 'Saturday', voteCount: 0, isMine: false },
                                { index: 1, text: 'Sunday', voteCount: 0, isMine: false },
                            ],
                            allowsMultiple: false,
                            isAnonymous: true,
                            voterCount: 0,
                            closedAt: null,
                            canClose: false,
                        },
                    }),
                    message({ seq: 2, body: 'Meet at nine', isForwarded: true }),
                ],
            },
        }));

        render(<ChatThreadScreen conversationId={CONVERSATION} allowPolls />, { wrapper: harness.wrapper });

        expect(await screen.findByRole('radio', { name: 'Saturday' })).toBeInTheDocument();
        expect(screen.getByText('Which day?')).toBeInTheDocument();
        expect(screen.getByText('↪ chat.message.forwarded')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'chat.composer.attach-poll' })).toBeInTheDocument();
    });
});

describe('toUploadFile', () => {
    it('sends React Native its { uri, name, type } and a browser a Blob', async () => {
        const picked = { uri: 'blob:http://localhost/1', name: 'cat.jpg', type: 'image/jpeg' };
        expect(await toUploadFile(picked, 'ios')).toEqual(picked);

        const own = new Blob(['x'], { type: 'image/jpeg' });
        expect(await toUploadFile({ ...picked, file: own }, 'web')).toBe(own);

        const fetched = await toUploadFile(picked, 'web', () => Promise.resolve(new Response(new Blob(['abc']))));
        expect(fetched).toBeInstanceOf(Blob);
        expect((fetched as File).name).toBe('cat.jpg');
        expect((fetched as Blob).type).toBe('image/jpeg');
    });
});

describe('a ChatProvider theme on a phone', () => {
    function ThemeProbe({ onTheme }: Readonly<{ onTheme: (theme: ChatNativeTheme) => void }>): null {
        onTheme(useChatNative().theme);

        return null;
    }

    it('flows through context into the native palette, the bubbles and the face', () => {
        const harness = createHarness({
            theme: { colorAccent: '#c2410c', colorBubbleOwn: '#ffedd5', radius: 18, fontFamily: 'Georgia' },
        });
        let seen: ChatNativeTheme | null = null;

        render(
            <ThemeProbe
                onTheme={(theme) => {
                    seen = theme;
                }}
            />,
            { wrapper: harness.wrapper },
        );

        const theme = seen as unknown as ChatNativeTheme;
        expect(theme.color.accent).toBe('#c2410c');
        // Mixed as hex, because React Native has no `color-mix()`.
        expect(theme.color.accentSoft).toMatch(/^#[0-9a-f]{6}$/);
        expect(theme.color.link).toBe('#c2410c');
        expect(theme.bubble.own).toBe('#ffedd5');
        expect(theme.radius).toEqual({ control: 12, card: 18, panel: 24 });
        expect(theme.fontFamily).toBe('Georgia');
        // What the theme left out is the fleet's palette, untouched.
        expect(theme.color.surface).toBe(DEFAULT_CHAT_NATIVE_THEME.color.surface);
        expect(theme.bubble.other).toBe(DEFAULT_CHAT_NATIVE_THEME.bubble.other);
    });

    it('draws an own bubble in the theme’s colour', async () => {
        const harness = createHarness({ theme: { colorBubbleOwn: '#ffedd5' } });
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: conversation() }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 1, messages: [ownMessage({ seq: 1, body: 'Branded' })] },
        }));

        render(<ChatThreadScreen conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        const text = await screen.findByText('Branded');
        const painted = [...ancestors(text)].map((element) => getComputedStyle(element).backgroundColor);
        expect(painted).toContain('rgb(255, 237, 213)');
    });

    it('is today’s look for no theme and for defaultChatTheme alike', () => {
        expect(applyChatTheme(DEFAULT_CHAT_NATIVE_THEME, defaultChatTheme)).toEqual({
            ...DEFAULT_CHAT_NATIVE_THEME,
            fontFamily: undefined,
        });

        const harness = createHarness();
        let seen: ChatNativeTheme | null = null;
        render(
            <ThemeProbe
                onTheme={(theme) => {
                    seen = theme;
                }}
            />,
            { wrapper: harness.wrapper },
        );
        expect(seen).toBe(DEFAULT_CHAT_NATIVE_THEME);
    });
});

function* ancestors(element: Element): Generator<Element> {
    for (let current: Element | null = element; current !== null; current = current.parentElement) yield current;
}

describe('ChatText on a phone', () => {
    const resolve = (text: string): string =>
        /\p{Script=Georgian}/u.test(text) ? 'NotoSansGeorgian_400Regular' : 'Inter_400Regular';

    function draw(text: string): HTMLElement {
        const harness = createHarness();
        render(
            <ChatNativeProvider capabilities={{}} resolveFontFamily={resolve}>
                <ChatText testID="run">{text}</ChatText>
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );

        return screen.getByTestId('run');
    }

    it('sets a Georgian name and the Russian words after it each in a face that has their letters', () => {
        const run = draw('ნინო ბერიძე закрепил(а) сообщение');

        const pieces = [...run.children] as HTMLElement[];
        expect(pieces.map((piece) => piece.textContent)).toEqual(['ნინო ბერიძე ', 'закрепил(а) сообщение']);
        expect(pieces.map((piece) => piece.style.fontFamily)).toEqual([
            'NotoSansGeorgian_400Regular',
            'Inter_400Regular',
        ]);
        expect(run.textContent).toBe('ნინო ბერიძე закрепил(а) сообщение');
    });

    it('draws a run in one script as one piece of text', () => {
        const run = draw('Проголосовали 2 человека');

        expect(run.children).toHaveLength(0);
        expect(run.style.fontFamily).toBe('Inter_400Regular');
    });

    it('joins neighbouring scripts that share a face', () => {
        const run = draw('Giorgi Bakradze: Опрос');

        expect(run.children).toHaveLength(0);
        expect(run.textContent).toBe('Giorgi Bakradze: Опрос');
    });
});

describe('search in a conversation on a phone', () => {
    it('asks for this conversation only, says where the match is, and steps to an earlier one', async () => {
        const harness = createHarness();
        const messages = [1, 2, 3, 4].map((seq) =>
            message({ seq, body: seq % 2 === 0 ? `the map, ${seq}` : `nothing ${seq}` }),
        );
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: conversation() }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 4, messages },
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

        render(<ChatThreadScreen conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findByText('the map, 4');

        fireEvent.click(screen.getByRole('button', { name: 'chat.thread.search.open' }));
        fireEvent.change(screen.getByRole('textbox', { name: 'chat.thread.search.open' }), {
            target: { value: 'map' },
        });

        expect(await screen.findByText('chat.thread.search.position {"index":1,"count":2}')).toBeInTheDocument();
        expect(
            harness.stub.requests.find((request) => request.path === '/search/messages')?.query.get('conversationId'),
        ).toBe(CONVERSATION);
        // The match is drawn with a border of its own, which shows on my own bubbles as well as others'.
        await waitFor(() => {
            const bubble = screen.getByText('the map, 4').closest<HTMLElement>('[role="button"]');
            expect(bubble?.style.borderWidth).toBe('2px');
        });

        fireEvent.click(screen.getByRole('button', { name: 'chat.thread.search.older' }));

        expect(await screen.findByText('chat.thread.search.position {"index":2,"count":2}')).toBeInTheDocument();
    });
});

describe('marking a conversation unread on a phone', () => {
    it('says a marked row is marked, and a long press marks it read again', async () => {
        const harness = createHarness();
        let read = false;
        const current = (): ReturnType<typeof conversation> =>
            conversation({ lastSeq: 3, myLastReadSeq: 3, isMarkedUnread: !read });
        harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: [current()] } }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: current() }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/read`, () => {
            read = true;

            return { status: 204 };
        });

        render(<ChatInboxScreen onSelectConversation={() => undefined} />, { wrapper: harness.wrapper });
        const row = await screen.findByRole('button', { name: /chat\.inbox\.marked-unread/u });

        // react-native-web's responder takes a press on a mouse button going down and calls it long once held.
        fireEvent.mouseDown(row, { button: 0, buttons: 1 });
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 650));
        });
        fireEvent.mouseUp(row, { button: 0 });
        fireEvent.click(await screen.findByRole('button', { name: 'chat.action.mark-read' }));

        await waitFor(() => {
            expect(harness.stub.requests.find((request) => request.path.endsWith('/read'))?.body).toEqual({ seq: 3 });
        });
        await waitFor(() => {
            expect(screen.queryByRole('button', { name: /chat\.inbox\.marked-unread/u })).not.toBeInTheDocument();
        });
    });
});

describe('a draft on a phone', () => {
    it('names a kept draft on its inbox row', async () => {
        const harness = createHarness();
        const kept = conversation({ draft: { text: 'Half\na thought', updatedAt: '2026-12-08T09:00:00.000Z' } });
        harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: [kept] } }));

        render(<ChatInboxScreen onSelectConversation={() => undefined} />, { wrapper: harness.wrapper });
        const row = await screen.findByRole('button', { name: /chat\.inbox\.draft Half a thought/u });
        expect(row).toHaveTextContent('chat.inbox.draft Half a thought');
    });

    it('starts the field with it and keeps what I type once I pause', async () => {
        const harness = createHarness();
        const kept = conversation({ draft: { text: 'Half', updatedAt: '2026-12-08T09:00:00.000Z' } });
        harness.stub.on('GET', `/conversations/${CONVERSATION}`, () => ({ body: kept }));
        harness.stub.on('GET', `/conversations/${CONVERSATION}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 1, messages: [message({ seq: 1 })] },
        }));
        harness.stub.on('POST', `/conversations/${CONVERSATION}/typing`, () => ({ body: { accepted: true } }));
        harness.stub.on('PATCH', `/conversations/${CONVERSATION}/me`, () => ({ body: kept }));

        render(<ChatThreadScreen conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findByText('Message 1');
        const field = screen.getByLabelText('chat.composer.label');
        expect(field).toHaveValue('Half');

        fireEvent.change(field, { target: { value: 'Half a thought' } });
        await waitFor(
            () => {
                expect(
                    harness.stub.requests
                        .filter((request) => request.method === 'PATCH')
                        .map((request) => request.body),
                ).toEqual([{ draft: 'Half a thought' }]);
            },
            { timeout: 2500 },
        );
    });
});
