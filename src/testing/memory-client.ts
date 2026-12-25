import type { Nullable, UUID } from '@iveri/contracts';
import {
    ChatAttachmentKind,
    ChatConversationKind,
    ChatEventAnswer,
    ChatGroupAddPolicy,
    ChatMessageKind,
    ChatParticipantRole,
    ChatParticipantStatus,
    ChatPersonStatus,
    ChatRefusal,
    ChatScheduledMessageStatus,
} from '@iveri/contracts/chat';
import type {
    ChatAttachment,
    ChatConversation,
    ChatChecklistItem,
    ChatEvent,
    ChatEventAnswers,
    ChatEventEntry,
    ChatFolder,
    ChatFolders,
    ChatMessage,
    ChatProfile,
    ChatScheduledMessage,
    ChatStatusLine,
} from '@iveri/contracts/chat';

import type { ChatClient } from '../client/index.js';
import { applyMyAnswer, applyMyTick, doneCount, eventAnswerCount } from '../util/index.js';

import {
    chatEvent,
    checklistItem,
    checklistMessage,
    conversation,
    eventMessage,
    GIORGI,
    inviteLink,
    ME,
    message,
    NINO,
    ownMessage,
    participant,
    personCard,
    scheduledMessage,
} from './fixtures.js';

/** A labelled set of people and words, so the gallery can show the same screens in two languages. */
export interface GalleryCopy {
    nino: string;
    giorgi: string;
    me: string;
    group: string;
    /** What my own folders are called, enough of them that they do not fit in one row. */
    folders: string[];
    lines: string[];
    /** An event's title, place and note, then a second one's title. */
    event: string[];
    /** A shared list's name, then what is on it. */
    list: string[];
    /** The other person's status line. */
    status: string;
}

/** A drawn stand-in for a photograph, so the gallery makes no request to anybody. */
const scene = (width: number, height: number): string =>
    `data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#c9d6ea"/><circle cx="${width * 0.78}" cy="${height * 0.26}" r="${height * 0.1}" fill="#f6c76d"/><path d="M0 ${height * 0.78} L${width * 0.3} ${height * 0.42} L${width * 0.55} ${height * 0.7} L${width * 0.72} ${height * 0.5} L${width} ${height * 0.82} V${height} H0Z" fill="#1b2d72" opacity="0.85"/></svg>`,
    )}`;

const PHOTO = (seed: string, width: number, height: number): ChatAttachment => ({
    id: `00000000-0000-4000-9000-${String(seed.length).padStart(12, '0')}` as UUID,
    kind: ChatAttachmentKind.PHOTO,
    url: scene(width || 4, height || 3),
    thumbnailUrl: scene(width || 4, height || 3),
    fileName: `${seed}.jpg`,
    contentType: 'image/jpeg',
    sizeBytes: 480_000,
    width,
    height,
    durationMs: null,
    waveform: null,
});

/**
 * An in-memory `chat-api` for the gallery: a direct conversation, a group, a ride and a request, with
 * replies, reactions, a photo, a file, a voice note, a deletion, an edit and notices. Sending works, so
 * the composer can be driven; nothing leaves the page.
 */
export function createMemoryClient(copy: GalleryCopy, now: Date): ChatClient {
    const at = (minutesAgo: number): string => new Date(now.getTime() - minutesAgo * 60_000).toISOString();
    const DIRECT = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001' as UUID;
    const GROUP = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002' as UUID;
    const RIDE = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000003' as UUID;
    const REQUEST = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000004' as UUID;
    const INVITED = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000005' as UUID;
    const nino = { userId: NINO, displayName: copy.nino, avatar: null, isErased: false };
    const giorgi = { userId: GIORGI, displayName: copy.giorgi, avatar: null, isErased: false };
    const contact = personCard({ displayName: copy.giorgi, bio: copy.lines[1], lastActiveAt: at(20) });

    const directMessages: ChatMessage[] = [
        message({ seq: 1, conversationId: DIRECT, sender: nino, body: copy.lines[0], sentAt: at(60 * 26) }),
        ownMessage({ seq: 2, conversationId: DIRECT, body: copy.lines[1], sentAt: at(60 * 25.9) }),
        message({
            seq: 3,
            conversationId: DIRECT,
            sender: nino,
            body: copy.lines[2],
            sentAt: at(42),
            reactions: [{ emoji: '❤️', count: 1, isMine: true }],
        }),
        message({
            seq: 4,
            conversationId: DIRECT,
            sender: nino,
            kind: ChatMessageKind.PHOTO,
            body: null,
            attachments: [PHOTO('baasi-yard', 1200, 900)],
            sentAt: at(41),
        }),
        message({ seq: 5, conversationId: DIRECT, sender: nino, body: null, isDeleted: true, sentAt: at(40) }),
        ownMessage({
            seq: 6,
            conversationId: DIRECT,
            body: copy.lines[3],
            sentAt: at(12),
            editedAt: at(11),
            replyTo: {
                id: 'r' as UUID,
                seq: 3,
                senderName: copy.nino,
                senderIsErased: false,
                kind: ChatMessageKind.TEXT,
                excerpt: copy.lines[2],
                isDeleted: false,
            },
        }),
        message({
            seq: 7,
            conversationId: DIRECT,
            sender: nino,
            kind: ChatMessageKind.VOICE,
            voice: { isHeard: false },
            body: null,
            sentAt: at(6),
            attachments: [
                {
                    ...PHOTO('voice', 0, 0),
                    kind: ChatAttachmentKind.VOICE,
                    url: 'data:audio/webm;base64,',
                    thumbnailUrl: null,
                    width: null,
                    height: null,
                    durationMs: 14_000,
                    waveform: Array.from({ length: 48 }, (_, index) =>
                        Math.round(20 + 70 * Math.abs(Math.sin(index / 3.1))),
                    ),
                },
            ],
        }),
        message({
            seq: 8,
            conversationId: DIRECT,
            sender: nino,
            kind: ChatMessageKind.FILE,
            body: copy.lines[4],
            sentAt: at(5),
            attachments: [
                {
                    ...PHOTO('menu', 0, 0),
                    kind: ChatAttachmentKind.FILE,
                    fileName: 'menu-saturday.pdf',
                    contentType: 'application/pdf',
                    sizeBytes: 1_480_000,
                    thumbnailUrl: null,
                },
            ],
        }),
        checklistMessage(
            {
                items: copy.list.slice(1).map((text, index) =>
                    checklistItem({
                        text,
                        addedByName: index === 2 ? copy.me : copy.nino,
                        doneAt: index === 0 ? at(5) : null,
                        doneByName: index === 0 ? copy.me : null,
                        canRemove: index === 2,
                    }),
                ),
            },
            { seq: 9, conversationId: DIRECT, sender: nino, body: copy.list[0], sentAt: at(3) },
        ),
    ];

    const dinner = eventMessage(
        {
            place: copy.event[1],
            note: copy.event[2],
            goingCount: 2,
            maybeCount: 1,
            canEdit: true,
            canCancel: true,
        },
        { seq: 7, conversationId: GROUP, sender: nino, body: copy.event[0], sentAt: at(20) },
    );
    let statusLine: Nullable<ChatStatusLine> = null;
    const groupMessages: ChatMessage[] = [
        message({
            seq: 1,
            conversationId: GROUP,
            sender: null,
            kind: ChatMessageKind.SYSTEM,
            body: null,
            systemKey: 'chat.system.group-created',
            systemVariables: { actor: copy.nino },
            sentAt: at(300),
        }),
        message({
            seq: 2,
            conversationId: GROUP,
            sender: null,
            kind: ChatMessageKind.SYSTEM,
            body: null,
            systemKey: 'chat.system.member-added',
            systemVariables: { actor: copy.nino, name: copy.giorgi },
            sentAt: at(299),
        }),
        message({ seq: 3, conversationId: GROUP, sender: nino, body: copy.lines[5], sentAt: at(30) }),
        message({
            seq: 4,
            conversationId: GROUP,
            sender: giorgi,
            body: copy.lines[6],
            sentAt: at(28),
            reactions: [{ emoji: '👍', count: 2, isMine: false }],
        }),
        ownMessage({ seq: 5, conversationId: GROUP, body: copy.lines[7], sentAt: at(26) }),
        {
            ...eventMessage(
                { cancelledAt: at(20), goingCount: 1, canAnswer: false },
                { seq: 6, conversationId: GROUP, sender: giorgi, body: copy.event[3], sentAt: at(25) },
            ),
        },
        dinner,
        message({
            seq: 8,
            conversationId: GROUP,
            sender: giorgi,
            kind: ChatMessageKind.FILE,
            body: null,
            sentAt: at(4),
            attachments: [
                {
                    ...PHOTO('menu', 0, 0),
                    kind: ChatAttachmentKind.FILE,
                    fileName: 'menu-saturday-with-prices-2026.pdf',
                    contentType: 'application/pdf',
                    sizeBytes: 1_480_000,
                    thumbnailUrl: null,
                },
            ],
        }),
        message({
            seq: 9,
            conversationId: GROUP,
            sender: null,
            kind: ChatMessageKind.SYSTEM,
            body: null,
            systemKey: 'chat.system.event-reminder',
            systemVariables: { startsAt: dinner.event.startsAt },
            replyTo: {
                id: dinner.id,
                seq: dinner.seq,
                senderName: copy.nino,
                senderIsErased: false,
                kind: ChatMessageKind.EVENT,
                excerpt: copy.event[0],
                isDeleted: false,
            },
            sentAt: at(3),
        }),
    ];

    const rideMessages: ChatMessage[] = [
        message({
            seq: 1,
            conversationId: RIDE,
            sender: null,
            kind: ChatMessageKind.SYSTEM,
            body: null,
            systemKey: 'chat.system.taxi-driver-arriving',
            sentAt: at(9),
        }),
        message({ seq: 2, conversationId: RIDE, sender: giorgi, body: copy.lines[8], sentAt: at(8) }),
    ];

    const conversations: ChatConversation[] = [
        conversation({
            id: DIRECT,
            title: copy.nino,
            other: {
                userId: NINO,
                externalId: null,
                displayName: copy.nino,
                handle: 'nino',
                avatar: null,
                lastActiveAt: at(4),
                isErased: false,
                statusLine: { emoji: '🌴', text: copy.status, until: at(-60 * 24 * 5) },
            },
            participants: [
                participant({ userId: ME, displayName: copy.me, isMe: true }),
                participant({ displayName: copy.nino, lastReadSeq: 6, lastActiveAt: at(4) }),
            ],
            lastSeq: 8,
            myLastReadSeq: 6,
            unreadCount: 2,
            isPinned: true,
            lastMessage: {
                seq: 8,
                kind: ChatMessageKind.FILE,
                excerpt: copy.lines[4],
                systemKey: null,
                systemVariables: null,
                senderName: copy.nino,
                senderIsErased: false,
                isOwn: false,
                isDeleted: false,
                sentAt: at(5),
            },
        }),
        conversation({
            id: GROUP,
            kind: ChatConversationKind.GROUP,
            isGroup: true,
            title: copy.group,
            other: null,
            memberCount: 3,
            myRole: ChatParticipantRole.OWNER,
            inviteCode: 'k7Qe2x',
            participants: [
                participant({
                    userId: ME,
                    displayName: copy.me,
                    isMe: true,
                    role: ChatParticipantRole.OWNER,
                    lastReadSeq: 5,
                }),
                participant({
                    displayName: copy.nino,
                    lastReadSeq: 5,
                    role: ChatParticipantRole.ADMIN,
                    statusLine: { emoji: '🌴', text: copy.status, until: at(-60 * 24 * 5) },
                }),
                participant({ userId: GIORGI, displayName: copy.giorgi, handle: 'giorgi', lastReadSeq: 4 }),
            ],
            lastSeq: 9,
            myLastReadSeq: 9,
            mutedUntil: '9999-12-31T23:59:59.000Z',
            lastMessage: {
                seq: 9,
                kind: ChatMessageKind.SYSTEM,
                excerpt: null,
                systemKey: 'chat.system.event-reminder',
                systemVariables: { startsAt: dinner.event.startsAt },
                senderName: null,
                senderIsErased: false,
                isOwn: false,
                isDeleted: false,
                sentAt: at(3),
            },
        }),
        conversation({
            id: RIDE,
            kind: ChatConversationKind.CONTEXT,
            title: 'chat.title.taxi-ride',
            other: null,
            context: { product: 'taxi', type: 'ride', id: 'ride-1', link: null },
            participants: [
                participant({ userId: ME, displayName: copy.me, isMe: true, label: 'chat.label.passenger' }),
                participant({ userId: GIORGI, displayName: copy.giorgi, label: 'chat.label.driver', lastReadSeq: 2 }),
            ],
            lastSeq: 2,
            myLastReadSeq: 1,
            unreadCount: 1,
            lastMessage: {
                seq: 2,
                kind: ChatMessageKind.TEXT,
                excerpt: copy.lines[8],
                systemKey: null,
                systemVariables: null,
                senderName: copy.giorgi,
                senderIsErased: false,
                isOwn: false,
                isDeleted: false,
                sentAt: at(8),
            },
        }),
        conversation({
            id: REQUEST,
            title: 'Ana Kapanadze',
            other: {
                userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
                externalId: null,
                displayName: 'Ana Kapanadze',
                handle: 'ana.k',
                avatar: null,
                lastActiveAt: null,
                isErased: false,
            },
            isRequest: true,
            canSend: false,
            refusal: ChatRefusal.REQUEST_PENDING,
            lastSeq: 1,
            unreadCount: 1,
            lastMessage: {
                seq: 1,
                kind: ChatMessageKind.TEXT,
                excerpt: copy.lines[9],
                systemKey: null,
                systemVariables: null,
                senderName: 'Ana Kapanadze',
                senderIsErased: false,
                isOwn: false,
                isDeleted: false,
                sentAt: at(60 * 50),
            },
        }),
    ];

    conversations.push(
        conversation({
            id: INVITED,
            kind: ChatConversationKind.GROUP,
            isGroup: true,
            title: copy.group,
            other: null,
            memberCount: 3,
            isRequest: true,
            canSend: false,
            refusal: ChatRefusal.REQUEST_PENDING,
            participants: [
                participant({ userId: ME, displayName: copy.me, isMe: true, status: ChatParticipantStatus.REQUEST }),
                participant({ displayName: copy.nino, role: ChatParticipantRole.OWNER }),
                participant({ userId: GIORGI, displayName: copy.giorgi, handle: 'giorgi' }),
            ],
            lastSeq: 1,
            unreadCount: 1,
        }),
    );

    const folders = copy.folders.map((name, index) => ({
        id: `ffffffff-0000-4000-8000-${String(index).padStart(12, '0')}` as UUID,
        name,
        holds: new Set<UUID>([[GROUP], [DIRECT, GROUP], [], [RIDE], [GROUP]][index] ?? []),
    }));

    /** What waits to go out, per conversation: one waiting and one refused in the direct conversation. */
    const scheduled = new Map<UUID, ChatScheduledMessage[]>([
        [
            DIRECT,
            [
                scheduledMessage({
                    conversationId: DIRECT,
                    body: copy.lines[7],
                    sendAt: at(90),
                    status: ChatScheduledMessageStatus.FAILED,
                    refusal: ChatRefusal.ADMINS_ONLY,
                    failedAt: at(90),
                }),
                scheduledMessage({ conversationId: DIRECT, body: copy.lines[6], sendAt: at(-60 * 21) }),
            ],
        ],
        [GROUP, [scheduledMessage({ conversationId: GROUP, body: copy.lines[5], sendAt: at(-60 * 70) })]],
    ]);
    const withCounts = (entry: ChatConversation): ChatConversation => {
        const mine = scheduled.get(entry.id) ?? [];
        const failedCount = mine.filter((message) => message.status === ChatScheduledMessageStatus.FAILED).length;

        return {
            ...entry,
            scheduled: { failedCount, waitingCount: mine.length - failedCount },
            folderIds: folders.filter((folder) => folder.holds.has(entry.id)).map((folder) => folder.id),
        };
    };
    const shownIn = (holds?: ReadonlySet<UUID>): ChatConversation[] =>
        conversations.filter((entry) => !entry.isRequest && !entry.isArchived && holds?.has(entry.id) !== false);
    const unreadIn = (entries: ChatConversation[]): number =>
        entries.reduce((total, entry) => total + (entry.mutedUntil === null ? entry.unreadCount : 0), 0);
    const presentFolder = ({ id, name, holds }: (typeof folders)[number]): ChatFolder => ({
        id,
        name,
        conversationCount: shownIn(holds).length,
        unreadCount: unreadIn(shownIn(holds)),
        hasMarkedUnread: false,
    });
    const allFolders = (): ChatFolders => ({
        folders: folders.map(presentFolder),
        unreadCount: unreadIn(shownIn()),
        hasMarkedUnread: false,
    });
    const folderOf = (id: UUID): (typeof folders)[number] => {
        const folder = folders.find((entry) => entry.id === id);
        if (folder === undefined) throw new Error('No such folder');

        return folder;
    };
    const changeScheduled = (
        id: UUID,
        change: (message: ChatScheduledMessage) => ChatScheduledMessage | null,
    ): ChatScheduledMessage => {
        for (const [conversationId, messages] of scheduled) {
            const found = messages.find((message) => message.id === id);
            if (found === undefined) continue;
            const next = change(found);
            scheduled.set(
                conversationId,
                messages.flatMap((message) => (message.id === id ? (next === null ? [] : [next]) : [message])),
            );

            return next ?? found;
        }
        throw new Error('No such scheduled message');
    };

    const store = new Map<UUID, ChatMessage[]>([
        [DIRECT, directMessages],
        [GROUP, groupMessages],
        [RIDE, rideMessages],
        [INVITED, [message({ seq: 1, conversationId: INVITED, sender: nino, body: copy.lines[5], sentAt: at(55) })]],
        [REQUEST, [message({ seq: 1, conversationId: REQUEST, body: copy.lines[9], sentAt: at(60 * 50) })]],
    ]);
    const find = (id: UUID): ChatConversation => conversations.find((entry) => entry.id === id) ?? conversations[0];
    const ok = <T>(value: T): Promise<T> => Promise.resolve(structuredClone(value));

    const profile = (): Promise<ChatProfile> =>
        ok({
            userId: ME,
            externalId: null,
            isNetwork: true,
            hasProfile: true,
            handle: 'me',
            displayName: copy.me,
            bio: null,
            avatar: null,
            status: ChatPersonStatus.ACTIVE,
            sanctionReasonKey: null,
            suspendedUntil: null,
            settings: { showLastActive: true, sendReadReceipts: true, groupAdds: ChatGroupAddPolicy.EVERYONE },
            inviteCode: 'me-123',
            statusLine,
        });
    const eventsOf = (id: Nullable<UUID>): ChatEventEntry[] =>
        [...store.values()].flat().flatMap((entry) =>
            entry.event === null || entry.event === undefined || (id !== null && entry.conversationId !== id)
                ? []
                : [
                      {
                          conversationId: entry.conversationId,
                          conversation: find(entry.conversationId),
                          messageId: entry.id,
                          seq: entry.seq,
                          title: entry.body ?? '',
                          event: entry.event,
                      },
                  ],
        );
    let inviteLinks = [
        inviteLink({ joinedCount: 3 }),
        inviteLink({ code: 'p2Xm9ap2Xm9ap2Xm', name: copy.event[0], maxUses: 10, joinedCount: 4, waitingCount: 1 }),
    ];
    const changeMessage = (id: UUID, change: (message: ChatMessage) => Partial<ChatMessage>): Promise<ChatMessage> => {
        for (const [conversationId, messages] of store) {
            const found = messages.find((entry) => entry.id === id);
            if (found === undefined) continue;
            const next = { ...found, ...change(found) };
            store.set(
                conversationId,
                messages.map((entry) => (entry.id === id ? next : entry)),
            );

            return ok(next);
        }
        throw new Error('No such message');
    };
    const changeEvent = (
        id: UUID,
        change: (message: ChatMessage & { event: ChatEvent }) => Partial<ChatMessage>,
    ): Promise<ChatMessage> =>
        changeMessage(id, (found) => {
            if (found.event === undefined || found.event === null) throw new Error('No such event');

            return change({ ...found, event: found.event });
        });
    const changeItems = (id: UUID, change: (items: ChatChecklistItem[]) => ChatChecklistItem[]): Promise<ChatMessage> =>
        changeMessage(id, ({ checklist }) => {
            if (checklist === undefined || checklist === null) throw new Error('No such list');

            return { checklist: { ...checklist, items: change(checklist.items) } };
        });
    const tick = (id: UUID, itemId: UUID, isDone: boolean): Promise<ChatMessage> =>
        changeMessage(id, ({ checklist }) => {
            if (checklist === undefined || checklist === null) throw new Error('No such list');

            return { checklist: applyMyTick(checklist, { itemId, isDone, name: copy.me, now: new Date() }) };
        });

    return {
        getAccessToken: () => ok('gallery'),
        refreshAccessToken: () => ok(true),
        createRealtimeTicket: () =>
            ok({ ticket: 'gallery-ticket', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }),
        getProfile: profile,
        listConversations: ({ folder, folderId }) =>
            ok({
                conversations: conversations
                    .filter((entry) =>
                        folder === 'requests' ? entry.isRequest : !entry.isRequest && !entry.isArchived,
                    )
                    .filter(
                        (entry) =>
                            folderId === undefined || folderId === null || folderOf(folderId).holds.has(entry.id),
                    )
                    .map(withCounts),
                nextCursor: null,
            }),
        getConversation: (id) => ok(withCounts(find(id))),
        listSharedMedia: (id, { kind }) =>
            ok({
                nextCursor: null,
                items: (store.get(id) ?? [])
                    .flatMap((entry) =>
                        entry.attachments.map((attachment) => ({
                            attachment,
                            messageId: entry.id,
                            seq: entry.seq,
                            senderName: entry.sender?.displayName ?? '',
                            senderIsErased: false,
                            isOwn: entry.isOwn,
                            sentAt: entry.sentAt,
                        })),
                    )
                    .filter((item) => kind === undefined || item.attachment.kind === kind)
                    .reverse(),
            }),
        listFolders: () => ok(allFolders()),
        createFolder: ({ name, conversationId }) => {
            const made = { id: crypto.randomUUID(), name, holds: new Set(conversationId ? [conversationId] : []) };
            folders.push(made);

            return ok(presentFolder(made));
        },
        renameFolder: (id, { name }) => {
            folderOf(id).name = name;

            return ok(presentFolder(folderOf(id)));
        },
        orderFolders: ({ folderIds }) => {
            folders.sort((a, b) => folderIds.indexOf(a.id) - folderIds.indexOf(b.id));

            return ok(allFolders());
        },
        deleteFolder: (id) => {
            folders.splice(folders.indexOf(folderOf(id)), 1);

            return ok(undefined);
        },
        addToFolder: (id, conversationId) => {
            folderOf(id).holds.add(conversationId);

            return ok(undefined);
        },
        removeFromFolder: (id, conversationId) => {
            folderOf(id).holds.delete(conversationId);

            return ok(undefined);
        },
        listScheduledMessages: (id) => ok({ messages: scheduled.get(id) ?? [] }),
        scheduleMessage: (id, body) => {
            const added = scheduledMessage({
                conversationId: id,
                clientMessageId: body.clientMessageId,
                body: body.body,
                sendAt: body.sendAt,
            });
            scheduled.set(id, [...(scheduled.get(id) ?? []), added]);

            return ok(added);
        },
        updateScheduledMessage: (id, body) =>
            ok(
                changeScheduled(id, (entry) => ({
                    ...entry,
                    body: body.body ?? entry.body,
                    sendAt: body.sendAt ?? entry.sendAt,
                    status: ChatScheduledMessageStatus.SCHEDULED,
                    refusal: null,
                    failedAt: null,
                })),
            ),
        cancelScheduledMessage: (id) => {
            changeScheduled(id, () => null);

            return ok(undefined);
        },
        sendScheduledNow: (id) => {
            const entry = changeScheduled(id, () => null);
            const all = store.get(entry.conversationId) ?? [];
            const sent = ownMessage({
                conversationId: entry.conversationId,
                seq: (all.at(-1)?.seq ?? 0) + 1,
                body: entry.body,
                sentAt: new Date().toISOString(),
            });
            all.push(sent);

            return ok(sent);
        },
        listInviteLinks: () => ok(inviteLinks),
        createInviteLink: (_id, body) => {
            const made = inviteLink({
                code: `new-${String(inviteLinks.length + 1).padStart(12, '0')}`,
                name: body.name === '' ? null : (body.name ?? null),
                maxUses: body.maxUses ?? null,
                createdAt: new Date().toISOString(),
                expiresAt:
                    typeof body.expiresInHours === 'number'
                        ? new Date(Date.now() + body.expiresInHours * 3_600_000).toISOString()
                        : null,
            });
            inviteLinks = [...inviteLinks, made];

            return ok(made);
        },
        closeInviteLink: (_id, linkId) => {
            inviteLinks = inviteLinks.filter((link) => link.id !== linkId);

            return ok(undefined);
        },
        listMessages: (id, params) => {
            const all = store.get(id) ?? [];
            const after = params.afterSeq;

            return ok({
                messages: after === undefined ? all : all.filter((entry) => entry.seq > after),
                hasOlder: false,
                lastSeq: all.at(-1)?.seq ?? 0,
            });
        },
        sendMessage: (id, body) => {
            const all = store.get(id) ?? [];
            const sent = ownMessage({
                conversationId: id,
                seq: (all.at(-1)?.seq ?? 0) + 1,
                body: body.checklist?.title ?? body.event?.title ?? body.body ?? null,
                clientMessageId: body.clientMessageId,
                sentAt: new Date().toISOString(),
                ...(body.checklist === undefined
                    ? {}
                    : {
                          kind: ChatMessageKind.CHECKLIST,
                          checklist: {
                              canChange: true,
                              items: body.checklist.items.map((text) =>
                                  checklistItem({ text, addedByName: copy.me, canRemove: true }),
                              ),
                          },
                      }),
                ...(body.contactUserId === undefined
                    ? {}
                    : { kind: ChatMessageKind.CONTACT, body: copy.giorgi, contact: { person: contact } }),
                ...(body.event === undefined
                    ? {}
                    : {
                          kind: ChatMessageKind.EVENT,
                          event: chatEvent({
                              startsAt: body.event.startsAt,
                              place: body.event.place ?? null,
                              note: body.event.note ?? null,
                              remindMinutesBefore: body.event.remindMinutesBefore ?? null,
                              canEdit: true,
                              canCancel: true,
                          }),
                      }),
            });
            all.push(sent);

            return new Promise((resolve) => setTimeout(() => resolve(structuredClone(sent)), 400));
        },
        listEvents: (id) => ok({ events: eventsOf(id) }),
        listMyEvents: () => ok({ events: eventsOf(null).filter((entry) => entry.event.cancelledAt === null) }),
        answerEvent: (id, { answer }) => changeEvent(id, ({ event }) => ({ event: applyMyAnswer(event, answer) })),
        cancelEvent: (id) =>
            changeEvent(id, ({ event }) => ({ event: { ...event, cancelledAt: new Date().toISOString() } })),
        updateEvent: (id, { title, ...changes }) =>
            changeEvent(id, ({ event, body }) => ({ body: title ?? body, event: { ...event, ...changes } })),
        listEventAnswers: (id) => {
            const event = [...store.values()].flat().find((entry) => entry.id === id)?.event;
            const people = [nino, giorgi, { userId: ME, displayName: copy.me, avatar: null }];
            const who = (answer: ChatEventAnswer): ChatEventAnswers['going'] =>
                people
                    .slice(0, event === null || event === undefined ? 0 : eventAnswerCount(event, answer))
                    .map((person) => ({
                        userId: person.userId,
                        displayName: person.displayName,
                        avatar: null,
                        isMe: person.userId === ME,
                    }));

            return ok({
                going: who(ChatEventAnswer.GOING),
                maybe: who(ChatEventAnswer.MAYBE),
                notGoing: who(ChatEventAnswer.NOT_GOING),
            });
        },
        listChecklists: (id) =>
            ok({
                checklists: (store.get(id) ?? [])
                    .flatMap(({ checklist, ...entry }) =>
                        checklist === undefined || checklist === null
                            ? []
                            : [
                                  {
                                      messageId: entry.id,
                                      seq: entry.seq,
                                      title: entry.body ?? '',
                                      itemCount: checklist.items.length,
                                      doneCount: doneCount(checklist),
                                      senderName: entry.sender?.displayName ?? null,
                                      sentAt: entry.sentAt,
                                  },
                              ],
                    )
                    .reverse(),
            }),
        addChecklistItems: (id, { items }) =>
            changeItems(id, (current) => [
                ...current,
                ...items.map((item) => checklistItem({ ...item, addedByName: copy.me, canRemove: true })),
            ]),
        tickChecklistItem: (id, itemId) => tick(id, itemId, true),
        untickChecklistItem: (id, itemId) => tick(id, itemId, false),
        removeChecklistItem: (id, itemId) => changeItems(id, (current) => current.filter((item) => item.id !== itemId)),
        hearVoiceNote: (id) =>
            changeMessage(id, ({ voice }) =>
                voice === undefined || voice === null ? {} : { voice: { ...voice, isHeard: true } },
            ),
        listCommonGroups: () =>
            ok({
                groups: conversations
                    .filter((held) => held.kind === ChatConversationKind.GROUP)
                    .map((held) => ({
                        conversationId: held.id,
                        title: held.title,
                        avatar: held.avatar,
                        memberCount: held.memberCount,
                    })),
            }),
        getPerson: () => ok(contact),
        setReminder: (id, { remindAt }) => changeMessage(id, () => ({ remindAt })),
        removeReminder: (id) => changeMessage(id, () => ({ remindAt: null })),
        listReminders: () =>
            ok({
                reminders: [...store.values()]
                    .flat()
                    .flatMap((entry) =>
                        entry.remindAt === undefined || entry.remindAt === null
                            ? []
                            : [
                                  {
                                      conversationId: entry.conversationId,
                                      conversationTitle: find(entry.conversationId).title,
                                      messageId: entry.id,
                                      seq: entry.seq,
                                      senderName: entry.sender?.displayName ?? null,
                                      senderIsErased: false,
                                      isOwn: entry.isOwn,
                                      kind: entry.kind,
                                      excerpt: entry.body,
                                      sentAt: entry.sentAt,
                                      remindAt: entry.remindAt,
                                      isDue: new Date(entry.remindAt).getTime() <= Date.now(),
                                  },
                              ],
                    )
                    .sort((a, b) => a.remindAt.localeCompare(b.remindAt)),
            }),
        setStatusLine: ({ emoji = null, text = null, until = null }) => {
            statusLine = { emoji, text, until };

            return profile();
        },
        clearStatusLine: () => {
            statusLine = null;

            return profile();
        },
        markRead: () => ok(undefined),
        typing: () => ok({ accepted: true }),
        searchMessages: () => ok([]),
        searchPeople: () => ok([contact]),
        listContacts: () => ok([{ person: contact, addedAt: now.toISOString() }]),
        listBlocks: () => ok([]),
    } as Partial<ChatClient> as ChatClient;
}
