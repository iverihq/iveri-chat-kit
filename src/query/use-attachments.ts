import type { Nullable } from '@iveri/contracts';
import { CHAT_ATTACHMENT_MAX_BYTES, CHAT_ATTACHMENTS_PER_MESSAGE, ChatAttachmentKind } from '@iveri/contracts/chat';
import type { ChatAttachment, UploadChatAttachmentFields } from '@iveri/contracts/chat';
import { useCallback, useEffect, useRef, useState } from 'react';

import { ChatApiError, createClientMessageId, isUnreachable, type ChatUploadFile } from '../client/index.js';
import { UPLOAD_ATTEMPTS, uploadOrStall, useChatContext } from '../provider/index.js';
import { encodeWaveformField, voiceLevels, type ChatPendingUpload } from '../util/index.js';

export interface ChatUploadState {
    upload: (file: ChatUploadFile, fields: UploadChatAttachmentFields) => Promise<ChatAttachment>;
    /** The fraction of the latest upload sent, 0 to 1. */
    progress: number;
    isUploading: boolean;
    error: Nullable<ChatApiError>;
}

/** One upload with its progress. An upload is unattached until a message names it, and swept after a day if none does. */
export function useUploadAttachment(): ChatUploadState {
    const { client } = useChatContext();
    const [progress, setProgress] = useState(0);
    const [isUploading, setIsUploading] = useState(false);
    const [error, setError] = useState<Nullable<ChatApiError>>(null);

    const upload = useCallback(
        async (file: ChatUploadFile, fields: UploadChatAttachmentFields): Promise<ChatAttachment> => {
            setProgress(0);
            setError(null);
            setIsUploading(true);
            try {
                const attachment = await client.uploadAttachment(file, fields, { onProgress: setProgress });
                setProgress(1);

                return attachment;
            } catch (caught: unknown) {
                const failure = caught instanceof ChatApiError ? caught : ChatApiError.network(caught);
                setError(failure);
                throw failure;
            } finally {
                setIsUploading(false);
            }
        },
        [client],
    );

    return { upload, progress, isUploading, error };
}

/**
 * Where one stands. `waiting` had no connection and goes up by itself when there is one, before the message or with it
 * (`ChatProviderProps.allowOfflineSending`); `failed` needs the person.
 */
export type ChatDraftStatus = 'uploading' | 'ready' | 'waiting' | 'failed';

/** One attachment the composer holds before the message is sent. */
export interface ChatDraftAttachment {
    localId: string;
    name: string;
    kind: ChatAttachmentKind;
    sizeBytes: number;
    progress: number;
    status: ChatDraftStatus;
    attachment: Nullable<ChatAttachment>;
    error: Nullable<ChatApiError>;
    /** A local address to show a photo before the server's arrives (`URL.createObjectURL`, or a native `file://`). */
    previewUrl: Nullable<string>;
}

export interface AddDraftInput {
    file: ChatUploadFile;
    name: string;
    sizeBytes: number;
    kind: ChatAttachmentKind;
    previewUrl?: Nullable<string>;
}

export type ChatDraftRefusal = { reason: 'too-large'; name: string } | { reason: 'too-many' };

export interface ChatComposerAttachments {
    drafts: ChatDraftAttachment[];
    /** Starts uploading at once, so the message can go the moment it is written. Refuses, rather than starts, what cannot succeed. */
    add: (input: AddDraftInput) => Nullable<ChatDraftRefusal>;
    remove: (localId: string) => void;
    /** Uploads one that failed again. */
    retry: (localId: string) => void;
    /** Hands over what is held, for a message to carry, and holds nothing afterwards. */
    take: () => { attachments: ChatAttachment[]; uploads: ChatPendingUpload[] };
    clear: () => void;
    /** Uploaded and ready to be named by a message. */
    ready: ChatAttachment[];
    /** Whether a message can carry something: what is uploaded, and what waits for a connection. */
    hasContent: boolean;
    isUploading: boolean;
    hasFailed: boolean;
}

/** The file behind a draft, and how its upload went. Not state: nothing on screen reads it. */
interface DraftSource {
    file: ChatUploadFile;
    kind: ChatAttachmentKind;
    uploadedAt: Nullable<number>;
    failures: number;
}

let draftCounter = 0;

/**
 * The attachments a composer is holding, uploaded as soon as they are chosen.
 *
 * Shared by the web and native composers so the rules are written once: at most
 * `CHAT_ATTACHMENTS_PER_MESSAGE`, none over `CHAT_ATTACHMENT_MAX_BYTES` (refused before a byte is sent,
 * because the server would refuse it after all of them were), and a removed draft's upload cancelled.
 */
export function useComposerAttachments(): ChatComposerAttachments {
    const { client, allowOfflineSending } = useChatContext();
    const [drafts, setDrafts] = useState<ChatDraftAttachment[]>([]);
    const controllers = useRef(new Map<string, AbortController>());
    const sources = useRef(new Map<string, DraftSource>());

    useEffect(() => {
        const live = controllers.current;

        return (): void => {
            for (const controller of live.values()) controller.abort();
            live.clear();
        };
    }, []);

    const patch = useCallback((localId: string, change: Partial<ChatDraftAttachment>): void => {
        setDrafts((current) => current.map((draft) => (draft.localId === localId ? { ...draft, ...change } : draft)));
    }, []);

    const upload = useCallback(
        async (localId: string): Promise<void> => {
            const source = sources.current.get(localId);
            if (source === undefined || controllers.current.has(localId)) return;
            const controller = new AbortController();
            controllers.current.set(localId, controller);
            patch(localId, { status: 'uploading', progress: 0, error: null });
            try {
                const attachment = await uploadOrStall(
                    (options) => client.uploadAttachment(source.file, { kind: source.kind }, options),
                    {
                        signal: controller.signal,
                        onProgress: (progress) => {
                            patch(localId, { progress });
                        },
                    },
                );
                source.uploadedAt = Date.now();
                patch(localId, { status: 'ready', progress: 1, attachment });
            } catch (error: unknown) {
                if (controller.signal.aborted) return;
                source.failures += 1;
                const waits = allowOfflineSending && isUnreachable(error) && source.failures < UPLOAD_ATTEMPTS;
                patch(localId, {
                    status: waits ? 'waiting' : 'failed',
                    error: error instanceof ChatApiError ? error : ChatApiError.network(error),
                });
                // Known to be away from here on, so that its return is noticed and this goes up.
                if (waits) client.reachability?.report(false);
            } finally {
                if (controllers.current.get(localId) === controller) controllers.current.delete(localId);
            }
        },
        [allowOfflineSending, client, patch],
    );

    const waiting = drafts.filter((draft) => draft.status === 'waiting').map((draft) => draft.localId);
    const waitingKey = waiting.join(' ');
    useEffect(() => {
        const { reachability } = client;
        if (waitingKey === '' || reachability === undefined) return;

        return reachability.subscribe(() => {
            if (!reachability.isReachable()) return;
            for (const localId of waitingKey.split(' ')) void upload(localId);
        });
    }, [client, upload, waitingKey]);

    const add = useCallback(
        (input: AddDraftInput): Nullable<ChatDraftRefusal> => {
            if (input.sizeBytes > CHAT_ATTACHMENT_MAX_BYTES) return { reason: 'too-large', name: input.name };
            if (drafts.length >= CHAT_ATTACHMENTS_PER_MESSAGE) return { reason: 'too-many' };

            draftCounter += 1;
            const localId = `draft-${draftCounter}`;
            sources.current.set(localId, { file: input.file, kind: input.kind, uploadedAt: null, failures: 0 });
            setDrafts((current) => [
                ...current,
                {
                    localId,
                    name: input.name,
                    kind: input.kind,
                    sizeBytes: input.sizeBytes,
                    progress: 0,
                    status: 'uploading',
                    attachment: null,
                    error: null,
                    previewUrl: input.previewUrl ?? null,
                },
            ]);
            void upload(localId);

            return null;
        },
        [drafts.length, upload],
    );

    const retry = useCallback(
        (localId: string): void => {
            const source = sources.current.get(localId);
            if (source !== undefined) source.failures = 0;
            void upload(localId);
        },
        [upload],
    );

    const forget = useCallback((localId: string): void => {
        controllers.current.get(localId)?.abort();
        controllers.current.delete(localId);
        sources.current.delete(localId);
    }, []);

    const remove = useCallback(
        (localId: string): void => {
            forget(localId);
            setDrafts((current) => current.filter((draft) => draft.localId !== localId));
        },
        [forget],
    );

    const clear = useCallback((): void => {
        for (const localId of [...sources.current.keys()]) forget(localId);
        setDrafts([]);
    }, [forget]);

    const take = (): ReturnType<ChatComposerAttachments['take']> => {
        const attachments: ChatAttachment[] = [];
        const uploads: ChatPendingUpload[] = [];
        for (const draft of drafts) {
            const source = sources.current.get(draft.localId);
            if (source === undefined || (draft.status !== 'ready' && draft.status !== 'waiting')) continue;
            const attachment =
                draft.attachment ?? localAttachment({ file: source.file, kind: draft.kind, name: draft.name });
            attachments.push(attachment);
            uploads.push({
                attachmentId: attachment.id,
                file: source.file,
                fields: { kind: source.kind },
                uploadedId: draft.attachment?.id ?? null,
                uploadedAt: source.uploadedAt,
                failures: 0,
            });
        }
        clear();

        return { attachments, uploads };
    };

    return {
        drafts,
        add,
        remove,
        retry,
        take,
        clear,
        ready: drafts.flatMap((draft) =>
            draft.status === 'ready' && draft.attachment !== null ? [draft.attachment] : [],
        ),
        hasContent: drafts.some((draft) => draft.status === 'ready' || draft.status === 'waiting'),
        isUploading: drafts.some((draft) => draft.status === 'uploading'),
        hasFailed: drafts.some((draft) => draft.status === 'failed'),
    };
}

/** What `localAttachment` needs of a file that is still only on this device. */
export interface LocalAttachmentInput {
    file: ChatUploadFile;
    kind: ChatAttachmentKind;
    name: string;
    /** A voice note's length and loudness, as they are uploaded with it. */
    durationMs?: number;
    levels?: readonly number[];
}

/** An attachment that can be shown before it is uploaded, from the file on this device. */
export function localAttachment({
    file,
    kind,
    name,
    durationMs,
    levels,
}: Readonly<LocalAttachmentInput>): ChatAttachment {
    const isOnDisk = 'uri' in file;
    const canPointAt = !isOnDisk && typeof URL.createObjectURL === 'function';

    return {
        id: createClientMessageId(),
        kind,
        url: isOnDisk ? file.uri : canPointAt ? URL.createObjectURL(file) : '',
        thumbnailUrl: null,
        fileName: name,
        contentType: file.type,
        sizeBytes: isOnDisk ? 0 : file.size,
        width: null,
        height: null,
        durationMs: durationMs ?? null,
        waveform: levels === undefined ? null : voiceLevels(levels),
    };
}

/** A finished recording as a message carries it: shown and sent at once, uploaded on the way. */
export function voiceNoteToSend(
    input: Readonly<{ file: ChatUploadFile; name: string; durationMs: number; levels?: readonly number[] }>,
): { attachments: ChatAttachment[]; uploads: ChatPendingUpload[] } {
    const durationMs = Math.round(input.durationMs);
    const attachment = localAttachment({ ...input, durationMs, kind: ChatAttachmentKind.VOICE });

    return {
        attachments: [attachment],
        uploads: [
            {
                attachmentId: attachment.id,
                file: input.file,
                fields: {
                    kind: ChatAttachmentKind.VOICE,
                    durationMs,
                    ...(input.levels === undefined ? {} : { waveform: encodeWaveformField(input.levels) }),
                },
                uploadedId: null,
                uploadedAt: null,
                failures: 0,
            },
        ],
    };
}

/** Whether a picked file should be sent as a photo (re-encoded, shown inline) or as a file. */
export function attachmentKindFor(contentType: string): ChatAttachmentKind {
    return contentType.startsWith('image/') ? ChatAttachmentKind.PHOTO : ChatAttachmentKind.FILE;
}
