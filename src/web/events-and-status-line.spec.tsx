import { ChatConversationKind, ChatEventAnswer, ChatEventRefusal, ChatMessageKind } from '@iveri/contracts/chat';
import type { ChatConversation, ChatMessage, ChatStatusLine } from '@iveri/contracts/chat';
import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeAll, describe, expect, it } from 'vitest';

import { CONVERSATION, conversation, eventMessage, ME, message, NINO, participant } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { ChatInbox } from './ChatInbox.js';
import { ChatThread } from './ChatThread.js';
import { GroupInfo } from './GroupInfo.js';
import { StatusLineButton } from './StatusLineButton.js';

beforeAll(() => {
    Element.prototype.scrollIntoView = function scrollIntoView(): void {
        return undefined;
    };
});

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
    harness.stub.on('GET', '/blocks', () => ({ body: [] }));
    harness.stub.on('GET', '/contacts', () => ({ body: [] }));
    harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: [data] } }));
    harness.stub.on('GET', `${PATH}/messages`, () => ({
        body: { hasOlder: false, lastSeq: messages.at(-1)?.seq ?? 0, messages },
    }));
    harness.stub.on('POST', `${PATH}/read`, () => ({ status: 204 }));

    return harness;
}

const thread = (harness: TestHarness): void => {
    render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
};

describe('an event in a thread', () => {
    it('is answered in one press and taken back in another', async () => {
        const event = eventMessage({ goingCount: 1 });
        const harness = harnessFor(group(), [event]);
        const answers: unknown[] = [];
        harness.stub.on('PUT', `/messages/${event.id}/event/answer`, (request) => {
            answers.push(request.body);
            const { answer } = request.body as { answer: ChatEventAnswer | null };

            return {
                body: { ...event, event: { ...event.event, myAnswer: answer, goingCount: answer === null ? 1 : 2 } },
            };
        });
        thread(harness);

        const going = /chat\.event\.answer-with-count.*answer\.going/u;
        await userEvent.click(await screen.findByRole('button', { name: going }));
        await waitFor(() => {
            expect(screen.getByRole('button', { name: going })).toHaveAttribute('aria-pressed', 'true');
            expect(screen.getByRole('button', { name: going })).toBeEnabled();
        });
        expect(screen.getByRole('button', { name: going })).toHaveTextContent('2');
        await userEvent.click(screen.getByRole('button', { name: going }));
        await waitFor(() => {
            expect(answers).toEqual([{ answer: ChatEventAnswer.GOING }, { answer: null }]);
        });
    });

    it('puts a refused answer back and says why', async () => {
        const event = eventMessage();
        const harness = harnessFor(group(), [event]);
        harness.stub.on('PUT', `/messages/${event.id}/event/answer`, () => ({
            status: 409,
            body: {
                success: false,
                error: { code: 'CONFLICT', message: 'No', details: { reason: ChatEventRefusal.STARTED } },
            },
        }));
        thread(harness);

        await userEvent.click(await screen.findByRole('button', { name: /answer\.maybe/u }));
        expect(await screen.findByRole('alert')).toHaveTextContent('chat.event.problem.started');
        expect(screen.getByRole('button', { name: /answer\.maybe/u })).toHaveAttribute('aria-pressed', 'false');
    });

    it('takes no more answers once it has started or was called off', async () => {
        const started = eventMessage({ startsAt: new Date(Date.now() - 60_000).toISOString(), canEdit: true });
        const off = eventMessage({ cancelledAt: new Date().toISOString() }, { seq: 2, body: 'Picnic' });
        thread(harnessFor(group(), [started, off]));

        expect(await screen.findByText('chat.event.started-label')).toBeInTheDocument();
        expect(screen.getByText('chat.event.cancelled-label')).toBeInTheDocument();
        const answers = screen.getAllByRole('group', { name: 'chat.event.answers' });
        expect(answers).toHaveLength(1);
        for (const button of within(answers[0]).getAllByRole('button')) expect(button).toBeDisabled();
        expect(screen.queryByRole('button', { name: 'chat.event.edit' })).not.toBeInTheDocument();
    });

    it('names who is coming only when asked', async () => {
        const event = eventMessage();
        const harness = harnessFor(group(), [event]);
        const asked = (): boolean => harness.stub.requests.some((request) => request.path.endsWith('/event/answers'));
        harness.stub.on('GET', `/messages/${event.id}/event/answers`, () => ({
            body: {
                going: [{ userId: NINO, displayName: 'Nino Beridze', avatar: null, isMe: false }],
                maybe: [{ userId: ME, displayName: 'Me', avatar: null, isMe: true }],
                notGoing: [],
            },
        }));
        thread(harness);

        const open = await screen.findByRole('button', { name: 'chat.event.see-answers' });
        expect(asked()).toBe(false);
        await userEvent.click(open);
        const going = await screen.findByRole('region', { name: 'chat.event.answer.going' });
        expect(within(going).getByText('Nino Beridze')).toBeInTheDocument();
        expect(
            within(screen.getByRole('region', { name: 'chat.event.answer.maybe' })).getByText('chat.common.you'),
        ).toBeInTheDocument();
    });

    it('is changed, and called off after a question', async () => {
        const event = eventMessage({ canEdit: true, canCancel: true });
        const harness = harnessFor(group(), [event]);
        harness.stub.on('PATCH', `/messages/${event.id}/event`, () => ({ body: event }));
        harness.stub.on('POST', `/messages/${event.id}/event/cancel`, () => ({ body: event }));
        thread(harness);

        await userEvent.click(await screen.findByRole('button', { name: 'chat.event.edit' }));
        const place = screen.getByLabelText('chat.event.field.place');
        await userEvent.clear(place);
        await userEvent.type(place, 'Turtle Lake');
        await userEvent.click(screen.getByRole('button', { name: 'chat.common.save' }));
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });
        expect(harness.stub.requests.find((request) => request.method === 'PATCH')?.body).toEqual({
            place: 'Turtle Lake',
        });

        await userEvent.click(screen.getByRole('button', { name: 'chat.event.cancel' }));
        const cancelled = (): boolean => harness.stub.requests.some((request) => request.path.endsWith('/cancel'));
        expect(cancelled()).toBe(false);
        expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'chat.event.keep' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'chat.common.cancel' })).not.toBeInTheDocument();
        await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'chat.event.cancel' }));
        await waitFor(() => {
            expect(cancelled()).toBe(true);
        });
    });
});

describe('making an event', () => {
    it('is offered in a group alone, and only when the app allows it', async () => {
        for (const [data, allowEvents] of [
            [conversation(), true],
            [group(), false],
        ] as const) {
            const harness = harnessFor(data, [message({ seq: 1 })], { allowEvents });
            const view = render(<ChatThread conversationId={CONVERSATION} attachmentKinds={[]} />, {
                wrapper: harness.wrapper,
            });
            await screen.findByLabelText('chat.composer.label');
            expect(screen.queryByRole('button', { name: 'chat.composer.attach' })).not.toBeInTheDocument();
            view.unmount();
        }
    });

    it('says what is missing, then sends it as a message', async () => {
        const harness = harnessFor(group());
        const sent: unknown[] = [];
        harness.stub.on('POST', `${PATH}/messages`, (request) => {
            sent.push(request.body);

            return { status: 201, body: eventMessage({}, { seq: 2 }) };
        });
        thread(harness);

        await userEvent.click(await screen.findByRole('button', { name: 'chat.composer.attach' }));
        await userEvent.click(await screen.findByRole('menuitem', { name: 'chat.composer.attach-event' }));
        await userEvent.click(screen.getByRole('button', { name: 'chat.event.create.send' }));
        expect(screen.getByRole('alert')).toHaveTextContent('chat.event.problem.title');

        await userEvent.type(screen.getByLabelText('chat.event.field.title'), 'Hike');
        await userEvent.selectOptions(screen.getByLabelText('chat.event.field.reminder'), '1440');
        await userEvent.click(screen.getByRole('button', { name: 'chat.event.create.send' }));

        await waitFor(() => {
            expect(sent).toHaveLength(1);
        });
        expect(sent[0]).toMatchObject({ event: { title: 'Hike', place: null, remindMinutesBefore: 1440 } });
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });
    });
});

describe('events across a group and my groups', () => {
    const entry = (event = eventMessage({ myAnswer: ChatEventAnswer.GOING }, { seq: 7 })): Record<string, unknown> => ({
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

    it('lists mine beside the inbox and opens one where it was sent', async () => {
        const harness = harnessFor(group());
        harness.stub.on('GET', '/me/events', () => ({ body: { events: [entry()] } }));
        const opened: unknown[] = [];
        render(<ChatInbox onSelectConversation={(id, options) => opened.push([id, options])} />, {
            wrapper: harness.wrapper,
        });

        await userEvent.click(await screen.findByRole('button', { name: 'chat.event.mine-title' }));
        const row = await screen.findByRole('button', { name: /Hike/u });
        expect(row).toHaveTextContent('Hiking');
        expect(row).toHaveTextContent('chat.event.answer.going');
        await userEvent.click(row);
        expect(opened).toEqual([[CONVERSATION, { seq: 7 }]]);
    });

    it('is neither asked for nor offered unless the app turns it on, nor in one product’s inbox', async () => {
        const off = harnessFor(group(), undefined, {});
        const view = render(<ChatInbox onSelectConversation={() => undefined} />, { wrapper: off.wrapper });
        await screen.findByText('Hiking');
        expect(screen.queryByRole('button', { name: 'chat.event.mine-title' })).not.toBeInTheDocument();
        view.unmount();

        const product = harnessFor(group());
        render(<ChatInbox product="hr" onSelectConversation={() => undefined} />, { wrapper: product.wrapper });
        await screen.findByText('Hiking');
        expect(screen.queryByRole('button', { name: 'chat.event.mine-title' })).not.toBeInTheDocument();
        for (const harness of [off, product]) {
            expect(harness.stub.requests.some((request) => request.path.includes('/events'))).toBe(false);
        }
    });

    it('lists a group’s own in its details', async () => {
        const harness = harnessFor(group());
        harness.stub.on('GET', `${PATH}/events`, () => ({ body: { events: [entry()] } }));
        const opened: number[] = [];
        render(<GroupInfo conversationId={CONVERSATION} onOpenMessage={(seq) => opened.push(seq)} />, {
            wrapper: harness.wrapper,
        });

        await userEvent.click(await screen.findByRole('button', { name: /Hike/u }));
        expect(opened).toEqual([7]);
    });
});

describe('an event’s notice in an open thread', () => {
    it('leads to its event and is reported read, which takes the unread mark away', async () => {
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
        // A notice adds nothing to the count, so the mark is all the inbox has.
        const data = group({ lastSeq: 2, myLastReadSeq: 1, unreadCount: 0, isMarkedUnread: true });
        const harness = harnessFor(data, [event, notice]);
        thread(harness);

        expect(await screen.findByRole('button', { name: 'chat.event.show {"title":"Hike"}' })).toBeInTheDocument();
        expect(screen.queryByText(new RegExp(event.event.startsAt, 'u'))).not.toBeInTheDocument();
        await waitFor(
            () => {
                expect(
                    harness.stub.requests.some(
                        (request) =>
                            request.path === `${PATH}/read` && (request.body as { seq: number } | undefined)?.seq === 2,
                    ),
                ).toBe(true);
            },
            { timeout: 3000 },
        );
    });
});

describe('a status line', () => {
    const line: ChatStatusLine = { emoji: '🌴', text: 'On holiday', until: null };
    const withLine = (statusLine: ChatStatusLine): ChatConversation => {
        const base = conversation();

        return conversation({
            other: base.other === null ? null : { ...base.other, statusLine },
            participants: [participant({ userId: ME, isMe: true }), participant({ statusLine })],
        });
    };

    it('stands under a name in the thread and beside it in the inbox', async () => {
        const harness = harnessFor(withLine(line));
        render(
            <>
                <ChatInbox onSelectConversation={() => undefined} />
                <ChatThread conversationId={CONVERSATION} />
            </>,
            { wrapper: harness.wrapper },
        );

        await waitFor(() => {
            expect(screen.getAllByTitle('🌴 On holiday')).toHaveLength(2);
        });
    });

    it('is not drawn without the option, nor once it has ended', async () => {
        for (const [data, allowStatusLine] of [
            [withLine(line), false],
            [withLine({ ...line, until: new Date(Date.now() - 1000).toISOString() }), true],
        ] as const) {
            const view = render(<ChatThread conversationId={CONVERSATION} />, {
                wrapper: harnessFor(data, undefined, { allowStatusLine }).wrapper,
            });
            await screen.findByLabelText('chat.composer.label');
            expect(screen.queryByTitle('🌴 On holiday')).not.toBeInTheDocument();
            view.unmount();
        }
    });

    it('is set from a suggestion, then taken away', async () => {
        const harness = harnessFor(conversation());
        let mine: ChatStatusLine | null = null;
        const profile = (): { body: unknown } => ({ body: { userId: ME, isNetwork: true, statusLine: mine } });
        harness.stub.on('GET', '/me', profile);
        harness.stub.on('PUT', '/me/status-line', (request) => {
            mine = request.body as ChatStatusLine;

            return profile();
        });
        harness.stub.on('DELETE', '/me/status-line', () => {
            mine = null;

            return profile();
        });
        render(<StatusLineButton />, { wrapper: harness.wrapper });

        await userEvent.click(await screen.findByRole('button', { name: 'chat.status-line.set' }));
        await userEvent.click(screen.getByRole('button', { name: 'chat.common.save' }));
        expect(screen.getByRole('alert')).toHaveTextContent('chat.status-line.problem.empty');
        await userEvent.click(screen.getByRole('button', { name: /preset\.holiday/u }));
        await userEvent.click(screen.getByRole('button', { name: 'chat.common.save' }));

        const change = await screen.findByRole('button', { name: /chat\.status-line\.change/u });
        expect(mine).toMatchObject({ emoji: '🌴', text: 'chat.status-line.preset.holiday' });
        await userEvent.click(change);
        await userEvent.click(screen.getByRole('button', { name: 'chat.status-line.clear' }));
        expect(await screen.findByRole('button', { name: 'chat.status-line.set' })).toBeInTheDocument();
    });
});
