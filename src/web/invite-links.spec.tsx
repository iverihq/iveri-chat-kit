import { CHAT_INVITE_LINKS_PER_GROUP, ChatConversationKind, ChatParticipantRole } from '@iveri/contracts/chat';
import type { ChatInviteLink } from '@iveri/contracts/chat';
import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CONVERSATION, conversation, inviteLink, ME } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { GroupInfo } from './GroupInfo.js';

const PATH = `/conversations/${CONVERSATION}`;
const LINKS = `${PATH}/invite-links`;

describe("a group's invitation links", () => {
    const show = (
        links: () => ChatInviteLink[],
        { role = ChatParticipantRole.ADMIN, hasCode = true, joinApproval = false } = {},
    ): TestHarness => {
        const harness = createHarness({ allowJoinApproval: true });
        const group = conversation({
            kind: ChatConversationKind.GROUP,
            title: 'Saturday dinner',
            isGroup: true,
            other: null,
            myRole: role,
            joinApproval,
        });
        harness.stub.on('GET', PATH, () => ({ body: group }));
        harness.stub.on('GET', '/me', () => ({ body: { userId: ME, isNetwork: true } }));
        harness.stub.on('GET', '/blocks', () => ({ body: [] }));
        harness.stub.on('GET', '/contacts', () => ({ body: [] }));
        harness.stub.on('GET', `${PATH}/join-requests`, () => ({ body: [] }));
        harness.stub.on('GET', LINKS, () => ({ body: links() }));
        render(
            <GroupInfo
                conversationId={CONVERSATION}
                inviteLinkFor={(code) => `https://baasi.example/invite/${code}`}
                renderInviteCode={hasCode ? (link, label) => <img alt={label} src={link} /> : undefined}
            />,
            { wrapper: harness.wrapper },
        );

        return harness;
    };

    const card = async (text: string): Promise<HTMLElement> => {
        const item = (await screen.findByText(text)).closest('li');
        if (item === null) throw new Error(`No link is shown with ${text}`);

        return item;
    };

    it('are listed each with its own name, count, places and code', async () => {
        show(() => [
            inviteLink({ code: 'first', joinedCount: 3 }),
            inviteLink({ code: 'second', name: 'Parents', maxUses: 10, joinedCount: 4, waitingCount: 1 }),
        ]);

        const parents = await card('Parents');
        expect(within(parents).getByText(/^chat\.invite-link\.joined .*"count":"4"/u)).toBeInTheDocument();
        expect(within(parents).getByText('chat.invite-link.waiting {"count":"1"}')).toBeInTheDocument();
        expect(within(parents).getByText('chat.invite-link.left {"left":"5","max":"10"}')).toBeInTheDocument();

        const first = await card('chat.invite-link.unnamed');
        expect(within(first).getByText('https://baasi.example/invite/first')).toBeInTheDocument();
        expect(within(first).queryByText(/chat\.invite-link\.left/u)).toBeNull();

        await userEvent.click(within(parents).getByRole('button', { name: 'chat.group.invite-code-show' }));
        expect(screen.getByRole('img', { name: 'chat.group.invite-code' })).toHaveAttribute(
            'src',
            'https://baasi.example/invite/second',
        );
    });

    it('that ended or are full can only be closed, and one that ends by this clock says so', async () => {
        show(() => [
            inviteLink({ name: 'Full', maxUses: 1, joinedCount: 1, isUsable: false }),
            inviteLink({ name: 'Over', expiresAt: '2020-01-01T00:00:00.000Z' }),
        ]);

        for (const [name, badge] of [
            ['Full', 'chat.invite-link.full'],
            ['Over', 'chat.invite-link.ended'],
        ]) {
            const item = await card(name);
            expect(within(item).getByText(badge)).toBeInTheDocument();
            expect(within(item).getAllByRole('button')).toHaveLength(1);
        }
    });

    it('take a name, an end and a number of people, all left out unless chosen', async () => {
        const links = [inviteLink()];
        const harness = show(() => links);
        harness.stub.on('POST', LINKS, () => {
            links.push(inviteLink({ name: 'Parents' }));

            return { status: 201, body: links[1] };
        });

        await userEvent.click(await screen.findByRole('button', { name: 'chat.invite-link.create' }));
        expect(screen.getByRole('radio', { name: 'chat.invite-link.end.none' })).toBeChecked();
        expect(screen.getByRole('radio', { name: 'chat.invite-link.places.none' })).toBeChecked();
        await userEvent.type(screen.getByLabelText('chat.invite-link.name'), ' Parents ');
        await userEvent.click(screen.getByRole('radio', { name: 'chat.invite-link.end.week' }));
        await userEvent.click(screen.getByRole('radio', { name: '10' }));
        await userEvent.click(screen.getByRole('button', { name: 'chat.invite-link.create-confirm' }));

        expect(await screen.findByText('Parents')).toBeInTheDocument();
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(harness.stub.requests.find((request) => request.method === 'POST')?.body).toEqual({
            name: 'Parents',
            expiresInHours: 168,
            maxUses: 10,
        });
    });

    it('are closed one at a time, once confirmed', async () => {
        let links = [inviteLink({ name: 'Keep' }), inviteLink({ name: 'Drop' })];
        const harness = show(() => links);
        const dropped = links[1].id;
        harness.stub.on('DELETE', `${LINKS}/${dropped}`, () => {
            links = links.slice(0, 1);

            return { status: 204 };
        });

        await userEvent.click(within(await card('Drop')).getByRole('button', { name: 'chat.invite-link.close' }));
        expect(harness.stub.requests.some((request) => request.method === 'DELETE')).toBe(false);
        await userEvent.click(
            within(screen.getByRole('dialog')).getByRole('button', { name: 'chat.invite-link.close' }),
        );

        await waitFor(() => {
            expect(screen.queryByText('Drop')).toBeNull();
        });
        expect(screen.getByText('Keep')).toBeInTheDocument();
    });

    it('say what the limit is instead of offering another, and when another admin reached it first', async () => {
        const links = [inviteLink()];
        const harness = show(() => links);
        harness.stub.on('POST', LINKS, () => ({
            status: 409,
            body: {
                success: false,
                error: { code: 'CONFLICT', message: 'x', details: { reason: 'invite-link-limit' } },
            },
        }));

        await userEvent.click(await screen.findByRole('button', { name: 'chat.invite-link.create' }));
        await userEvent.click(screen.getByRole('button', { name: 'chat.invite-link.create-confirm' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('chat.invite-link.limit {"max":10}');
        await userEvent.click(screen.getByRole('button', { name: 'chat.common.cancel' }));

        while (links.length < CHAT_INVITE_LINKS_PER_GROUP) links.push(inviteLink());
        await harness.queryClient.invalidateQueries();
        expect(await screen.findByText('chat.invite-link.limit {"max":10}')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'chat.invite-link.create' })).toBeNull();
    });

    it('are copied whole', async () => {
        const user = userEvent.setup();
        const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
        show(() => [inviteLink({ code: 'abc' })], { hasCode: false });

        await user.click(await screen.findByRole('button', { name: 'chat.group.invite-copy' }));
        expect(writeText).toHaveBeenCalledWith('https://baasi.example/invite/abc');
        expect(await screen.findByRole('button', { name: 'chat.group.invite-copied' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'chat.group.invite-code-show' })).toBeNull();
    });

    it('are neither shown to nor asked for by a member who does not manage the group', async () => {
        const harness = show(() => [inviteLink()], { role: ChatParticipantRole.MEMBER });

        expect(await screen.findByText('Saturday dinner')).toBeInTheDocument();
        expect(screen.queryByText('chat.invite-link.title')).toBeNull();
        expect(harness.stub.requests.some((request) => request.path === LINKS)).toBe(false);
    });
});
