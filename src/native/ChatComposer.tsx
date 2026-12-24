import type { Nullable } from '@iveri/contracts';
import {
    CHAT_ATTACHMENT_MAX_BYTES,
    CHAT_ATTACHMENTS_PER_MESSAGE,
    CHAT_MESSAGE_MAX_LENGTH,
    ChatAttachmentKind,
    ChatConversationKind,
} from '@iveri/contracts/chat';
import type { ChatConversation, ChatMention, ChatMessage } from '@iveri/contracts/chat';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import {
    attachmentKindFor,
    useComposerAttachments,
    useConversationDraft,
    useConversationSettings,
    useEditMessage,
    useSendMessage,
    useTyping,
    voiceNoteToSend,
} from '../query/index.js';
import {
    canAcceptRequest,
    cannotSendText,
    describeError,
    formatByteSize,
    formatDuration,
    insertMention,
    isForwardable,
    mentionCandidates,
    mentionQueryAt,
    mentionsInText,
    personName,
    publicName,
    replyExcerpt,
    toReplyPreview,
} from '../util/index.js';

import { CalendarGlyph } from './CalendarGlyph.js';
import { ChatText } from './ChatText.js';
import { ChecklistGlyph } from './ChecklistGlyph.js';
import { ChooseContactSheet } from './ChooseContactSheet.js';
import { ClockGlyph } from './ClockGlyph.js';
import { ContactGlyph } from './ContactGlyph.js';
import { CreateChecklistSheet } from './CreateChecklistSheet.js';
import { CreatePollModal } from './CreatePollModal.js';
import { EventSheet } from './EventSheet.js';
import { toUploadFile, useChatNative, type ChatPickedFile, type ChatVoiceRecording } from './native-context.js';
import { ScheduleSheet } from './ScheduleSheet.js';

export type NativeComposerMode = { type: 'reply'; message: ChatMessage } | { type: 'edit'; message: ChatMessage };

export interface ChatComposerProps {
    conversation: ChatConversation;
    mode: Nullable<NativeComposerMode>;
    onModeChange: (mode: Nullable<NativeComposerMode>) => void;
    /** Whether a group's composer offers a poll. Off by default: `chat-api` takes polls only in Baasi's groups. */
    allowPolls?: boolean;
}

/**
 * Writing on a phone: a growing field, a send button, photos and files from the app's own pickers, and a
 * voice note from the app's recorder. Every rule (sizes, counts, editing, the optimistic send) is the
 * headless half's, shared with the web composer; only the drawing differs.
 */
export function ChatComposer({
    conversation,
    mode,
    onModeChange,
    allowPolls = false,
}: Readonly<ChatComposerProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, allowScheduledMessages, allowEvents, allowChecklists, allowContacts } = useChatContext();
    const { theme, capabilities } = useChatNative();
    const [isWritingPoll, setIsWritingPoll] = useState(false);
    const [isWritingEvent, setIsWritingEvent] = useState(false);
    const [isWritingChecklist, setIsWritingChecklist] = useState(false);
    const [isChoosingContact, setIsChoosingContact] = useState(false);
    const [isChoosingExtra, setIsChoosingExtra] = useState(false);
    const [isScheduling, setIsScheduling] = useState(false);
    const offersPoll = allowPolls && conversation.kind === ChatConversationKind.GROUP;
    const offersEvent = allowEvents && conversation.kind === ChatConversationKind.GROUP;
    const sender = useSendMessage(conversation.id);
    const edit = useEditMessage(conversation.id);
    const typing = useTyping(conversation.id);
    const drafts = useComposerAttachments();
    const settings = useConversationSettings(conversation.id);
    const draft = useConversationDraft(conversation);
    const [text, setText] = useState(draft.initialText);
    // What was being written when an edit began, put back when the edit ends.
    const [textBeforeEdit, setTextBeforeEdit] = useState('');
    const [caret, setCaret] = useState(0);
    // The people picked with `@` so far; only those whose name is still in the text go with the message.
    const [picked, setPicked] = useState<ChatMention[]>([]);
    const [notice, setNotice] = useState<Nullable<string>>(null);
    const [recording, setRecording] = useState<Nullable<{ handle: ChatVoiceRecording; startedAt: number }>>(null);
    const [elapsed, setElapsed] = useState(0);
    const [seenMode, setSeenMode] = useState(mode);
    const field = useRef<React.ComponentRef<typeof TextInput>>(null);

    if (seenMode !== mode) {
        setSeenMode(mode);
        if (mode?.type === 'edit') {
            if (seenMode?.type !== 'edit') setTextBeforeEdit(text);
            setText(mode.message.body ?? '');
            setPicked(mode.message.mentions);
        } else if (seenMode?.type === 'edit') {
            setText(textBeforeEdit);
            setPicked([]);
        }
    }

    const mentionQuery = conversation.isGroup ? mentionQueryAt(text, Math.min(caret, text.length)) : null;
    const candidates = mentionQuery === null ? [] : mentionCandidates(conversation.participants, mentionQuery.query);

    useEffect(() => {
        if (mode !== null) field.current?.focus();
    }, [mode]);

    // The app going to the background with text still in the field tells the others I stopped, after a short delay;
    // coming back before it runs out sends nothing.
    useEffect(() => {
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active') typing.resume();
            else typing.leave();
        });

        return (): void => {
            subscription.remove();
        };
    }, [typing]);

    useEffect(() => {
        if (recording === null) return undefined;
        const timer = setInterval(() => {
            setElapsed(Date.now() - recording.startedAt);
        }, 250);

        return (): void => {
            clearInterval(timer);
        };
    }, [recording]);

    const c = theme.color;

    if (!conversation.canSend) {
        const reason = cannotSendText(conversation.refusal, {
            isGroup: conversation.kind === ChatConversationKind.GROUP,
        });
        const canAccept = canAcceptRequest(conversation);

        return (
            <View style={[styles.closed, { backgroundColor: c.sunken, borderTopColor: c.line }]}>
                <ChatText style={[styles.small, { color: c.inkSoft, textAlign: 'center' }]}>
                    {t(reason.key, reason.values)}
                </ChatText>
                {canAccept && (
                    <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                            void settings.accept().catch(() => undefined);
                        }}
                        style={[styles.primary, { backgroundColor: c.accent }]}
                    >
                        <ChatText style={{ color: c.accentInk, fontWeight: '600' }}>
                            {t('chat.thread.request.accept')}
                        </ChatText>
                    </Pressable>
                )}
            </View>
        );
    }

    const isEditing = mode?.type === 'edit';
    // What a message can be besides words and files. One stands in the row by itself; several share a button, since the
    // row of a narrow phone has no room for them beside the field.
    const extras = [
        {
            key: 'poll',
            isOffered: offersPoll,
            label: t('chat.composer.attach-poll'),
            glyph: <ChatText style={{ color: c.muted, fontSize: 17 }}>☰</ChatText>,
            onPress: (): void => {
                setIsWritingPoll(true);
            },
        },
        {
            key: 'event',
            isOffered: offersEvent,
            label: t('chat.composer.attach-event'),
            glyph: <CalendarGlyph color={c.muted} />,
            onPress: (): void => {
                setIsWritingEvent(true);
            },
        },
        {
            key: 'checklist',
            isOffered: allowChecklists && isForwardable(conversation),
            label: t('chat.composer.attach-checklist'),
            glyph: <ChecklistGlyph color={c.muted} />,
            onPress: (): void => {
                setIsWritingChecklist(true);
            },
        },
        {
            key: 'contact',
            isOffered: allowContacts && isForwardable(conversation),
            label: t('chat.composer.attach-contact'),
            glyph: <ContactGlyph color={c.muted} />,
            onPress: (): void => {
                setIsChoosingContact(true);
            },
        },
    ].filter((extra) => extra.isOffered);
    const trimmed = text.trim();
    const isTooLong = text.length > CHAT_MESSAGE_MAX_LENGTH;
    const hasContent = trimmed.length > 0 || drafts.hasContent;
    // As on the web: words must not go without the photo they are about.
    const canSubmit =
        !isTooLong && !drafts.isUploading && (isEditing ? trimmed.length > 0 : hasContent && !drafts.hasFailed);
    const canRecord = capabilities.recordVoice !== undefined && !isEditing && !hasContent && drafts.drafts.length === 0;

    // Words alone, as on the web: a file waiting to be sent is swept long before some times come.
    const canSchedule =
        allowScheduledMessages && mode === null && drafts.drafts.length === 0 && trimmed.length > 0 && !isTooLong;

    const addPicked = async (files: ChatPickedFile[] | null, kind: ChatAttachmentKind): Promise<void> => {
        setNotice(null);
        for (const file of files ?? []) {
            let upload;
            try {
                upload = await toUploadFile(file, Platform.OS);
            } catch (error: unknown) {
                setNotice(describeError(error, translate));
                break;
            }
            const refusal = drafts.add({
                file: upload,
                name: file.name,
                sizeBytes: file.size,
                kind: kind === ChatAttachmentKind.PHOTO ? kind : attachmentKindFor(file.type),
                previewUrl: kind === ChatAttachmentKind.PHOTO ? file.uri : null,
            });
            if (refusal !== null) {
                setNotice(
                    refusal.reason === 'too-large'
                        ? t('chat.composer.too-large', {
                              name: refusal.name,
                              size: formatByteSize(CHAT_ATTACHMENT_MAX_BYTES, locale),
                          })
                        : t('chat.composer.too-many', { max: CHAT_ATTACHMENTS_PER_MESSAGE }),
                );
                break;
            }
        }
    };

    const submit = async (): Promise<void> => {
        if (!canSubmit) return;
        setNotice(null);
        if (mode?.type === 'edit') {
            try {
                await edit.mutateAsync({
                    messageId: mode.message.id,
                    body: trimmed,
                    mentions: mentionsInText(trimmed, picked),
                });
                setText('');
                setPicked([]);
                onModeChange(null);
            } catch (error: unknown) {
                setNotice(describeError(error, translate));
            }

            return;
        }
        const held = drafts.take();
        const replyTo = mode?.type === 'reply' ? toReplyPreview(mode.message) : null;
        const mentions = picked;
        if (trimmed.length > 0) draft.sent();
        setText('');
        setPicked([]);
        typing.stop();
        onModeChange(null);
        await sender.send({ body: trimmed, ...held, replyTo, mentions });
    };

    const startRecording = async (): Promise<void> => {
        if (capabilities.recordVoice === undefined) return;
        setNotice(null);
        try {
            const handle = await capabilities.recordVoice();
            setElapsed(0);
            setRecording({ handle, startedAt: Date.now() });
        } catch {
            setNotice(t('chat.composer.microphone-denied'));
        }
    };

    const finishRecording = async (shouldSend: boolean): Promise<void> => {
        const current = recording;
        setRecording(null);
        if (current === null) return;
        if (!shouldSend) {
            await current.handle.cancel();

            return;
        }
        try {
            const voice = await current.handle.stop();
            if (voice === null) return;
            const replyTo = mode?.type === 'reply' ? toReplyPreview(mode.message) : null;
            const held = voiceNoteToSend({
                file: await toUploadFile(voice, Platform.OS),
                name: voice.name,
                durationMs: voice.durationMs,
                levels: voice.levels,
            });
            onModeChange(null);
            await sender.send({ ...held, replyTo });
        } catch (error: unknown) {
            setNotice(describeError(error, translate));
        }
    };

    if (recording !== null) {
        return (
            <View style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.line }]}>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.composer.cancel-recording')}
                    onPress={() => {
                        void finishRecording(false);
                    }}
                    style={styles.iconButton}
                >
                    <ChatText style={{ color: c.critical, fontSize: 18 }}>✕</ChatText>
                </Pressable>
                <View accessibilityLiveRegion="polite" style={[styles.recording, { backgroundColor: c.criticalSoft }]}>
                    <View style={[styles.recordDot, { backgroundColor: c.critical }]} />
                    <ChatText style={{ color: c.critical, fontWeight: '500' }}>
                        {t('chat.composer.recording', { time: formatDuration(elapsed) })}
                    </ChatText>
                </View>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.composer.send-voice')}
                    onPress={() => {
                        void finishRecording(true);
                    }}
                    style={[styles.send, { backgroundColor: c.accent }]}
                >
                    <ChatText style={[styles.sendGlyph, { color: c.accentInk }]}>↑</ChatText>
                </Pressable>
            </View>
        );
    }

    return (
        <View style={[styles.wrapper, { backgroundColor: c.surface, borderTopColor: c.line }]}>
            {mentionQuery !== null && candidates.length > 0 && (
                <View
                    accessibilityLabel={t('chat.mention.picker')}
                    style={[styles.mentions, { borderColor: c.line, backgroundColor: c.surface }]}
                >
                    {candidates.map((person) => (
                        <Pressable
                            key={person.userId}
                            accessibilityRole="button"
                            onPress={() => {
                                const mention: ChatMention = { userId: person.userId, displayName: publicName(person) };
                                const next = insertMention(text, mentionQuery, Math.min(caret, text.length), mention);
                                setText(next.text);
                                if (!isEditing) draft.change(next.text);
                                setCaret(next.caret);
                                setPicked((current) => [
                                    ...current.filter((entry) => entry.userId !== person.userId),
                                    mention,
                                ]);
                                field.current?.focus();
                            }}
                            style={({ pressed }) => [styles.mentionRow, pressed && { backgroundColor: c.raised }]}
                        >
                            <ChatText style={{ color: c.ink, fontSize: 15, fontWeight: '500' }} numberOfLines={1}>
                                {person.displayName}
                            </ChatText>
                            {person.handle !== null && (
                                <ChatText style={[styles.small, { color: c.muted }]} numberOfLines={1}>
                                    @{person.handle}
                                </ChatText>
                            )}
                        </Pressable>
                    ))}
                </View>
            )}
            {mode !== null && (
                <View style={[styles.mode, { backgroundColor: c.accentSoft, borderLeftColor: c.accent }]}>
                    <View style={styles.modeText}>
                        <ChatText style={[styles.caption, { color: c.accent, fontWeight: '600' }]} numberOfLines={1}>
                            {mode.type === 'reply'
                                ? t('chat.composer.replying-to', {
                                      name:
                                          mode.message.sender === null
                                              ? t('chat.common.you')
                                              : personName(mode.message.sender, translate),
                                  })
                                : t('chat.composer.editing')}
                        </ChatText>
                        <ChatText style={[styles.small, { color: c.muted }]} numberOfLines={1}>
                            {replyExcerpt(toReplyPreview(mode.message), translate)}
                        </ChatText>
                    </View>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t(
                            mode.type === 'reply' ? 'chat.composer.cancel-reply' : 'chat.composer.cancel-edit',
                        )}
                        onPress={() => {
                            onModeChange(null);
                        }}
                        hitSlop={10}
                    >
                        <ChatText style={{ color: c.muted, fontSize: 16 }}>✕</ChatText>
                    </Pressable>
                </View>
            )}
            {drafts.drafts.length > 0 && (
                <View style={styles.drafts}>
                    {drafts.drafts.map((draft) => (
                        <View
                            key={draft.localId}
                            style={[styles.draft, { borderColor: draft.status === 'failed' ? c.critical : c.line }]}
                        >
                            {draft.previewUrl === null ? (
                                <ChatText style={[styles.caption, { color: c.ink }]} numberOfLines={2}>
                                    {draft.name}
                                </ChatText>
                            ) : (
                                <Image source={{ uri: draft.previewUrl }} style={styles.draftImage} />
                            )}
                            {draft.status === 'uploading' && (
                                <ActivityIndicator
                                    accessibilityLabel={t('chat.composer.uploading', { name: draft.name })}
                                    color={c.accent}
                                    style={StyleSheet.absoluteFill}
                                />
                            )}
                            {draft.status === 'waiting' && (
                                <View
                                    accessible
                                    role="img"
                                    accessibilityLabel={`${draft.name}: ${t('chat.message.waiting')}`}
                                    style={[styles.draftWaiting, { backgroundColor: c.surface }]}
                                >
                                    <ClockGlyph color={c.ink} size={14} />
                                </View>
                            )}
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={t('chat.composer.remove-attachment', { name: draft.name })}
                                onPress={() => {
                                    drafts.remove(draft.localId);
                                }}
                                style={[styles.draftRemove, { backgroundColor: c.ink }]}
                            >
                                <ChatText style={{ color: c.surface, fontSize: 10 }}>✕</ChatText>
                            </Pressable>
                        </View>
                    ))}
                </View>
            )}
            {drafts.drafts.map(
                (draft) =>
                    draft.status === 'failed' && (
                        <View key={draft.localId} accessibilityRole="alert" style={styles.draftFailed}>
                            <ChatText style={[styles.small, { color: c.critical, flexShrink: 1 }]}>
                                {t('chat.composer.upload-failed', { name: draft.name })}
                            </ChatText>
                            <Pressable
                                accessibilityRole="button"
                                hitSlop={8}
                                onPress={() => {
                                    drafts.retry(draft.localId);
                                }}
                            >
                                <ChatText style={[styles.small, { color: c.critical, fontWeight: '600' }]}>
                                    {t('chat.common.retry')}
                                </ChatText>
                            </Pressable>
                        </View>
                    ),
            )}
            {!isEditing && extras.length > 1 && isChoosingExtra && (
                <View style={styles.extras}>
                    {extras.map((extra) => (
                        <Pressable
                            key={extra.key}
                            accessibilityRole="button"
                            onPress={() => {
                                setIsChoosingExtra(false);
                                extra.onPress();
                            }}
                            style={[styles.extra, { borderColor: c.line }]}
                        >
                            {extra.glyph}
                            <ChatText style={{ color: c.ink, fontSize: 14, fontWeight: '500' }}>{extra.label}</ChatText>
                        </Pressable>
                    ))}
                </View>
            )}
            <View style={styles.row}>
                {!isEditing && capabilities.pickImage !== undefined && (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('chat.composer.attach-photo')}
                        onPress={() => {
                            void capabilities.pickImage?.().then((files) => {
                                void addPicked(files, ChatAttachmentKind.PHOTO);
                            });
                        }}
                        style={styles.iconButton}
                    >
                        <ChatText style={{ color: c.muted, fontSize: 20 }}>＋</ChatText>
                    </Pressable>
                )}
                {!isEditing && capabilities.pickFile !== undefined && (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('chat.composer.attach-file')}
                        onPress={() => {
                            void capabilities.pickFile?.().then((files) => {
                                void addPicked(files, ChatAttachmentKind.FILE);
                            });
                        }}
                        style={styles.iconButton}
                    >
                        <ChatText style={{ color: c.muted, fontSize: 17 }}>⎘</ChatText>
                    </Pressable>
                )}
                {!isEditing && extras.length > 1 && (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('chat.composer.attach')}
                        accessibilityState={{ expanded: isChoosingExtra }}
                        onPress={() => {
                            setIsChoosingExtra(!isChoosingExtra);
                        }}
                        style={styles.iconButton}
                    >
                        <ChatText style={{ color: isChoosingExtra ? c.accent : c.muted, fontSize: 15 }}>•••</ChatText>
                    </Pressable>
                )}
                {!isEditing && extras.length === 1 && (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={extras[0].label}
                        onPress={extras[0].onPress}
                        style={styles.iconButton}
                    >
                        {extras[0].glyph}
                    </Pressable>
                )}
                {isWritingChecklist && (
                    <CreateChecklistSheet
                        conversationId={conversation.id}
                        onClose={() => {
                            setIsWritingChecklist(false);
                        }}
                    />
                )}
                {isChoosingContact && (
                    <ChooseContactSheet
                        conversationId={conversation.id}
                        onClose={() => {
                            setIsChoosingContact(false);
                        }}
                    />
                )}
                {isWritingEvent && (
                    <EventSheet
                        conversationId={conversation.id}
                        onClose={() => {
                            setIsWritingEvent(false);
                        }}
                    />
                )}
                {isWritingPoll && (
                    <CreatePollModal
                        conversationId={conversation.id}
                        onClose={() => {
                            setIsWritingPoll(false);
                        }}
                    />
                )}
                <TextInput
                    ref={field}
                    value={text}
                    multiline
                    accessibilityLabel={t('chat.composer.label')}
                    placeholder={t('chat.composer.placeholder')}
                    placeholderTextColor={c.faint}
                    onSelectionChange={(event) => {
                        setCaret(event.nativeEvent.selection.end);
                    }}
                    onChangeText={(value) => {
                        setText(value);
                        // The caret is told after the text; until then it is where the typing happened, the end.
                        setCaret(value.length);
                        if (isEditing) return;
                        draft.change(value);
                        if (value.trim().length > 0) typing.start();
                        else typing.stop();
                    }}
                    style={[
                        styles.input,
                        {
                            borderColor: c.line,
                            backgroundColor: c.canvas,
                            color: c.ink,
                            borderRadius: theme.radius.panel,
                        },
                    ]}
                />
                {canSchedule && (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('chat.schedule.open')}
                        onPress={() => {
                            setIsScheduling(true);
                        }}
                        style={styles.iconButton}
                    >
                        <ClockGlyph color={c.muted} />
                    </Pressable>
                )}
                {isScheduling && (
                    <ScheduleSheet
                        conversationId={conversation.id}
                        body={trimmed}
                        mentions={mentionsInText(trimmed, picked)}
                        onScheduled={() => {
                            draft.sent();
                            setText('');
                            setPicked([]);
                            typing.stop();
                        }}
                        onClose={() => {
                            setIsScheduling(false);
                        }}
                    />
                )}
                {canRecord ? (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('chat.composer.record')}
                        onPress={() => {
                            void startRecording();
                        }}
                        style={[styles.send, { backgroundColor: c.accentSoft }]}
                    >
                        <ChatText style={{ color: c.accent, fontSize: 18 }}>●</ChatText>
                    </Pressable>
                ) : (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t(isEditing ? 'chat.common.save' : 'chat.composer.send')}
                        accessibilityState={{ disabled: !canSubmit }}
                        disabled={!canSubmit}
                        onPress={() => {
                            void submit();
                        }}
                        style={[styles.send, { backgroundColor: c.accent, opacity: canSubmit ? 1 : 0.4 }]}
                    >
                        <ChatText style={[styles.sendGlyph, { color: c.accentInk }]}>{isEditing ? '✓' : '↑'}</ChatText>
                    </Pressable>
                )}
            </View>
            {(notice !== null || isTooLong) && (
                <ChatText
                    accessibilityRole="alert"
                    style={[styles.caption, { color: c.critical, paddingHorizontal: 6 }]}
                >
                    {notice ?? t('chat.composer.too-long', { max: CHAT_MESSAGE_MAX_LENGTH })}
                </ChatText>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    mentions: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, marginBottom: 8, paddingVertical: 4 },
    mentionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
    wrapper: {
        borderTopWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: 10,
        paddingTop: 8,
        paddingBottom: 10,
        gap: 8,
    },
    closed: { borderTopWidth: StyleSheet.hairlineWidth, padding: 16, gap: 10, alignItems: 'center' },
    bar: {
        borderTopWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: 10,
        paddingVertical: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    row: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
    extras: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    extra: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 40,
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 12,
    },
    input: {
        flex: 1,
        minHeight: 44,
        maxHeight: 140,
        borderWidth: 1,
        paddingHorizontal: 14,
        paddingTop: 11,
        paddingBottom: 11,
        fontSize: 16,
    },
    iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    sendGlyph: { fontSize: 20, fontWeight: '700' },
    primary: { borderRadius: 8, paddingHorizontal: 16, minHeight: 40, justifyContent: 'center' },
    mode: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        borderLeftWidth: 3,
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 8,
    },
    modeText: { flex: 1 },
    drafts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    draft: {
        width: 64,
        height: 64,
        borderWidth: 1,
        borderRadius: 12,
        overflow: 'hidden',
        justifyContent: 'center',
        padding: 4,
    },
    draftImage: { ...StyleSheet.absoluteFill },
    draftWaiting: { position: 'absolute', left: 3, bottom: 3, borderRadius: 9, padding: 2 },
    draftFailed: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 12,
        rowGap: 2,
        paddingBottom: 6,
    },
    draftRemove: {
        position: 'absolute',
        top: 3,
        right: 3,
        width: 18,
        height: 18,
        borderRadius: 9,
        alignItems: 'center',
        justifyContent: 'center',
    },
    recording: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        borderRadius: 16,
        paddingHorizontal: 14,
        paddingVertical: 11,
    },
    recordDot: { width: 10, height: 10, borderRadius: 5 },
    caption: { fontSize: 12, lineHeight: 16 },
    small: { fontSize: 14, lineHeight: 20 },
});
