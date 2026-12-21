import {
    ChatAttachmentKind,
    ChatConversationKind,
    ChatParticipantRole,
    ChatRefusal,
    ChatScheduledMessageStatus,
} from '@iveri/contracts/chat';
import type { ChatConversation, ChatScheduledMessage } from '@iveri/contracts/chat';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeAll, describe, expect, it } from 'vitest';

import { CONVERSATION, conversation, ME, message, scheduledMessage, sharedMedia } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';
import { toDateTimeInput } from '../util/index.js';

import { ChatInbox } from './ChatInbox.js';
import { ChatThread } from './ChatThread.js';
import { GroupInfo } from './GroupInfo.js';

beforeAll(() => {
    Element.prototype.scrollIntoView = function scrollIntoView(): void {
        return undefined;
    };
});

const PATH = `/conversations/${CONVERSATION}`;

function harnessFor(
    data: ChatConversation,
    options: { allowSharedMedia?: boolean; allowScheduledMessages?: boolean },
): TestHarness {
    const harness = createHarness(options);
    harness.stub.on('GET', PATH, () => ({ body: data }));
    harness.stub.on('GET', '/me', () => ({ body: { userId: ME, isNetwork: true } }));
    harness.stub.on('GET', '/blocks', () => ({ body: [] }));
    harness.stub.on('GET', '/contacts', () => ({ body: [] }));
    harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: [data] } }));
    harness.stub.on('GET', `${PATH}/messages`, () => ({
        body: { hasOlder: false, lastSeq: 1, messages: [message({ seq: 1 })] },
    }));

    return harness;
}

describe('what was shared in a conversation', () => {
    it('is offered only when the app allows it and can open a message', async () => {
        const off = harnessFor(conversation(), {});
        const view = render(<GroupInfo conversationId={CONVERSATION} onOpenMessage={() => undefined} />, {
            wrapper: off.wrapper,
        });
        await screen.findByText('Nino Beridze');
        expect(screen.queryByRole('button', { name: 'chat.media.title' })).not.toBeInTheDocument();
        view.unmount();

        const nowhereToGo = harnessFor(conversation(), { allowSharedMedia: true });
        render(<GroupInfo conversationId={CONVERSATION} />, { wrapper: nowhereToGo.wrapper });
        await screen.findByText('Nino Beridze');
        expect(screen.queryByRole('button', { name: 'chat.media.title' })).not.toBeInTheDocument();
    });

    it('lists each kind apart and opens its conversation at the message it came in', async () => {
        const harness = harnessFor(conversation(), { allowSharedMedia: true });
        const file = sharedMedia({ seq: 4 });
        file.attachment = {
            ...file.attachment,
            kind: ChatAttachmentKind.FILE,
            fileName: 'menu.pdf',
            thumbnailUrl: null,
        };
        harness.stub.on('GET', `${PATH}/media`, (request) => ({
            body: {
                nextCursor: null,
                items:
                    request.query.get('kind') === 'photo'
                        ? [sharedMedia({ seq: 9 }), sharedMedia({ seq: 7, isOwn: true })]
                        : request.query.get('kind') === 'file'
                          ? [file]
                          : [],
            },
        }));
        const opened: number[] = [];

        render(<GroupInfo conversationId={CONVERSATION} onOpenMessage={(seq) => opened.push(seq)} />, {
            wrapper: harness.wrapper,
        });
        await userEvent.click(await screen.findByRole('button', { name: 'chat.media.title' }));

        const photos = await screen.findAllByRole('button', { name: /chat\.media\.photo-label/u });
        expect(photos).toHaveLength(2);
        expect(photos[1]).toHaveAccessibleName(/chat\.common\.you/u);
        await userEvent.click(photos[0]);

        await userEvent.click(screen.getByRole('tab', { name: 'chat.media.tab.file' }));
        const row = (await screen.findByText('menu.pdf')).closest('li');
        expect(row).not.toBeNull();
        await userEvent.click(within(row as HTMLElement).getByRole('button', { name: 'chat.media.show-in-chat' }));
        expect(opened).toEqual([9, 4]);

        // The arrow keys move between the kinds, as in any set of tabs.
        screen.getByRole('tab', { name: 'chat.media.tab.file' }).focus();
        await userEvent.keyboard('{ArrowLeft}');
        expect(await screen.findByText('chat.media.empty.voice')).toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', { name: 'chat.media.back' }));
        expect(await screen.findByText('Nino Beridze')).toBeInTheDocument();
    });

    it('asks for the next page from where the last one ended', async () => {
        const harness = harnessFor(conversation(), { allowSharedMedia: true });
        harness.stub.on('GET', `${PATH}/media`, (request) => ({
            body:
                request.query.get('cursor') === null
                    ? { nextCursor: 'older', items: [sharedMedia({ seq: 9 })] }
                    : { nextCursor: null, items: [sharedMedia({ seq: 2 })] },
        }));

        render(<GroupInfo conversationId={CONVERSATION} onOpenMessage={() => undefined} />, {
            wrapper: harness.wrapper,
        });
        await userEvent.click(await screen.findByRole('button', { name: 'chat.media.title' }));
        await userEvent.click(await screen.findByRole('button', { name: 'chat.common.show-more' }));

        await waitFor(() => {
            expect(screen.getAllByRole('button', { name: /chat\.media\.photo-label/u })).toHaveLength(2);
        });
        expect(screen.queryByRole('button', { name: 'chat.common.show-more' })).not.toBeInTheDocument();
    });
});

describe('a message written to go out later', () => {
    it('is offered beside Send only when the app allows it, and only for words', async () => {
        const off = harnessFor(conversation(), {});
        const view = render(<ChatThread conversationId={CONVERSATION} />, { wrapper: off.wrapper });
        await userEvent.type(await screen.findByLabelText('chat.composer.label'), 'Hello');
        expect(screen.queryByRole('button', { name: 'chat.schedule.open' })).not.toBeInTheDocument();
        view.unmount();

        const on = harnessFor(conversation(), { allowScheduledMessages: true });
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: on.wrapper });
        const field = await screen.findByLabelText('chat.composer.label');
        expect(screen.queryByRole('button', { name: 'chat.schedule.open' })).not.toBeInTheDocument();
        await userEvent.type(field, 'Hello');
        expect(screen.getByRole('button', { name: 'chat.schedule.open' })).toBeInTheDocument();
    });

    it('goes to the server at the time chosen, once per message, and empties the field', async () => {
        const harness = harnessFor(conversation(), { allowScheduledMessages: true });
        let attempts = 0;
        harness.stub.on('POST', `${PATH}/scheduled-messages`, () => {
            attempts += 1;

            return attempts === 1 ? { status: 503, body: {} } : { status: 201, body: scheduledMessage() };
        });

        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        const field = await screen.findByLabelText('chat.composer.label');
        await userEvent.type(field, 'Happy birthday');
        await userEvent.click(screen.getByRole('button', { name: 'chat.schedule.open' }));

        const dialog = await screen.findByRole('dialog', { name: 'chat.schedule.open' });
        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.schedule.confirm' }));
        expect(within(dialog).getByRole('alert')).toHaveTextContent('chat.schedule.problem.missing');

        await userEvent.click(within(dialog).getByRole('button', { name: /chat\.schedule\.preset\.tomorrow/u }));
        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.schedule.confirm' }));
        expect(await within(dialog).findByRole('alert')).toHaveTextContent('chat.error.generic');
        expect(field).toHaveValue('Happy birthday');

        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.schedule.confirm' }));
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });
        expect(field).toHaveValue('');

        const bodies = harness.stub.requests
            .filter((request) => request.method === 'POST' && request.path === `${PATH}/scheduled-messages`)
            .map((request) => request.body as { clientMessageId: string; body: string; sendAt: string });
        expect(bodies).toHaveLength(2);
        expect(bodies[0]).toEqual(bodies[1]);
        expect(bodies[0].body).toBe('Happy birthday');
        // Nine in the morning on the clock of the zone the kit was given, whatever this machine's is.
        expect(toDateTimeInput(new Date(bodies[0].sendAt), 'Asia/Tbilisi')).toMatch(/T09:00$/u);
    });

    it('refuses a time already past before asking the server', async () => {
        const harness = harnessFor(conversation(), { allowScheduledMessages: true });
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await userEvent.type(await screen.findByLabelText('chat.composer.label'), 'Hello');
        await userEvent.click(screen.getByRole('button', { name: 'chat.schedule.open' }));
        fireEvent.change(screen.getByLabelText('chat.schedule.custom'), { target: { value: '2020-01-01T10:00' } });
        await userEvent.click(screen.getByRole('button', { name: 'chat.schedule.confirm' }));

        expect(screen.getByRole('alert')).toHaveTextContent('chat.schedule.problem.past');
        expect(harness.stub.requests.some((request) => request.path.endsWith('/scheduled-messages'))).toBe(false);
    });
});

describe('the messages waiting in a conversation', () => {
    const withScheduled = (
        waitingCount: number,
        failedCount: number,
        overrides: Partial<ChatConversation> = {},
    ): ChatConversation => conversation({ scheduled: { waitingCount, failedCount }, ...overrides });

    const open = async (harness: TestHarness, messages: ChatScheduledMessage[]): Promise<HTMLElement> => {
        harness.stub.on('GET', `${PATH}/scheduled-messages`, () => ({ body: { messages } }));
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await userEvent.click(await screen.findByRole('button', { name: /chat\.schedule\.bar/u }));

        return screen.findByRole('dialog', { name: 'chat.schedule.list-title' });
    };

    it('stand over the composer and can be sent now, changed or deleted', async () => {
        const waiting = scheduledMessage({ body: 'See you there' });
        const harness = harnessFor(withScheduled(1, 0), { allowScheduledMessages: true });
        harness.stub.on('POST', `/scheduled-messages/${waiting.id}/send`, () => ({ body: message({ seq: 2 }) }));
        harness.stub.on('PATCH', `/scheduled-messages/${waiting.id}`, () => ({ body: waiting }));
        harness.stub.on('DELETE', `/scheduled-messages/${waiting.id}`, () => ({ status: 204 }));
        const dialog = await open(harness, [waiting]);
        expect(await within(dialog).findByText('See you there')).toBeInTheDocument();

        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.schedule.edit' }));
        const editor = await screen.findByRole('dialog', { name: 'chat.schedule.edit-title' });
        const words = within(editor).getByLabelText('chat.composer.label');
        await userEvent.clear(words);
        await userEvent.type(words, 'See you at eight');
        await userEvent.click(within(editor).getByRole('button', { name: 'chat.common.save' }));
        // Its time was left as it was, which the field holds to the minute.
        await waitFor(() => {
            expect(screen.queryByRole('dialog', { name: 'chat.schedule.edit-title' })).not.toBeInTheDocument();
        });
        const changed = harness.stub.requests.find((request) => request.method === 'PATCH')?.body as {
            body: string;
            sendAt: string;
        };
        expect(changed.body).toBe('See you at eight');
        expect(changed.sendAt.slice(0, 16)).toBe(waiting.sendAt.slice(0, 16));

        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.schedule.send-now' }));
        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.schedule.delete' }));
        const question = await screen.findByRole('dialog', { name: 'chat.schedule.delete-title' });
        await userEvent.click(within(question).getByRole('button', { name: 'chat.schedule.delete' }));
        await waitFor(() => {
            expect(
                harness.stub.requests
                    .filter((request) => request.path.startsWith('/scheduled-messages/'))
                    .map((request) => request.method),
            ).toEqual(['PATCH', 'POST', 'DELETE']);
        });
    });

    it('say one was not sent, and why, over a composer that is closed too', async () => {
        const failed = scheduledMessage({
            status: ChatScheduledMessageStatus.FAILED,
            refusal: ChatRefusal.CLOSED,
            sendAt: '2026-11-11T10:00:00.000Z',
            failedAt: '2026-11-11T10:00:01.000Z',
        });
        const harness = harnessFor(withScheduled(1, 1, { canSend: false, refusal: ChatRefusal.CLOSED }), {
            allowScheduledMessages: true,
        });
        const dialog = await open(harness, [failed]);

        expect(await within(dialog).findByText('chat.schedule.not-sent')).toBeInTheDocument();
        expect(within(dialog).getByText('chat.refusal.closed')).toBeInTheDocument();
        // Nothing can be sent here any more, so all that is offered is taking it away.
        expect(within(dialog).queryByRole('button', { name: 'chat.schedule.send-now' })).not.toBeInTheDocument();
        expect(within(dialog).getByRole('button', { name: 'chat.schedule.delete' })).toBeInTheDocument();
    });

    it('name the failure on the inbox row before a draft', async () => {
        const draft = { text: 'half a line', updatedAt: '2026-11-11T10:00:00.000Z' };
        const harness = harnessFor(withScheduled(0, 1, { draft }), { allowScheduledMessages: true });
        render(<ChatInbox onSelectConversation={() => undefined} />, { wrapper: harness.wrapper });

        expect(await screen.findByText('chat.schedule.bar-failed {"count":1}')).toBeInTheDocument();
        expect(screen.queryByText('chat.inbox.draft')).not.toBeInTheDocument();
    });

    it('are not drawn in an app that does not schedule', async () => {
        const harness = harnessFor(withScheduled(1, 1), {});
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });
        await screen.findByLabelText('chat.composer.label');
        expect(screen.queryByRole('button', { name: /chat\.schedule/u })).not.toBeInTheDocument();
    });
});

describe('a conversation I have not accepted', () => {
    it('reads as an invitation for a group, and as a person asking for one to one', async () => {
        const request = { isRequest: true, canSend: false, refusal: ChatRefusal.REQUEST_PENDING };
        const group = harnessFor(
            conversation({
                ...request,
                kind: ChatConversationKind.GROUP,
                isGroup: true,
                title: 'Hike',
                other: null,
                myRole: ChatParticipantRole.MEMBER,
            }),
            {},
        );
        const view = render(<ChatThread conversationId={CONVERSATION} />, { wrapper: group.wrapper });
        expect(await screen.findByText('chat.thread.request.group-title {"title":"Hike"}')).toBeInTheDocument();
        expect(screen.getByText('chat.thread.request.group-body')).toBeInTheDocument();
        expect(screen.getByText('chat.thread.request.group-accept-hint')).toBeInTheDocument();
        view.unmount();

        const person = harnessFor(conversation(request), {});
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: person.wrapper });
        expect(await screen.findByText('chat.thread.request.title {"name":"Nino Beridze"}')).toBeInTheDocument();
        expect(screen.getByText('chat.refusal.request-pending')).toBeInTheDocument();
    });
});
