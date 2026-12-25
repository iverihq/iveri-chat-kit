import { ChatConversationKind, ChatParticipantRole } from '@iveri/contracts/chat';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CONVERSATION, conversation, inviteLink } from '../testing/fixtures.js';
import { createHarness } from '../testing/render.js';

import { ChatConversationDetailsScreen } from './ChatConversationDetailsScreen.js';
import { ChatNativeProvider } from './ChatNativeProvider.js';

const PATH = `/conversations/${CONVERSATION}`;

describe("a group's invitation links on a phone", () => {
    it('are shared, shown as a code, made and closed one by one', async () => {
        const share = vi.fn();
        let links = [inviteLink({ code: 'first' })];
        const harness = createHarness();
        harness.stub.on('GET', PATH, () => ({
            body: conversation({
                kind: ChatConversationKind.GROUP,
                title: 'Saturday dinner',
                isGroup: true,
                other: null,
                myRole: ChatParticipantRole.OWNER,
            }),
        }));
        harness.stub.on('GET', `${PATH}/invite-links`, () => ({ body: links }));
        harness.stub.on('POST', `${PATH}/invite-links`, () => {
            const made = inviteLink({ code: 'second', name: 'Parents', maxUses: 5 });
            links = [...links, made];

            return { status: 201, body: made };
        });
        harness.stub.on('DELETE', `${PATH}/invite-links/${links[0].id}`, () => {
            links = links.slice(1);

            return { status: 204 };
        });
        render(
            <ChatNativeProvider>
                <ChatConversationDetailsScreen
                    conversationId={CONVERSATION}
                    inviteLinkFor={(code) => `baasi://invite/${code}`}
                    renderInviteCode={(link, label) => <img alt={label} src={link} />}
                    share={share}
                />
            </ChatNativeProvider>,
            { wrapper: harness.wrapper },
        );

        fireEvent.click(await screen.findByText('chat.group.invite-share'));
        expect(share).toHaveBeenCalledWith('baasi://invite/first');
        fireEvent.click(screen.getByText('chat.group.invite-code-show'));
        expect(screen.getByAltText('chat.group.invite-code')).toHaveAttribute('src', 'baasi://invite/first');

        fireEvent.click(screen.getByText('chat.invite-link.create'));
        fireEvent.change(screen.getByLabelText('chat.invite-link.name'), { target: { value: 'Parents' } });
        fireEvent.click(screen.getByRole('radio', { name: '5' }));
        fireEvent.click(screen.getByText('chat.invite-link.create-confirm'));
        expect(await screen.findByText('Parents')).toBeInTheDocument();
        expect(harness.stub.requests.find((request) => request.method === 'POST')?.body).toEqual({
            name: 'Parents',
            expiresInHours: null,
            maxUses: 5,
        });

        fireEvent.click(screen.getByLabelText('chat.invite-link.close: chat.invite-link.unnamed'));
        fireEvent.click(screen.getByRole('button', { name: 'chat.invite-link.close' }));
        await waitFor(() => {
            expect(screen.queryByText('baasi://invite/first')).toBeNull();
        });
        expect(screen.getByText('baasi://invite/second')).toBeInTheDocument();
    });
});
