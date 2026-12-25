import type { UUID } from '@iveri/contracts';
import {
    ChatAttachmentKind,
    ChatConversationKind,
    ChatMessageKind,
    ChatParticipantRole,
    ChatParticipantStatus,
    ChatScheduledMessageStatus,
} from '@iveri/contracts/chat';
import type {
    ChatChecklist,
    ChatChecklistItem,
    ChatConversation,
    ChatEvent,
    ChatInviteLink,
    ChatMentionedMessage,
    ChatMessage,
    ChatParticipant,
    ChatPersonCard,
    ChatReminder,
    ChatScheduledMessage,
    ChatSharedMediaItem,
} from '@iveri/contracts/chat';

/** Shared by the specs and the gallery. Never built: `tsconfig.build.json` excludes `src/testing`. */
export const ME = '11111111-1111-4111-8111-111111111111' as UUID;
export const NINO = '22222222-2222-4222-8222-222222222222' as UUID;
export const GIORGI = '33333333-3333-4333-8333-333333333333' as UUID;
export const CONVERSATION = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as UUID;

let counter = 0;

export function uuid(): UUID {
    counter += 1;

    return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}` as UUID;
}

export function participant(overrides: Partial<ChatParticipant> = {}): ChatParticipant {
    return {
        userId: NINO,
        displayName: 'Nino Beridze',
        label: null,
        handle: 'nino',
        avatar: null,
        role: ChatParticipantRole.MEMBER,
        status: ChatParticipantStatus.ACTIVE,
        lastReadSeq: 0,
        lastActiveAt: null,
        isMe: false,
        isErased: false,
        ...overrides,
    };
}

export function conversation(overrides: Partial<ChatConversation> = {}): ChatConversation {
    return {
        id: CONVERSATION,
        kind: ChatConversationKind.DIRECT,
        title: 'Nino Beridze',
        subtitle: null,
        avatar: null,
        other: {
            userId: NINO,
            externalId: null,
            displayName: 'Nino Beridze',
            handle: 'nino',
            avatar: null,
            lastActiveAt: null,
            isErased: false,
        },
        context: null,
        isGroup: false,
        memberCount: 2,
        lastMessage: null,
        lastSeq: 0,
        unreadCount: 0,
        unreadMentionCount: 0,
        isRequest: false,
        mutedUntil: null,
        isPinned: false,
        isArchived: false,
        onlyAdminsCanSend: false,
        canSend: true,
        refusal: null,
        canCall: false,
        updatedAt: '2026-11-11T10:00:00.000Z',
        participants: [participant({ userId: ME, displayName: 'Me', handle: 'me', isMe: true }), participant()],
        myRole: ChatParticipantRole.MEMBER,
        myLastReadSeq: 0,
        writableUntil: null,
        closedAt: null,
        inviteCode: null,
        description: null,
        pinnedMessages: [],
        canPinMessages: true,
        ...overrides,
    };
}

export function message(overrides: Partial<ChatMessage> = {}): ChatMessage {
    const seq = overrides.seq ?? 1;

    return {
        id: uuid(),
        conversationId: CONVERSATION,
        seq,
        clientMessageId: null,
        sender: { userId: NINO, displayName: 'Nino Beridze', avatar: null, isErased: false },
        kind: ChatMessageKind.TEXT,
        body: `Message ${seq}`,
        systemKey: null,
        systemVariables: null,
        replyTo: null,
        attachments: [],
        poll: null,
        isForwarded: false,
        reactions: [],
        mentions: [],
        pinnedAt: null,
        isOwn: false,
        editedAt: null,
        isDeleted: false,
        sentAt: '2026-11-11T10:00:00.000Z',
        ...overrides,
    };
}

export function ownMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
    return message({
        sender: { userId: ME, displayName: 'Me', avatar: null, isErased: false },
        isOwn: true,
        ...overrides,
    });
}

/** A translate that shows the key and its values, so a spec can assert what was asked for in which words. */
export function keyTranslate(key: string, values?: Record<string, unknown>): string {
    return values === undefined ? key : `${key} ${JSON.stringify(values)}`;
}

export function mentionedMessage(overrides: Partial<ChatMentionedMessage> = {}): ChatMentionedMessage {
    return {
        conversationId: CONVERSATION,
        conversationTitle: 'Hike',
        messageId: uuid(),
        seq: 7,
        senderName: 'Nino',
        senderIsErased: false,
        isOwn: false,
        kind: ChatMessageKind.TEXT,
        excerpt: '@Me bring the map',
        sentAt: '2026-12-24T09:00:00.000Z',
        isUnread: false,
        ...overrides,
    };
}

export function sharedMedia(overrides: Partial<ChatSharedMediaItem> = {}): ChatSharedMediaItem {
    return {
        attachment: {
            id: uuid(),
            kind: ChatAttachmentKind.PHOTO,
            url: 'http://media.test/full.jpg',
            thumbnailUrl: 'http://media.test/small.jpg',
            fileName: 'yard.jpg',
            contentType: 'image/jpeg',
            sizeBytes: 480_000,
            width: 1200,
            height: 900,
            durationMs: null,
            waveform: null,
        },
        messageId: uuid(),
        seq: 1,
        senderName: 'Nino Beridze',
        senderIsErased: false,
        isOwn: false,
        sentAt: '2026-11-11T10:00:00.000Z',
        ...overrides,
    };
}

export function scheduledMessage(overrides: Partial<ChatScheduledMessage> = {}): ChatScheduledMessage {
    return {
        id: uuid(),
        conversationId: CONVERSATION,
        clientMessageId: uuid(),
        body: 'Happy birthday',
        mentions: [],
        sendAt: new Date(Date.now() + 3_600_000).toISOString(),
        status: ChatScheduledMessageStatus.SCHEDULED,
        refusal: null,
        failedAt: null,
        createdAt: '2026-11-11T10:00:00.000Z',
        ...overrides,
    };
}

/** An event tomorrow by the real clock, since the components read it, unless a spec says when. */
export function chatEvent(overrides: Partial<ChatEvent> = {}): ChatEvent {
    return {
        startsAt: new Date(Date.now() + 86_400_000).toISOString(),
        place: 'Vake Park',
        note: null,
        remindMinutesBefore: 60,
        cancelledAt: null,
        goingCount: 1,
        maybeCount: 0,
        notGoingCount: 0,
        myAnswer: null,
        canAnswer: true,
        canEdit: false,
        canCancel: false,
        ...overrides,
    };
}

export function eventMessage(
    event: Partial<ChatEvent> = {},
    overrides: Partial<ChatMessage> = {},
): ChatMessage & { event: ChatEvent } {
    return { ...message({ kind: ChatMessageKind.EVENT, body: 'Hike', ...overrides }), event: chatEvent(event) };
}

/** A list Nino sent: milk still to buy, bread ticked by Giorgi. */
export function checklistMessage(
    checklist: Partial<ChatChecklist> = {},
    overrides: Partial<ChatMessage> = {},
): ChatMessage & { checklist: ChatChecklist } {
    return {
        ...message({ kind: ChatMessageKind.CHECKLIST, body: 'Shopping', ...overrides }),
        checklist: {
            items: [
                checklistItem({ text: 'Milk' }),
                checklistItem({ text: 'Bread', doneAt: '2026-12-23T08:00:00.000Z', doneByName: 'Giorgi' }),
            ],
            canChange: true,
            ...checklist,
        },
    };
}

export function personCard(overrides: Partial<ChatPersonCard> = {}): ChatPersonCard {
    return {
        userId: GIORGI,
        externalId: null,
        displayName: 'Giorgi Maisuradze',
        handle: 'giorgi',
        avatar: null,
        lastActiveAt: null,
        isErased: false,
        ...overrides,
    };
}

/** Giorgi, passed on by Nino. */
export function contactMessage(
    person: ChatPersonCard | null = personCard(),
    overrides: Partial<ChatMessage> = {},
): ChatMessage {
    return message({
        kind: ChatMessageKind.CONTACT,
        body: 'Giorgi Maisuradze',
        contact: { person },
        ...overrides,
    });
}

/** A voice note from Nino that I have not listened to. */
export function voiceMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
    const seq = overrides.seq ?? 1;

    return message({
        kind: ChatMessageKind.VOICE,
        body: null,
        attachments: [
            {
                id: uuid(),
                kind: ChatAttachmentKind.VOICE,
                url: `http://media.test/note-${seq}.m4a`,
                thumbnailUrl: null,
                fileName: 'voice.m4a',
                contentType: 'audio/mp4',
                sizeBytes: 24_000,
                width: null,
                height: null,
                durationMs: 8_000,
                waveform: [10, 60, 30],
            },
        ],
        voice: { isHeard: false },
        ...overrides,
    });
}

export function checklistItem(overrides: Partial<ChatChecklistItem> = {}): ChatChecklistItem {
    return {
        id: uuid(),
        text: 'Milk',
        doneAt: null,
        doneByName: null,
        addedByName: 'Nino Beridze',
        canRemove: false,
        ...overrides,
    };
}

export function reminder(overrides: Partial<ChatReminder> = {}): ChatReminder {
    const about = message({ body: 'Call the plumber' });

    return {
        messageId: about.id,
        conversationId: CONVERSATION,
        conversationTitle: 'Nino Beridze',
        seq: about.seq,
        senderName: 'Nino Beridze',
        senderIsErased: false,
        isOwn: false,
        kind: about.kind,
        excerpt: 'Call the plumber',
        sentAt: about.sentAt,
        remindAt: new Date(Date.now() + 3_600_000).toISOString(),
        isDue: false,
        ...overrides,
    };
}

export function inviteLink(overrides: Partial<ChatInviteLink> = {}): ChatInviteLink {
    return {
        id: uuid(),
        code: 'k7Qe2xk7Qe2xk7Qe',
        name: null,
        createdAt: '2026-12-01T10:00:00.000Z',
        expiresAt: null,
        maxUses: null,
        joinedCount: 0,
        waitingCount: 0,
        isUsable: true,
        ...overrides,
    };
}
