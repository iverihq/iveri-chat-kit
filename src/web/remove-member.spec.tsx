import { ChatConversationKind, ChatParticipantRole } from '@iveri/contracts/chat';
import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { CONVERSATION, conversation, ME, GIORGI, participant } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { GroupInfo } from './GroupInfo.js';

const PATH = `/conversations/${CONVERSATION}`;
const MEMBER = `${PATH}/members/${GIORGI}`;

const show = (isNetwork: boolean): TestHarness => {
    const harness = createHarness();
    const group = conversation({
        kind: ChatConversationKind.GROUP,
        title: 'Saturday dinner',
        isGroup: true,
        other: null,
        myRole: ChatParticipantRole.OWNER,
        participants: [
            participant({ userId: ME, isMe: true, role: ChatParticipantRole.OWNER }),
            participant({ userId: GIORGI, displayName: 'Giorgi' }),
        ],
    });
    harness.stub.on('GET', PATH, () => ({ body: group }));
    harness.stub.on('GET', '/me', () => ({ body: { userId: ME, isNetwork } }));
    harness.stub.on('GET', '/blocks', () => ({ body: [] }));
    harness.stub.on('GET', '/contacts', () => ({ body: [] }));
    harness.stub.on('GET', `${PATH}/invite-links`, () => ({ body: [] }));
    harness.stub.on('DELETE', MEMBER, () => ({ body: group }));
    render(<GroupInfo conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

    return harness;
};

const ask = async (): Promise<HTMLElement> => {
    await userEvent.click(await screen.findByRole('button', { name: 'chat.group.member-options {"name":"Giorgi"}' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'chat.group.remove' }));

    return screen.findByRole('dialog', { name: 'chat.group.remove-title {"name":"Giorgi"}' });
};

const removals = (harness: TestHarness): number =>
    harness.stub.requests.filter((request) => request.method === 'DELETE').length;

describe('removing somebody from a group', () => {
    it('asks first, says that links will not let them back, and removes only on yes', async () => {
        const harness = show(true);
        const dialog = await ask();

        expect(within(dialog).getByText('chat.group.remove-body-links')).toBeInTheDocument();
        expect(removals(harness)).toBe(0);

        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.group.remove' }));
        await waitFor(() => {
            expect(screen.queryByRole('dialog')).toBeNull();
        });
        expect(removals(harness)).toBe(1);
    });

    it('removes nobody when it is called off', async () => {
        const harness = show(true);
        const dialog = await ask();

        await userEvent.click(within(dialog).getByRole('button', { name: 'chat.common.cancel' }));
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(removals(harness)).toBe(0);
    });

    it('speaks of no links in an app of its own, whose groups have none', async () => {
        show(false);
        const dialog = await ask();

        expect(within(dialog).getByText('chat.group.remove-body')).toBeInTheDocument();
        expect(within(dialog).queryByText('chat.group.remove-body-links')).toBeNull();
    });
});
