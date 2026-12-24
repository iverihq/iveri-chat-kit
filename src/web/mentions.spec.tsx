import { fireEvent, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { CONVERSATION, conversation, ME, mentionedMessage, message } from '../testing/fixtures.js';
import { createHarness } from '../testing/render.js';

import { ChatInbox } from './ChatInbox.js';
import { ChatThread } from './ChatThread.js';

const PATH = `/conversations/${CONVERSATION}`;
const naming = [{ userId: ME, displayName: 'Me' }];

beforeAll(() => {
    Element.prototype.scrollIntoView = function scrollIntoView(): void {
        return undefined;
    };
});

describe('the messages that name me', () => {
    const openInbox = (body: object, status = 200) => {
        const harness = createHarness({ allowMentions: true });
        harness.stub.on('GET', '/conversations', () => ({
            body: { nextCursor: null, conversations: [conversation()] },
        }));
        harness.stub.on('GET', '/me/mentions', () => ({ status, body }));
        const selected: { id: string; seq?: number }[] = [];
        render(<ChatInbox onSelectConversation={(id, options) => selected.push({ id, seq: options?.seq })} />, {
            wrapper: harness.wrapper,
        });

        return { harness, selected };
    };

    it('are behind an @ beside the search, those not read marked, each opening its conversation at it', async () => {
        const { selected } = openInbox({
            messages: [mentionedMessage({ isUnread: true }), mentionedMessage({ conversationTitle: 'Choir', seq: 3 })],
            nextCursor: null,
        });

        await userEvent.click(await screen.findByRole('button', { name: 'chat.mentions.title' }));

        const unread = await screen.findByRole('button', { name: /Hike/u });
        expect(unread).toHaveTextContent('chat.preview.sender {"name":"Nino","text":"@Me bring the map"}');
        expect(within(unread).getByText('chat.mentions.unread')).toBeInTheDocument();
        expect(within(screen.getByRole('button', { name: /Choir/u })).queryByText('chat.mentions.unread')).toBeNull();
        expect(screen.getByRole('heading', { name: 'chat.mentions.title' })).toBeInTheDocument();

        await userEvent.click(unread);
        expect(selected).toEqual([{ id: CONVERSATION, seq: 7 }]);
    });

    it('say so when there are none, and offer to try again when they cannot be loaded', async () => {
        openInbox({ messages: [], nextCursor: null });
        await userEvent.click(await screen.findByRole('button', { name: 'chat.mentions.title' }));
        expect(await screen.findByText('chat.mentions.empty')).toBeInTheDocument();
    });

    it('offer to try again when they cannot be loaded', async () => {
        openInbox({ code: 'INTERNAL', message: 'no' }, 500);
        await userEvent.click(await screen.findByRole('button', { name: 'chat.mentions.title' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('chat.mentions.failed');
        expect(screen.getByRole('button', { name: 'chat.common.retry' })).toBeInTheDocument();
    });

    it('are not offered, nor asked for, unless the app allows them', async () => {
        const harness = createHarness();
        harness.stub.on('GET', '/conversations', () => ({
            body: { nextCursor: null, conversations: [conversation()] },
        }));
        render(<ChatInbox onSelectConversation={() => undefined} />, { wrapper: harness.wrapper });

        await screen.findByRole('tab', { name: 'chat.inbox.tab.inbox' });
        expect(screen.queryByRole('button', { name: 'chat.mentions.title' })).toBeNull();
    });
});

describe('the way to messages naming me in an open group', () => {
    /** Which messages are on screen: jsdom lays nothing out. */
    let inView: number[] = [];

    beforeEach(() => {
        inView = [];
        vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500);
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: Element) {
            const seq = this.getAttribute('data-seq');
            const top = seq === null || inView.includes(Number(seq)) ? 0 : 5000;

            return new DOMRect(0, top, 300, seq === null ? 500 : 40);
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    const openThread = (options: { isGroup?: boolean; hasOlder?: boolean; myLastReadSeq?: number } = {}) => {
        const { isGroup = true, hasOlder = false, myLastReadSeq = 1 } = options;
        const harness = createHarness({ allowMentions: true });
        harness.stub.on('GET', PATH, () => ({ body: conversation({ isGroup, myLastReadSeq, lastSeq: 24 }) }));
        harness.stub.on('GET', `${PATH}/messages`, () => ({
            body: {
                hasOlder,
                lastSeq: 24,
                messages: [
                    message({ seq: 20, body: 'first', mentions: naming }),
                    message({ seq: 21, body: 'nothing' }),
                    message({ seq: 22, body: 'second', mentions: naming }),
                    message({ seq: 23, body: 'third', mentions: naming }),
                    message({ seq: 24, body: 'last' }),
                ],
            },
        }));
        harness.stub.on('POST', `${PATH}/read`, () => ({ status: 204 }));
        harness.stub.on('GET', '/me/mentions', () => ({
            body: { messages: [mentionedMessage({ seq: 20 }), mentionedMessage({ seq: 5 })], nextCursor: null },
        }));
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        return harness;
    };

    const jump = (count: number): string => `chat.mentions.jump ${JSON.stringify({ count })}`;

    it('goes to each in turn, the oldest first, and is gone after the last', async () => {
        const harness = openThread();

        await userEvent.click(await screen.findByRole('button', { name: jump(3) }));
        await userEvent.click(await screen.findByRole('button', { name: jump(2) }));
        await userEvent.click(await screen.findByRole('button', { name: jump(1) }));

        expect(screen.queryByRole('button', { name: /chat\.mentions\.jump/u })).toBeNull();
        // Everything I have not read is held, so the server was not asked where else I am named.
        expect(harness.stub.requests.filter((request) => request.path === '/me/mentions')).toEqual([]);
    });

    it('does not count one that is on screen already', async () => {
        inView = [22];
        openThread();

        expect(await screen.findByRole('button', { name: jump(2) })).toBeInTheDocument();

        inView = [23];
        fireEvent.scroll(screen.getByRole('log'));
        expect(await screen.findByRole('button', { name: jump(1) })).toBeInTheDocument();
    });

    it('asks the server for those further back than the messages held', async () => {
        openThread({ hasOlder: true });

        expect(await screen.findByRole('button', { name: jump(4) })).toBeInTheDocument();
    });

    it('is not offered in a one-to-one, nor for what I had read', async () => {
        openThread({ isGroup: false });
        await screen.findByText('last');
        expect(screen.queryByRole('button', { name: /chat\.mentions\.jump/u })).toBeNull();
    });

    it('is not offered for what I had read before', async () => {
        openThread({ myLastReadSeq: 24 });
        await screen.findByText('last');
        expect(screen.queryByRole('button', { name: /chat\.mentions\.jump/u })).toBeNull();
    });
});
