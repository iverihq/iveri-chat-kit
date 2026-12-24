import type { UUID } from '@iveri/contracts';
import { ChatConversationKind, ChatMessageKind, ChatParticipantRole } from '@iveri/contracts/chat';
import type { ChatConversation, ChatJoinRequest } from '@iveri/contracts/chat';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { CONVERSATION, conversation, ME, participant } from '../testing/fixtures.js';
import { createHarness, type TestHarness } from '../testing/render.js';

import { ChatInbox } from './ChatInbox.js';
import { ChatThread } from './ChatThread.js';
import { GroupInfo } from './GroupInfo.js';

const PATH = `/conversations/${CONVERSATION}`;
const LUKA = '99999999-9999-4999-8999-999999999999' as UUID;
const LUKA_ASKS: ChatJoinRequest = {
    person: {
        userId: LUKA,
        externalId: null,
        displayName: 'Luka',
        handle: 'luka',
        avatar: null,
        lastActiveAt: null,
        isErased: false,
    },
    askedAt: '2026-12-21T10:00:00.000Z',
};

beforeAll(() => {
    Element.prototype.scrollIntoView = function scrollIntoView(): void {
        return undefined;
    };
});

const group = (overrides: Partial<ChatConversation> = {}): ChatConversation =>
    conversation({
        kind: ChatConversationKind.GROUP,
        title: 'Saturday dinner',
        isGroup: true,
        other: null,
        myRole: ChatParticipantRole.ADMIN,
        inviteCode: 'abc',
        joinApproval: true,
        joinRequestCount: 1,
        ...overrides,
    });

const notes = (overrides: Partial<ChatConversation> = {}): ChatConversation =>
    conversation({
        title: 'Me',
        other: null,
        isSelf: true,
        memberCount: 1,
        participants: [participant({ userId: ME, displayName: 'Me', isMe: true })],
        ...overrides,
    });

function harnessFor(data: ChatConversation, allowJoinApproval = true): TestHarness {
    const harness = createHarness({ allowJoinApproval });
    harness.stub.on('GET', PATH, () => ({ body: data }));
    harness.stub.on('GET', '/me', () => ({ body: { userId: ME, isNetwork: true } }));
    harness.stub.on('GET', '/blocks', () => ({ body: [] }));
    harness.stub.on('GET', '/contacts', () => ({ body: [] }));
    harness.stub.on('GET', '/conversations', () => ({ body: { nextCursor: null, conversations: [data] } }));
    harness.stub.on('GET', `${PATH}/messages`, () => ({ body: { hasOlder: false, lastSeq: 0, messages: [] } }));

    return harness;
}

describe("a group's invitation", () => {
    const show = (
        data: ChatConversation,
        renderInviteCode?: (link: string, label: string) => React.ReactNode,
    ): void => {
        render(
            <GroupInfo
                conversationId={CONVERSATION}
                onClose={() => undefined}
                inviteLinkFor={(code) => `https://baasi.example/invite/${code}`}
                renderInviteCode={renderInviteCode}
            />,
            { wrapper: harnessFor(data).wrapper },
        );
    };
    const draw = (link: string, label: string): React.JSX.Element => <img alt={label} src={link} />;

    it('is shown as a code of the same link, once asked for', async () => {
        show(group(), draw);

        const button = await screen.findByRole('button', { name: 'chat.group.invite-code-show' });
        expect(screen.queryByRole('img', { name: 'chat.group.invite-code' })).toBeNull();
        await userEvent.click(button);
        expect(screen.getByRole('img', { name: 'chat.group.invite-code' })).toHaveAttribute(
            'src',
            'https://baasi.example/invite/abc',
        );
        await userEvent.click(screen.getByRole('button', { name: 'chat.group.invite-code-hide' }));
        expect(screen.queryByRole('img', { name: 'chat.group.invite-code' })).toBeNull();
    });

    it('offers no code where the app draws none, and nothing to a member who does not manage the group', async () => {
        show(group());
        expect(await screen.findByText('chat.group.invite')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'chat.group.invite-code-show' })).toBeNull();
        cleanup();

        show(group({ myRole: ChatParticipantRole.MEMBER, inviteCode: null }), draw);
        expect(await screen.findByText('Saturday dinner')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'chat.group.invite-code-show' })).toBeNull();
    });
});

describe('notes to myself', () => {
    it('are named by the kit, and an empty one says what they are for', async () => {
        const { wrapper } = harnessFor(notes());
        render(<ChatThread conversationId={CONVERSATION} />, { wrapper });

        expect(await screen.findByText('chat.self.empty-hint')).toBeInTheDocument();
        expect(screen.getByText('chat.self.subtitle')).toBeInTheDocument();
        expect(screen.queryByText('Me')).not.toBeInTheDocument();
    });

    it('do not say "You:" before every line of the list', async () => {
        const { wrapper } = harnessFor(
            notes({
                lastMessage: {
                    seq: 1,
                    kind: ChatMessageKind.TEXT,
                    excerpt: 'Buy bread',
                    systemKey: null,
                    systemVariables: null,
                    senderName: 'Me',
                    senderIsErased: false,
                    isOwn: true,
                    isDeleted: false,
                    sentAt: '2026-12-21T10:00:00.000Z',
                },
            }),
        );
        render(<ChatInbox onSelectConversation={() => undefined} />, { wrapper });

        expect(await screen.findByText('Buy bread')).toBeInTheDocument();
        expect(screen.getByText('chat.self.title')).toBeInTheDocument();
    });
});

describe('letting people into a group one by one', () => {
    it('is not offered, and nobody is asked for, until the app allows it', async () => {
        const harness = harnessFor(group(), false);
        render(<GroupInfo conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        await screen.findByText('Saturday dinner');
        expect(screen.queryByText('chat.group.join-approval')).not.toBeInTheDocument();
        expect(harness.stub.requests.some((request) => request.path.includes('join-requests'))).toBe(false);
    });

    it('is not shown to a member who manages nothing', async () => {
        const harness = harnessFor(group({ myRole: ChatParticipantRole.MEMBER }));
        render(<GroupInfo conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        await screen.findByText('Saturday dinner');
        expect(screen.queryByText('chat.group.join-approval')).not.toBeInTheDocument();
        expect(harness.stub.requests.some((request) => request.path.includes('join-requests'))).toBe(false);
    });

    it('lets somebody in, and they leave the waiting list', async () => {
        const harness = harnessFor(group());
        let waiting = [LUKA_ASKS];
        harness.stub.on('GET', `${PATH}/join-requests`, () => ({ body: waiting }));
        harness.stub.on('POST', `${PATH}/join-requests/${LUKA}/approve`, () => {
            waiting = [];

            return { body: group({ joinRequestCount: 0 }) };
        });
        render(<GroupInfo conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        await userEvent.click(
            await screen.findByRole('button', { name: 'chat.group.join-approve-person {"name":"Luka"}' }),
        );
        await waitFor(() => {
            expect(screen.queryByText('Luka')).not.toBeInTheDocument();
        });
    });

    it('drops somebody another admin answered first, and says it did not work', async () => {
        const harness = harnessFor(group());
        let waiting = [LUKA_ASKS];
        harness.stub.on('GET', `${PATH}/join-requests`, () => ({ body: waiting }));
        harness.stub.on('DELETE', `${PATH}/join-requests/${LUKA}`, () => {
            waiting = [];

            return { status: 404, body: { statusCode: 404, code: 'NOT_FOUND', message: 'Not found' } };
        });
        render(<GroupInfo conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        await userEvent.click(
            await screen.findByRole('button', { name: 'chat.group.join-decline-person {"name":"Luka"}' }),
        );
        expect(await screen.findByRole('alert')).toBeInTheDocument();
        await waitFor(() => {
            expect(screen.queryByText('Luka')).not.toBeInTheDocument();
        });
    });

    it('says over the thread how many wait, and opens the details', async () => {
        const harness = harnessFor(group());
        const onOpenDetails = vi.fn();
        render(<ChatThread conversationId={CONVERSATION} onOpenDetails={onOpenDetails} />, {
            wrapper: harness.wrapper,
        });

        await userEvent.click(await screen.findByRole('button', { name: 'chat.group.join-waiting {"count":1}' }));
        expect(onOpenDetails).toHaveBeenCalledOnce();
    });
});
