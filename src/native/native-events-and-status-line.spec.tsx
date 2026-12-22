import { ChatConversationKind, ChatEventAnswer, ChatMessageKind } from '@iveri/contracts/chat';
import type { ChatConversation, ChatMessage, ChatStatusLine } from '@iveri/contracts/chat';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CONVERSATION, conversation, eventMessage, ME, message, participant } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';
import { toDateTimeInput } from '../util/index.js';

import { ChatConversationDetailsScreen } from './ChatConversationDetailsScreen.js';
import { ChatInboxScreen } from './ChatInboxScreen.js';
import { ChatNativeProvider } from './ChatNativeProvider.js';
import { ChatThreadScreen } from './ChatThreadScreen.js';
import { StatusLineRow } from './StatusLineRow.js';

const PATH = `/conversations/${CONVERSATION}`;
const group = (overrides: Partial<ChatConversation> = {}): ChatConversation =>
    conversation({ kind: ChatConversationKind.GROUP, isGroup: true, title: 'Hiking', other: null, ...overrides });

function harnessFor(
    data: ChatConversation,
    messages: ChatMessage[] = [message({ seq: 1 })],
    options: Parameters<typeof createHarness>[0] = { allowEvents: true, allowStatusLine: true },
): TestHarness {
    const harness = createHarness(options);
    harness.stub.on('GET', PATH, () => ({ body: data }));
    harness.stub.on('GET', '/me', () => ({ body: { userId: ME, isNetwork: true, statusLine: null } }));
    harness.stub.on('GET', '/contacts', () => ({ body: [] }));
    harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: [data] } }));
    harness.stub.on('GET', `${PATH}/messages`, () => ({
        body: { hasOlder: false, lastSeq: messages.at(-1)?.seq ?? 0, messages },
    }));

    return harness;
}

function show(harness: TestHarness, screenElement: React.JSX.Element): void {
    render(<ChatNativeProvider>{screenElement}</ChatNativeProvider>, { wrapper: harness.wrapper });
}

const entryOf = (event: ReturnType<typeof eventMessage>): Record<string, unknown> => ({
    conversationId: CONVERSATION,
    conversation: {
        kind: ChatConversationKind.GROUP,
        title: 'Hiking',
        subtitle: null,
        avatar: null,
        other: null,
        isGroup: true,
    },
    messageId: event.id,
    seq: event.seq,
    title: event.body,
    event: event.event,
});

describe('events on a phone', () => {
    it('are answered in one press, and called off after a question', async () => {
        const event = eventMessage({ canCancel: true });
        const harness = harnessFor(group(), [event]);
        harness.stub.on('PUT', `/messages/${event.id}/event/answer`, () => ({
            body: { ...event, event: { ...event.event, myAnswer: ChatEventAnswer.MAYBE, maybeCount: 1 } },
        }));
        harness.stub.on('POST', `/messages/${event.id}/event/cancel`, () => ({ body: event }));
        show(harness, <ChatThreadScreen conversationId={CONVERSATION} />);

        fireEvent.click(await screen.findByRole('button', { name: /answer-with-count.*answer\.maybe/u }));
        await waitFor(() => {
            expect(harness.stub.requests.find((request) => request.method === 'PUT')?.body).toEqual({
                answer: ChatEventAnswer.MAYBE,
            });
        });

        const cancelled = (): boolean => harness.stub.requests.some((request) => request.path.endsWith('/cancel'));
        fireEvent.click(screen.getByText('chat.event.cancel'));
        expect(await screen.findByText('chat.event.cancel-body')).toBeInTheDocument();
        expect(cancelled()).toBe(false);
        fireEvent.click(screen.getByText('chat.event.cancel'));
        await waitFor(() => {
            expect(cancelled()).toBe(true);
        });
    });

    it('are made in a group, the start moved a step at a time', async () => {
        const harness = harnessFor(group());
        harness.stub.on('POST', `${PATH}/messages`, () => ({ status: 201, body: eventMessage({}, { seq: 2 }) }));
        show(harness, <ChatThreadScreen conversationId={CONVERSATION} />);

        fireEvent.click(await screen.findByRole('button', { name: 'chat.composer.attach-event' }));
        fireEvent.click(await screen.findByText('chat.event.create.send'));
        expect(await screen.findByText('chat.event.problem.title')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('chat.event.field.title'), { target: { value: 'Hike' } });
        fireEvent.click(screen.getByRole('button', { name: 'chat.schedule.later {"name":"chat.event.field.week"}' }));
        fireEvent.click(screen.getByRole('button', { name: 'chat.schedule.later {"name":"chat.schedule.hour"}' }));
        fireEvent.click(screen.getByRole('radio', { name: 'chat.event.reminder.none' }));
        fireEvent.click(screen.getByText('chat.event.create.send'));

        await waitFor(() => {
            expect(
                harness.stub.requests.some(
                    (request) => request.path === `${PATH}/messages` && request.method === 'POST',
                ),
            ).toBe(true);
        });
        const sent = harness.stub.requests.find((request) => request.method === 'POST')?.body as {
            event: { title: string; startsAt: string; remindMinutesBefore: number | null };
        };
        expect(sent.event).toMatchObject({ title: 'Hike', remindMinutesBefore: null });
        expect(toDateTimeInput(new Date(sent.event.startsAt), 'Asia/Tbilisi')).toMatch(/T20:00$/u);
        expect(new Date(sent.event.startsAt).getTime() - Date.now()).toBeGreaterThan(7 * 86_400_000);
    });

    it('are not offered in a two-person chat, nor without the option', async () => {
        for (const [data, allowEvents] of [
            [conversation(), true],
            [group(), false],
        ] as const) {
            const harness = harnessFor(data, undefined, { allowEvents });
            const view = render(
                <ChatNativeProvider>
                    <ChatThreadScreen conversationId={CONVERSATION} />
                </ChatNativeProvider>,
                { wrapper: harness.wrapper },
            );
            await screen.findByLabelText('chat.composer.label');
            expect(screen.queryByRole('button', { name: 'chat.composer.attach-event' })).toBeNull();
            view.unmount();
        }
    });

    it('list mine above the inbox and a group’s own in its details', async () => {
        const event = eventMessage({}, { seq: 7 });
        const harness = harnessFor(group());
        harness.stub.on('GET', '/me/events', () => ({ body: { events: [entryOf(event)] } }));
        harness.stub.on('GET', `${PATH}/events`, () => ({ body: { events: [entryOf(event)] } }));
        const opened: unknown[] = [];
        show(
            harness,
            <>
                <ChatInboxScreen onSelectConversation={(id, options) => opened.push([id, options?.seq])} />
                <ChatConversationDetailsScreen
                    conversationId={CONVERSATION}
                    onOpenMessage={(seq) => opened.push(seq)}
                />
            </>,
        );

        fireEvent.click(await screen.findByText('Hike'));
        fireEvent.click(screen.getByText('chat.event.mine-title'));
        await waitFor(() => {
            expect(screen.getAllByText('Hike')).toHaveLength(2);
        });
        fireEvent.click(screen.getAllByText('Hike')[0]);
        expect(opened).toEqual([7, [CONVERSATION, 7]]);
    });

    it('are named in a notice, which leads to them', async () => {
        const event = eventMessage({}, { seq: 1 });
        const notice = message({
            seq: 2,
            kind: ChatMessageKind.SYSTEM,
            sender: null,
            body: null,
            systemKey: 'chat.system.event-reminder',
            systemVariables: { startsAt: event.event.startsAt },
            replyTo: {
                id: event.id,
                seq: 1,
                senderName: 'Nino Beridze',
                senderIsErased: false,
                kind: ChatMessageKind.EVENT,
                excerpt: 'Hike',
                isDeleted: false,
            },
        });
        show(harnessFor(group(), [event, notice]), <ChatThreadScreen conversationId={CONVERSATION} />);

        expect(
            await screen.findByRole('button', { name: /chat\.event\.show \{"title":"Hike"\}/u }),
        ).toBeInTheDocument();
    });
});

describe('a notice about an event in two scripts', () => {
    it('sets each script in its own face', async () => {
        const event = eventMessage({}, { seq: 1 });
        const notice = message({
            seq: 2,
            kind: ChatMessageKind.SYSTEM,
            sender: null,
            body: null,
            systemKey: 'chat.system.event-cancelled',
            systemVariables: { actor: 'ნინო' },
            replyTo: {
                id: event.id,
                seq: 1,
                senderName: 'Nino Beridze',
                senderIsErased: false,
                kind: ChatMessageKind.EVENT,
                excerpt: 'Hike',
                isDeleted: false,
            },
        });
        const resolve = (text: string): string => (/\p{Script=Georgian}/u.test(text) ? 'Georgian' : 'Latin');
        const harness = harnessFor(group(), [event, notice]);
        render(
            <ChatNativeProvider resolveFontFamily={resolve}>
                <ChatThreadScreen conversationId={CONVERSATION} />
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );

        expect(await screen.findByText(/^ნინო/u)).toHaveStyle({ fontFamily: 'Georgian' });
        expect(screen.getByText(/^\s*chat\.system\.event-cancelled/u)).toHaveStyle({ fontFamily: 'Latin' });
    });
});

describe('a status line on a phone', () => {
    const line: ChatStatusLine = { emoji: '🌴', text: 'On holiday', until: null };

    it('stands under a name in the thread, only with the option', async () => {
        const base = conversation();
        const data = conversation({
            other: base.other === null ? null : { ...base.other, statusLine: line },
            participants: [participant({ userId: ME, isMe: true }), participant({ statusLine: line })],
        });
        for (const allowStatusLine of [true, false]) {
            const view = render(
                <ChatNativeProvider>
                    <ChatThreadScreen conversationId={CONVERSATION} />
                </ChatNativeProvider>,
                { wrapper: harnessFor(data, undefined, { allowStatusLine }).wrapper },
            );
            await screen.findByLabelText('chat.composer.label');
            expect(screen.queryAllByText('🌴 On holiday')).toHaveLength(allowStatusLine ? 1 : 0);
            view.unmount();
        }
    });

    it('is set from a suggestion', async () => {
        const harness = harnessFor(conversation());
        harness.stub.on('PUT', '/me/status-line', (request) => ({
            body: { userId: ME, isNetwork: true, statusLine: request.body },
        }));
        show(harness, <StatusLineRow />);

        fireEvent.click(await screen.findByRole('button', { name: 'chat.status-line.set' }));
        fireEvent.click(await screen.findByText('🚗 chat.status-line.preset.driving'));
        fireEvent.click(screen.getByText('chat.common.save'));

        expect(await screen.findByRole('button', { name: /chat\.status-line\.change/u })).toBeInTheDocument();
        const sent = harness.stub.requests.find((request) => request.method === 'PUT')?.body as ChatStatusLine;
        expect(sent).toMatchObject({ emoji: '🚗', text: 'chat.status-line.preset.driving' });
        expect(new Date(sent.until ?? 0).getTime()).toBeGreaterThan(Date.now());
    });
});
