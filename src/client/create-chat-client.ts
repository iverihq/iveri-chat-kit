import type { Maybe } from '@iveri/contracts';
import type { ChatAttachment, ChatTypingRequest, UploadChatAttachmentFields } from '@iveri/contracts/chat';

import { ChatApiError } from './chat-api-error.js';
import type {
    ChatClient,
    ChatClientOptions,
    ChatRequestOptions,
    ChatUploadFile,
    ChatUploadOptions,
} from './chat-client.type.js';
import { ChatReachability, isServedStatus } from './chat-reachability.js';

type QueryValue = Maybe<string | number>;

/**
 * The header a cookie BFF requires on every unsafe request (`BFF_CSRF_HEADER` in `@iveri/nest-sdk/bff`). A page on
 * another origin cannot add it without a CORS preflight the BFF refuses, and a form cannot add it at all. Sent on
 * every request in cookie mode, safe ones included, so nothing has to decide which is which.
 */
export const CHAT_BFF_CSRF_HEADER = 'X-Iveri-Csrf';

interface RequestInit {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    path: string;
    query?: Record<string, QueryValue>;
    body?: unknown;
    signal?: AbortSignal;
}

const encode = encodeURIComponent;

/** Joins a base and a path without doubling or dropping the slash between them. */
function joinUrl(baseUrl: string, path: string, query?: Record<string, QueryValue>): string {
    const url = `${baseUrl.replace(/\/+$/u, '')}${path}`;
    const params = new URLSearchParams();

    for (const [name, value] of Object.entries(query ?? {})) {
        if (value === null || value === undefined || value === '') continue;
        params.set(name, String(value));
    }

    const search = params.toString();

    return search.length > 0 ? `${url}?${search}` : url;
}

async function readBody(response: Response): Promise<unknown> {
    if (response.status === 204) return undefined;
    const text = await response.text();
    if (text.length === 0) return undefined;

    try {
        return JSON.parse(text) as unknown;
    } catch {
        return text;
    }
}

/** True for an abort, without naming `DOMException`, which React Native's runtime may not define. */
export function isAbortError(error: unknown): boolean {
    return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';
}

function abortError(): Error {
    const error = new Error('The request was cancelled');
    error.name = 'AbortError';

    return error;
}

function isUriFile(file: ChatUploadFile): file is { uri: string; name: string; type: string } {
    return typeof (file as { uri?: unknown }).uri === 'string';
}

function fileName(file: ChatUploadFile): string {
    if (isUriFile(file)) return file.name;

    return typeof File !== 'undefined' && file instanceof File ? file.name : 'upload';
}

/**
 * The typed HTTP client for every person route in `chat-api`.
 *
 * - **Bearer mode (the default): the token is read per request**, so a session refreshed elsewhere in the
 *   app is what the next request presents, and **a 401 is retried exactly once**, after `onUnauthorized`
 *   has run. Twice would turn a revoked session into a loop; never would make every expired token a
 *   visible failure.
 * - **Cookie mode sends the BFF's cookie and CSRF header, never a token, and never retries a 401**: the
 *   BFF refreshed already, so a 401 is the end of the session and `onSessionEnded` is told.
 * - **Success bodies are bare**, as across the fleet; a failure is a `ChatApiError` carrying the
 *   status and `details.reason` read as a `ChatRefusal`.
 */
export function createChatClient(options: ChatClientOptions): ChatClient {
    const fetchImpl =
        options.fetch ??
        ((input: RequestInfo | URL, init?: globalThis.RequestInit): Promise<Response> => fetch(input, init));
    const createXhr = options.createXhr ?? ((): XMLHttpRequest => new XMLHttpRequest());

    const isCookie = options.transport === 'cookie';
    const reachability = new ChatReachability();

    const getAccessToken = async (): Promise<Maybe<string>> =>
        options.transport === 'cookie' ? null : options.getAccessToken();

    const refreshAccessToken = async (): Promise<boolean> => {
        // The BFF refreshes the session itself on its next upstream call; there is nothing to do here.
        if (options.transport === 'cookie') return true;
        if (!options.onUnauthorized) return false;
        try {
            const outcome = await options.onUnauthorized();

            return outcome !== false;
        } catch {
            return false;
        }
    };

    /** Cookie mode only: the BFF answered 401, so the session is over. Never throws into the caller. */
    const endSession = (): void => {
        if (options.transport !== 'cookie') return;
        try {
            void options.onSessionEnded?.();
        } catch {
            // The app's handler failing must not hide the 401 the caller is about to receive.
        }
    };

    /** What every request carries besides its body: a token in bearer mode, the CSRF header in cookie mode. */
    const credentialHeaders = async (): Promise<Record<string, string>> => {
        if (isCookie) return { [CHAT_BFF_CSRF_HEADER]: '1' };
        const token = await getAccessToken();

        return typeof token === 'string' && token.length > 0 ? { Authorization: `Bearer ${token}` } : {};
    };

    const send = async (init: RequestInit): Promise<Response> => {
        const headers: Record<string, string> = { Accept: 'application/json', ...(await credentialHeaders()) };
        if (init.body !== undefined) headers['Content-Type'] = 'application/json';

        try {
            const response = await fetchImpl(joinUrl(options.baseUrl, init.path, init.query), {
                method: init.method,
                headers,
                body: init.body === undefined ? undefined : JSON.stringify(init.body),
                signal: init.signal,
                // Only in cookie mode: a bearer client must not start sending whatever cookies the API's site holds.
                ...(isCookie ? { credentials: 'include' as const } : {}),
            });
            reachability.report(isServedStatus(response.status));

            return response;
        } catch (error: unknown) {
            // An abort is the caller's own decision and must stay an `AbortError`, which TanStack
            // Query recognises; only a genuine network failure becomes a status-0 `ChatApiError`.
            if (isAbortError(error)) throw error;
            reachability.report(false);
            throw ChatApiError.network(error);
        }
    };

    const request = async <T>(init: RequestInit): Promise<T> => {
        let response = await send(init);

        if (response.status === 401 && isCookie) {
            endSession();
        } else if (response.status === 401 && (await refreshAccessToken())) {
            response = await send(init);
        }

        const body = await readBody(response);
        if (!response.ok) throw ChatApiError.fromResponse(response.status, body);

        return body as T;
    };

    const get = <T>(path: string, query?: Record<string, QueryValue>, opts?: ChatRequestOptions): Promise<T> =>
        request<T>({ method: 'GET', path, query, signal: opts?.signal });

    const uploadOnce = async (
        file: ChatUploadFile,
        fields: UploadChatAttachmentFields,
        opts: ChatUploadOptions | undefined,
    ): Promise<{ status: number; body: unknown }> => {
        const credentials = await credentialHeaders();
        const form = new FormData();
        form.append('kind', fields.kind);
        if (fields.durationMs !== undefined) form.append('durationMs', String(fields.durationMs));
        if (fields.waveform !== undefined) form.append('waveform', fields.waveform);
        if (isUriFile(file)) {
            // React Native's `FormData` reads `{ uri, name, type }` from disk; the DOM typing does not
            // know that shape, which is the only reason for the cast.
            form.append('file', file as unknown as Blob, file.name);
        } else {
            form.append('file', file, fileName(file));
        }

        return new Promise((resolve, reject) => {
            const xhr = createXhr();
            xhr.open('POST', joinUrl(options.baseUrl, '/attachments'));
            xhr.setRequestHeader('Accept', 'application/json');
            for (const [name, value] of Object.entries(credentials)) xhr.setRequestHeader(name, value);
            if (isCookie) xhr.withCredentials = true;

            xhr.upload.onprogress = (event: ProgressEvent): void => {
                if (event.lengthComputable && event.total > 0) opts?.onProgress?.(event.loaded / event.total);
            };
            xhr.onload = (): void => {
                let body: unknown;
                try {
                    body = xhr.responseText.length > 0 ? (JSON.parse(xhr.responseText) as unknown) : undefined;
                } catch {
                    body = xhr.responseText;
                }
                resolve({ status: xhr.status, body });
            };
            xhr.onerror = (): void => {
                reject(ChatApiError.network(new Error('The upload did not reach chat-api')));
            };
            xhr.onabort = (): void => {
                reject(abortError());
            };
            opts?.signal?.addEventListener('abort', () => {
                xhr.abort();
            });
            xhr.send(form);
        });
    };

    return {
        transport: isCookie ? 'cookie' : 'bearer',
        reachability,
        getAccessToken,
        refreshAccessToken,
        createRealtimeTicket: () => request({ method: 'POST', path: '/realtime/ticket' }),

        getProfile: (opts) => get('/me', undefined, opts),
        createProfile: (body) => request({ method: 'POST', path: '/me/profile', body }),
        updateProfile: (body) => request({ method: 'PATCH', path: '/me', body }),
        resetInviteCode: () => request({ method: 'POST', path: '/me/invite-code/reset' }),
        registerDevice: (body) => request({ method: 'PUT', path: '/me/devices', body }),
        removeDevice: (installationId) => request({ method: 'DELETE', path: `/me/devices/${encode(installationId)}` }),

        searchPeople: (query, opts) => get('/people/search', { q: query }, opts),
        getPerson: (userId, opts) => get(`/people/${encode(userId)}`, undefined, opts),
        listCommonGroups: (userId, opts) => get(`/people/${encode(userId)}/common-groups`, undefined, opts),
        listContacts: (opts) => get('/contacts', undefined, opts),
        addContact: (body) => request({ method: 'POST', path: '/contacts', body }),
        removeContact: (userId) => request({ method: 'DELETE', path: `/contacts/${encode(userId)}` }),
        nameContact: (userId, body) => request({ method: 'PUT', path: `/contacts/${encode(userId)}/name`, body }),
        listBlocks: (opts) => get('/blocks', undefined, opts),
        block: (userId) => request({ method: 'PUT', path: `/blocks/${encode(userId)}` }),
        unblock: (userId) => request({ method: 'DELETE', path: `/blocks/${encode(userId)}` }),
        getInvitation: (code, opts) => get(`/invitations/${encode(code)}`, undefined, opts),
        acceptInvitation: (code) => request({ method: 'POST', path: `/invitations/${encode(code)}/accept` }),
        withdrawInvitation: (code) => request({ method: 'DELETE', path: `/invitations/${encode(code)}/accept` }),

        listConversations: (params, opts) =>
            get(
                '/conversations',
                {
                    folder: params.folder,
                    folderId: params.folderId,
                    cursor: params.cursor,
                    product: params.product,
                    limit: params.limit,
                },
                opts,
            ),
        listFolders: (opts) => get('/me/folders', undefined, opts),
        createFolder: (body) => request({ method: 'POST', path: '/me/folders', body }),
        renameFolder: (folderId, body) => request({ method: 'PATCH', path: `/me/folders/${encode(folderId)}`, body }),
        orderFolders: (body) => request({ method: 'PUT', path: '/me/folders/order', body }),
        deleteFolder: (folderId) => request({ method: 'DELETE', path: `/me/folders/${encode(folderId)}` }),
        addToFolder: (folderId, id) =>
            request({ method: 'PUT', path: `/me/folders/${encode(folderId)}/conversations/${encode(id)}` }),
        removeFromFolder: (folderId, id) =>
            request({ method: 'DELETE', path: `/me/folders/${encode(folderId)}/conversations/${encode(id)}` }),
        getConversationByContext: (context, opts) =>
            get('/conversations/by-context', { product: context.product, type: context.type, id: context.id }, opts),
        getConversation: (id, opts) => get(`/conversations/${encode(id)}`, undefined, opts),
        startDirect: (body) => request({ method: 'POST', path: '/conversations/direct', body }),
        openNotes: () => request({ method: 'POST', path: '/conversations/self' }),
        createGroup: (body) => request({ method: 'POST', path: '/conversations/group', body }),
        updateGroup: (id, body) => request({ method: 'PATCH', path: `/conversations/${encode(id)}`, body }),
        addMembers: (id, body) => request({ method: 'POST', path: `/conversations/${encode(id)}/members`, body }),
        updateMember: (id, userId, body) =>
            request({ method: 'PATCH', path: `/conversations/${encode(id)}/members/${encode(userId)}`, body }),
        removeMember: (id, userId) =>
            request({ method: 'DELETE', path: `/conversations/${encode(id)}/members/${encode(userId)}` }),
        leave: (id) => request({ method: 'POST', path: `/conversations/${encode(id)}/leave` }),
        resetGroupInvite: (id) => request({ method: 'POST', path: `/conversations/${encode(id)}/invite-code/reset` }),
        listInviteLinks: (id, opts) => get(`/conversations/${encode(id)}/invite-links`, {}, opts),
        createInviteLink: (id, body) =>
            request({ method: 'POST', path: `/conversations/${encode(id)}/invite-links`, body }),
        closeInviteLink: (id, linkId) =>
            request({ method: 'DELETE', path: `/conversations/${encode(id)}/invite-links/${encode(linkId)}` }),
        listJoinRequests: (id, opts) => get(`/conversations/${encode(id)}/join-requests`, {}, opts),
        approveJoinRequest: (id, userId) =>
            request({ method: 'POST', path: `/conversations/${encode(id)}/join-requests/${encode(userId)}/approve` }),
        declineJoinRequest: (id, userId) =>
            request({ method: 'DELETE', path: `/conversations/${encode(id)}/join-requests/${encode(userId)}` }),
        updateMySettings: (id, body) => request({ method: 'PATCH', path: `/conversations/${encode(id)}/me`, body }),
        accept: (id) => request({ method: 'POST', path: `/conversations/${encode(id)}/accept` }),
        markRead: (id, body) => request({ method: 'POST', path: `/conversations/${encode(id)}/read`, body }),
        typing: (id, isTyping = true) =>
            request({
                method: 'POST',
                path: `/conversations/${encode(id)}/typing`,
                ...(isTyping ? {} : { body: { isTyping: false } satisfies ChatTypingRequest }),
            }),
        deleteConversation: (id) => request({ method: 'DELETE', path: `/conversations/${encode(id)}` }),

        listMessages: (id, params, opts) =>
            get(
                `/conversations/${encode(id)}/messages`,
                { beforeSeq: params.beforeSeq, afterSeq: params.afterSeq, limit: params.limit },
                opts,
            ),
        sendMessage: (id, body) => request({ method: 'POST', path: `/conversations/${encode(id)}/messages`, body }),
        editMessage: (messageId, body) => request({ method: 'PATCH', path: `/messages/${encode(messageId)}`, body }),
        deleteMessage: (messageId, scope) =>
            request({ method: 'DELETE', path: `/messages/${encode(messageId)}`, query: { for: scope } }),
        react: (messageId, body) => request({ method: 'PUT', path: `/messages/${encode(messageId)}/reactions`, body }),
        unreact: (messageId) => request({ method: 'DELETE', path: `/messages/${encode(messageId)}/reactions` }),
        messageReactors: (messageId, opts) => get(`/messages/${encode(messageId)}/reactions`, {}, opts),
        starMessage: (messageId) => request({ method: 'PUT', path: `/messages/${encode(messageId)}/star` }),
        unstarMessage: (messageId) => request({ method: 'DELETE', path: `/messages/${encode(messageId)}/star` }),
        listMentionedMessages: (query, opts) =>
            get(
                '/me/mentions',
                {
                    product: query.product,
                    conversationId: query.conversationId,
                    cursor: query.cursor,
                    limit: query.limit,
                },
                opts,
            ),
        listStarredMessages: (query, opts) =>
            get('/me/starred', { product: query.product, cursor: query.cursor, limit: query.limit }, opts),
        listSharedMedia: (id, query, opts) =>
            get(
                `/conversations/${encode(id)}/media`,
                { kind: query.kind, cursor: query.cursor, limit: query.limit },
                opts,
            ),
        listScheduledMessages: (id, opts) => get(`/conversations/${encode(id)}/scheduled-messages`, undefined, opts),
        scheduleMessage: (id, body) =>
            request({ method: 'POST', path: `/conversations/${encode(id)}/scheduled-messages`, body }),
        updateScheduledMessage: (scheduledMessageId, body) =>
            request({ method: 'PATCH', path: `/scheduled-messages/${encode(scheduledMessageId)}`, body }),
        cancelScheduledMessage: (scheduledMessageId) =>
            request({ method: 'DELETE', path: `/scheduled-messages/${encode(scheduledMessageId)}` }),
        sendScheduledNow: (scheduledMessageId) =>
            request({ method: 'POST', path: `/scheduled-messages/${encode(scheduledMessageId)}/send` }),
        pinMessage: (messageId) => request({ method: 'PUT', path: `/messages/${encode(messageId)}/pin` }),
        unpinMessage: (messageId) => request({ method: 'DELETE', path: `/messages/${encode(messageId)}/pin` }),
        forwardMessage: (messageId, body) =>
            request({ method: 'POST', path: `/messages/${encode(messageId)}/forward`, body }),
        forwardMessages: (conversationId, body) =>
            request({ method: 'POST', path: `/conversations/${encode(conversationId)}/forwarded-messages`, body }),
        deleteMessages: (conversationId, body) =>
            request({ method: 'POST', path: `/conversations/${encode(conversationId)}/messages/delete`, body }),
        hearVoiceNote: (messageId) => request({ method: 'PUT', path: `/messages/${encode(messageId)}/heard` }),
        votePoll: (messageId, body) =>
            request({ method: 'PUT', path: `/messages/${encode(messageId)}/poll/vote`, body }),
        closePoll: (messageId) => request({ method: 'POST', path: `/messages/${encode(messageId)}/poll/close` }),
        pollVoters: (messageId, opts) => get(`/messages/${encode(messageId)}/poll/voters`, {}, opts),
        updateEvent: (messageId, body) =>
            request({ method: 'PATCH', path: `/messages/${encode(messageId)}/event`, body }),
        cancelEvent: (messageId) => request({ method: 'POST', path: `/messages/${encode(messageId)}/event/cancel` }),
        answerEvent: (messageId, body) =>
            request({ method: 'PUT', path: `/messages/${encode(messageId)}/event/answer`, body }),
        listEventAnswers: (messageId, opts) => get(`/messages/${encode(messageId)}/event/answers`, {}, opts),
        listEvents: (id, opts) => get(`/conversations/${encode(id)}/events`, {}, opts),
        listMyEvents: (opts) => get('/me/events', {}, opts),
        addChecklistItems: (messageId, body) =>
            request({ method: 'POST', path: `/messages/${encode(messageId)}/checklist/items`, body }),
        tickChecklistItem: (messageId, itemId) =>
            request({ method: 'PUT', path: `/messages/${encode(messageId)}/checklist/items/${encode(itemId)}/done` }),
        untickChecklistItem: (messageId, itemId) =>
            request({
                method: 'DELETE',
                path: `/messages/${encode(messageId)}/checklist/items/${encode(itemId)}/done`,
            }),
        removeChecklistItem: (messageId, itemId) =>
            request({ method: 'DELETE', path: `/messages/${encode(messageId)}/checklist/items/${encode(itemId)}` }),
        listChecklists: (id, opts) => get(`/conversations/${encode(id)}/checklists`, {}, opts),
        setReminder: (messageId, body) =>
            request({ method: 'PUT', path: `/messages/${encode(messageId)}/reminder`, body }),
        removeReminder: (messageId) => request({ method: 'DELETE', path: `/messages/${encode(messageId)}/reminder` }),
        listReminders: (opts) => get('/me/reminders', {}, opts),
        setStatusLine: (body) => request({ method: 'PUT', path: '/me/status-line', body }),
        clearStatusLine: () => request({ method: 'DELETE', path: '/me/status-line' }),
        searchMessages: (query, opts) =>
            get('/search/messages', { q: query, conversationId: opts?.conversationId, folderId: opts?.folderId }, opts),

        uploadAttachment: async (file, fields, opts): Promise<ChatAttachment> => {
            let outcome = await uploadOnce(file, fields, opts);
            if (outcome.status === 401 && isCookie) {
                endSession();
            } else if (outcome.status === 401 && (await refreshAccessToken())) {
                outcome = await uploadOnce(file, fields, opts);
            }
            if (outcome.status < 200 || outcome.status >= 300) {
                throw ChatApiError.fromResponse(outcome.status, outcome.body);
            }

            return outcome.body as ChatAttachment;
        },

        report: (body) => request({ method: 'POST', path: '/reports', body }),

        startCall: (id, body) => request({ method: 'POST', path: `/conversations/${encode(id)}/calls`, body }),
        getCall: (id, opts) => get(`/calls/${encode(id)}`, undefined, opts),
        getCurrentCall: (id, opts) => get(`/conversations/${encode(id)}/calls/current`, undefined, opts),
        listIncomingCalls: (opts) => get('/me/calls/incoming', undefined, opts),
        listCallHistory: (query, opts) =>
            get(
                '/me/calls',
                { cursor: query.cursor, limit: query.limit, missed: query.missed === true ? 'true' : undefined },
                opts,
            ),
        acceptCall: (id) => request({ method: 'POST', path: `/calls/${encode(id)}/accept` }),
        joinCall: (id) => request({ method: 'POST', path: `/calls/${encode(id)}/join` }),
        declineCall: (id) => request({ method: 'POST', path: `/calls/${encode(id)}/decline` }),
        endCall: (id) => request({ method: 'POST', path: `/calls/${encode(id)}/end` }),
    };
}
