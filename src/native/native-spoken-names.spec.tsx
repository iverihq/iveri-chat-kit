import { ChatConversationKind, ChatParticipantRole } from '@iveri/contracts/chat';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CONVERSATION, conversation, GIORGI, ME, message, participant } from '../testing/fixtures.js';
import { createHarness } from '../testing/render.js';

import { ChatCallHistoryScreen } from './ChatCallHistoryScreen.js';
import { ChatConversationDetailsScreen } from './ChatConversationDetailsScreen.js';
import { ChatThreadScreen } from './ChatThreadScreen.js';

const PATH = `/conversations/${CONVERSATION}`;

const group = conversation({
    kind: ChatConversationKind.GROUP,
    title: 'Saturday dinner',
    isGroup: true,
    other: null,
    myRole: ChatParticipantRole.OWNER,
    participants: [
        participant({ userId: ME, isMe: true, role: ChatParticipantRole.OWNER }),
        participant({ userId: GIORGI, displayName: 'Giorgi', role: ChatParticipantRole.ADMIN }),
    ],
});

describe('what a phone says aloud', () => {
    it('names the conversation in its header, not only what pressing it opens', async () => {
        const harness = createHarness();
        harness.stub.on('GET', PATH, () => ({ body: group }));
        harness.stub.on('GET', `${PATH}/messages`, () => ({
            body: { hasOlder: false, lastSeq: 1, messages: [message({ seq: 1 })] },
        }));
        render(<ChatThreadScreen conversationId={CONVERSATION} onOpenDetails={() => undefined} />, {
            wrapper: harness.wrapper,
        });

        expect(await screen.findByRole('button', { name: /^Saturday dinner/u })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'chat.action.details' })).toBeNull();
    });

    it('gives the details headings to move by, the name of the group, and what an admin is', async () => {
        const harness = createHarness();
        harness.stub.on('GET', PATH, () => ({ body: group }));
        harness.stub.on('GET', '/me', () => ({ body: { userId: ME, isNetwork: true } }));
        harness.stub.on('GET', '/contacts', () => ({ body: [] }));
        harness.stub.on('GET', `${PATH}/invite-links`, () => ({ body: [] }));
        render(<ChatConversationDetailsScreen conversationId={CONVERSATION} />, { wrapper: harness.wrapper });

        expect(await screen.findByRole('heading', { name: 'chat.group.title' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: /chat\.group\.members/u })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Saturday dinner' })).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /member-options .*Giorgi.*chat\.group\.role\.admin/u }),
        ).toBeVisible();
    });

    it('says which of the two lists of calls is open', async () => {
        const harness = createHarness();
        harness.stub.on('GET', '/calls', () => ({ body: { nextCursor: null, calls: [] } }));
        render(<ChatCallHistoryScreen />, { wrapper: harness.wrapper });

        expect(await screen.findByRole('tab', { name: 'chat.calls.all', selected: true })).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: 'chat.calls.missed', selected: false })).toBeInTheDocument();
    });
});
