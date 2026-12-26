import type { Nullable, UUID } from '@iveri/contracts';
import { CHAT_MESSAGE_MAX_LENGTH, ChatAttachmentKind, ChatMessageKind } from '@iveri/contracts/chat';
import type { ChatAttachment, ChatConversation, ChatMessage } from '@iveri/contracts/chat';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useVoicePlayback } from '../query/index.js';
import {
    contactMessage,
    describeError,
    downsampleWaveform,
    formatByteSize,
    formatDuration,
    formatMessageTime,
    formatScheduledTime,
    formatVoiceSpeed,
    heardText,
    messageExcerpt,
    messagePermissions,
    personName,
    readStateOf,
    replyExcerpt,
    senderNameOf,
    type ChatBubblePosition,
    type ChatReadState,
    type ChatThreadItem,
} from '../util/index.js';

import { ChatText } from './ChatText.js';
import { ChecklistCard } from './ChecklistCard.js';
import { ClockGlyph } from './ClockGlyph.js';
import { ContactCard } from './ContactCard.js';
import { EventCard } from './EventCard.js';
import { MessageText } from './MessageText.js';
import { useChatNative, type ChatAudioPlayback, type ChatNativeTheme } from './native-context.js';
import { PollCard } from './PollCard.js';

export interface MessageBubbleProps {
    item: ChatThreadItem;
    conversation: ChatConversation;
    position: ChatBubblePosition;
    senderName: Nullable<string>;
    onLongPress: (message: ChatMessage) => void;
    onReact: (messageId: UUID, emoji: Nullable<string>) => void;
    /** A long press on a reaction opens who reacted, where the provider's `showWhoReacted` is on. */
    onShowReactors?: (message: ChatMessage) => void;
    onJumpTo: (seq: number) => void;
    /** The photograph pressed, and all of its message's, in order. */
    onOpenPhoto: (photo: ChatAttachment, photos: readonly ChatAttachment[]) => void;
    /** Opens the screen of a person somebody passed on. Absent, theirs is only drawn. */
    onOpenPerson?: (userId: UUID) => void;
    onRetry: (clientMessageId: UUID) => void;
    onDiscard: (clientMessageId: UUID) => void;
    /**
     * The message a search, a reply's quote or the pinned bar just went to: an accent border around the bubble for
     * a moment, as the web thread draws a ring. A tint behind the row would vanish behind my own bubbles, which are
     * that tint already.
     */
    isHighlighted?: boolean;
}

const TUCK = 5;

function cornerStyle(isOwn: boolean, position: ChatBubblePosition, round: number): object {
    if (position === 'single') return { borderRadius: round };
    const top = position === 'middle' || position === 'last' ? TUCK : round;
    const bottom = position === 'first' || position === 'middle' ? TUCK : round;

    return isOwn
        ? { borderRadius: round, borderTopRightRadius: top, borderBottomRightRadius: bottom }
        : { borderRadius: round, borderTopLeftRadius: top, borderBottomLeftRadius: bottom };
}

/** The read state as a small circle, drawn with views (no SVG in React Native's core): outline once sent, filled once read. */
function ReadDot({ state, theme }: Readonly<{ state: ChatReadState; theme: ChatNativeTheme }>): React.JSX.Element {
    const t = useChatText();
    const isRead = state.state === 'read' || state.state === 'read-by';
    const isOnItsWay = state.state === 'sending' || state.state === 'waiting';
    const tint = state.state === 'failed' ? theme.color.critical : isRead ? theme.color.accent : theme.color.faint;
    const label =
        state.state === 'read-by'
            ? t('chat.message.read-by', { count: state.count })
            : t(`chat.message.${state.state}`);

    return (
        <View accessible accessibilityLabel={label} style={styles.readRow}>
            <View
                style={[
                    styles.readDot,
                    { borderColor: tint, borderStyle: isOnItsWay ? 'dashed' : 'solid' },
                    (isRead || state.state === 'failed') && { backgroundColor: tint },
                ]}
            >
                {!isOnItsWay && (
                    <ChatText
                        style={[
                            styles.readGlyph,
                            { color: isRead || state.state === 'failed' ? theme.color.surface : tint },
                        ]}
                    >
                        {state.state === 'failed' ? '!' : '✓'}
                    </ChatText>
                )}
            </View>
            {state.state === 'read-by' && <ChatText style={[styles.meta, { color: tint }]}>{state.count}</ChatText>}
        </View>
    );
}

/** The note playing now. Another one starting stops it. */
let playing: { stop: () => Promise<void> } | null = null;

/**
 * A voice note to play, in a bubble and in the shared media list. `message` is absent where only the recording is held;
 * see the web `VoiceNotePlayer` for what `allowVoiceExtras` adds.
 */
export function VoiceNote({
    attachment,
    isOwn,
    message = null,
    heard = null,
}: Readonly<{
    attachment: ChatAttachment;
    isOwn: boolean;
    message?: Nullable<ChatMessage>;
    heard?: Nullable<string>;
}>): React.JSX.Element {
    const t = useChatText();
    const { locale } = useChatContext();
    const { capabilities, theme } = useChatNative();
    const { speed, cycleSpeed, isUnheard, isRequested, onStarted, onFinished, onRefused } = useVoicePlayback(message);
    const [isPlaying, setIsPlaying] = useState(false);
    const playback = useRef<ChatAudioPlayback | null>(null);
    const isStarting = useRef(false);
    const bars = downsampleWaveform(attachment.waveform ?? [], 28);
    const { playAudio } = capabilities;
    const speedLabel = formatVoiceSpeed(speed, locale);

    const stop = useCallback(async (): Promise<void> => {
        const current = playback.current;
        playback.current = null;
        setIsPlaying(false);
        await current?.stop();
    }, []);

    useEffect(
        () => (): void => {
            void playback.current?.stop();
            playback.current = null;
        },
        [],
    );

    useEffect(() => {
        playback.current?.setRate?.(speed);
    }, [speed]);

    const play = useCallback(async (): Promise<void> => {
        if (playAudio === undefined || playback.current !== null || isStarting.current) return;
        isStarting.current = true;
        const mine = { stop };
        try {
            if (playing !== null) await playing.stop();
            playing = mine;
            playback.current = await playAudio(attachment.url, {
                rate: speed,
                onFinish: () => {
                    if (playing === mine) playing = null;
                    playback.current = null;
                    setIsPlaying(false);
                    onFinished();
                },
            });
            setIsPlaying(true);
            onStarted();
        } catch {
            onRefused();
        } finally {
            isStarting.current = false;
        }
    }, [playAudio, attachment.url, speed, stop, onStarted, onFinished, onRefused]);

    useEffect(() => {
        if (!isRequested) return undefined;
        const timer = setTimeout(() => {
            void play();
        }, 0);

        return (): void => {
            clearTimeout(timer);
        };
    }, [isRequested, play]);

    return (
        <View style={styles.voice}>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={t(isPlaying ? 'chat.voice.pause' : 'chat.voice.play')}
                disabled={playAudio === undefined}
                onPress={() => {
                    void (playback.current === null ? play() : stop());
                }}
                style={[styles.voiceButton, { backgroundColor: isOwn ? theme.color.accent : theme.color.accentSoft }]}
            >
                <ChatText
                    style={{
                        color: isOwn ? theme.color.accentInk : theme.color.accent,
                        fontSize: 14,
                        fontWeight: '700',
                    }}
                >
                    {isPlaying ? '❚❚' : '▶'}
                </ChatText>
            </Pressable>
            <View style={styles.voiceBody}>
                <View style={styles.waveform}>
                    {bars.map((level, index) => (
                        <View
                            key={`bar-${index}`}
                            style={[
                                styles.bar,
                                { height: `${Math.max(14, level)}%`, backgroundColor: theme.color.lineStrong },
                            ]}
                        />
                    ))}
                </View>
                <View style={styles.voiceMeta}>
                    <ChatText style={[styles.meta, { color: theme.color.muted }]}>
                        {formatDuration(attachment.durationMs ?? 0)}
                    </ChatText>
                    {isUnheard && (
                        <View
                            accessible
                            role="img"
                            accessibilityLabel={t('chat.voice.unheard')}
                            style={[styles.unheard, { backgroundColor: theme.color.accent }]}
                        />
                    )}
                    {heard !== null && (
                        <ChatText style={[styles.meta, styles.heard, { color: theme.color.muted }]}>{heard}</ChatText>
                    )}
                </View>
            </View>
            {cycleSpeed !== null && playAudio !== undefined && (
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.voice.speed', { speed: speedLabel })}
                    hitSlop={8}
                    onPress={() => {
                        cycleSpeed();
                    }}
                    style={[
                        styles.speed,
                        speed === 1
                            ? { borderColor: theme.color.lineStrong }
                            : { borderColor: theme.color.accent, backgroundColor: theme.color.accent },
                    ]}
                >
                    <ChatText
                        style={{
                            color: speed === 1 ? theme.color.inkSoft : theme.color.accentInk,
                            fontSize: 13,
                            fontWeight: '600',
                        }}
                    >
                        {speedLabel}
                    </ChatText>
                </Pressable>
            )}
        </View>
    );
}

/**
 * One message on a phone: the same shapes as the web bubble, drawn with React Native's core views. A long
 * press opens the message's actions, which is what a phone has instead of hovering.
 */
export function MessageBubble({
    item,
    conversation,
    position,
    senderName,
    onLongPress,
    onReact,
    onShowReactors,
    onJumpTo,
    onOpenPhoto,
    onOpenPerson,
    onRetry,
    onDiscard,
    isHighlighted = false,
}: Readonly<MessageBubbleProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone, allowStars, allowReminders, showWhoReacted, allowVoiceExtras } =
        useChatContext();
    const now = useNow();
    const { theme, capabilities } = useChatNative();
    const message = item.type === 'message' ? item.message : null;
    const pending = item.type === 'pending' ? item.pending : null;
    const isOwn = message?.isOwn ?? true;
    const body = message?.body ?? pending?.body ?? null;
    const attachments = message?.attachments ?? pending?.attachments ?? [];
    const replyTo = message?.replyTo ?? pending?.replyTo ?? null;
    const sentAt = message?.sentAt ?? pending?.createdAt ?? '';
    const isDeleted = message?.isDeleted ?? false;
    const poll = message?.poll ?? null;
    const event = message?.event ?? null;
    const checklist = message?.checklist ?? null;
    const contact = contactMessage(message);
    const remindAt = allowReminders ? (message?.remindAt ?? null) : null;
    const readState = readStateOf(item, conversation);
    // A pending message has no kind yet; what it carries says what it is.
    const KIND_OF_ATTACHMENT = {
        [ChatAttachmentKind.PHOTO]: ChatMessageKind.PHOTO,
        [ChatAttachmentKind.FILE]: ChatMessageKind.FILE,
        [ChatAttachmentKind.VOICE]: ChatMessageKind.VOICE,
    } as const;
    const firstAttachment = attachments.at(0);
    const kind =
        message?.kind ??
        (firstAttachment === undefined ? ChatMessageKind.TEXT : KIND_OF_ATTACHMENT[firstAttachment.kind]);
    const sender = message?.sender ?? null;
    const authorName = sender === null ? '' : personName(sender, translate);
    // Every bubble has a name a screen reader can say: who, when, and what, rather than "button".
    const accessibleName = t('chat.message.label', {
        name: isOwn ? t('chat.common.you') : authorName,
        time: sentAt.length > 0 ? formatMessageTime(sentAt, { locale, timeZone }) : '',
        text: messageExcerpt({ body, isDeleted, kind }, translate, CHAT_MESSAGE_MAX_LENGTH),
    });
    const openActions =
        message === null || isDeleted
            ? undefined
            : (): void => {
                  onLongPress(message);
              };
    const photos = attachments.filter((attachment) => attachment.kind === ChatAttachmentKind.PHOTO);
    const others = attachments.filter((attachment) => attachment.kind !== ChatAttachmentKind.PHOTO);

    return (
        <View style={[styles.column, isOwn ? styles.own : styles.other]}>
            {senderName !== null && (
                <ChatText style={[styles.sender, { color: theme.color.inkSoft }]}>{senderName}</ChatText>
            )}
            <Pressable
                accessibilityRole={message === null ? undefined : 'button'}
                accessibilityLabel={accessibleName}
                accessibilityHint={message === null ? undefined : t('chat.action.more')}
                // A browser has no long press worth relying on, so on the web build a tap opens the actions too.
                onPress={Platform.OS === 'web' ? openActions : undefined}
                delayLongPress={350}
                onLongPress={openActions}
                // A screen reader's double tap, which is a press, opens what everybody else holds a finger for.
                accessibilityActions={openActions === undefined ? undefined : [{ name: 'activate' }]}
                onAccessibilityAction={openActions}
                style={[
                    styles.bubble,
                    cornerStyle(isOwn, position, theme.radius.card),
                    isDeleted
                        ? { borderColor: theme.color.lineStrong, borderStyle: 'dashed', backgroundColor: 'transparent' }
                        : isOwn
                          ? { backgroundColor: theme.bubble.own, borderColor: theme.bubble.ownLine }
                          : { backgroundColor: theme.bubble.other, borderColor: theme.bubble.otherLine },
                    (pending?.status === 'sending' || pending?.status === 'waiting') && { opacity: 0.75 },
                    pending?.status === 'failed' && { borderColor: theme.color.critical },
                    // Two points of border instead of one, the extra point taken from the margin so nothing moves.
                    isHighlighted && { borderColor: theme.color.accent, borderWidth: 2, margin: -1 },
                ]}
            >
                {isDeleted ? (
                    <ChatText style={[styles.body, { color: theme.color.muted, fontStyle: 'italic' }]}>
                        {t('chat.message.deleted')}
                    </ChatText>
                ) : (
                    <>
                        {message?.isForwarded === true && (
                            <ChatText style={[styles.meta, { color: theme.color.muted, fontStyle: 'italic' }]}>
                                {`↪ ${t('chat.message.forwarded')}`}
                            </ChatText>
                        )}
                        {replyTo !== null && (
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={t('chat.message.reply-quote', {
                                    name: senderNameOf(replyTo, translate) ?? '',
                                })}
                                onPress={() => {
                                    onJumpTo(replyTo.seq);
                                }}
                                style={[
                                    styles.quote,
                                    {
                                        borderLeftColor: theme.color.accent,
                                        backgroundColor: isOwn ? theme.color.surface : theme.color.canvas,
                                    },
                                ]}
                            >
                                <ChatText style={[styles.quoteName, { color: theme.color.accent }]} numberOfLines={1}>
                                    {senderNameOf(replyTo, translate) ?? ''}
                                </ChatText>
                                <ChatText style={[styles.quoteText, { color: theme.color.muted }]} numberOfLines={2}>
                                    {replyExcerpt(replyTo, translate)}
                                </ChatText>
                            </Pressable>
                        )}
                        {photos.length > 0 && (
                            <View style={styles.photos}>
                                {photos.map((photo) => (
                                    <Pressable
                                        key={photo.id}
                                        accessibilityRole="imagebutton"
                                        accessibilityLabel={t('chat.message.open-photo')}
                                        onPress={() => {
                                            onOpenPhoto(photo, photos);
                                        }}
                                    >
                                        <Image
                                            source={{ uri: photo.thumbnailUrl ?? photo.url }}
                                            accessibilityLabel={t('chat.message.photo', {
                                                name: isOwn ? t('chat.common.you') : authorName,
                                            })}
                                            style={[styles.photo, photos.length === 1 && styles.photoSingle]}
                                        />
                                    </Pressable>
                                ))}
                            </View>
                        )}
                        {others.map((attachment) =>
                            attachment.kind === ChatAttachmentKind.VOICE ? (
                                <VoiceNote
                                    key={attachment.id}
                                    attachment={attachment}
                                    isOwn={isOwn}
                                    message={message}
                                    heard={
                                        allowVoiceExtras && message !== null
                                            ? heardText(message, conversation, translate)
                                            : null
                                    }
                                />
                            ) : (
                                <Pressable
                                    key={attachment.id}
                                    accessibilityRole="link"
                                    accessibilityLabel={t('chat.message.download', { name: attachment.fileName })}
                                    disabled={capabilities.openUrl === undefined}
                                    onPress={() => capabilities.openUrl?.(attachment.url)}
                                    style={[
                                        styles.file,
                                        { borderColor: theme.color.line, backgroundColor: theme.color.canvas },
                                    ]}
                                >
                                    <ChatText style={[styles.fileName, { color: theme.color.ink }]} numberOfLines={1}>
                                        {attachment.fileName}
                                    </ChatText>
                                    <ChatText style={[styles.meta, { color: theme.color.muted }]}>
                                        {formatByteSize(attachment.sizeBytes, locale)}
                                    </ChatText>
                                </Pressable>
                            ),
                        )}
                        {message !== null && poll !== null && (
                            <PollCard
                                message={{ ...message, poll }}
                                canVote={messagePermissions(message, conversation, new Date()).canReact}
                            />
                        )}
                        {message !== null && event !== null && <EventCard message={{ ...message, event }} />}
                        {message !== null && checklist !== null && (
                            <ChecklistCard message={{ ...message, checklist }} />
                        )}
                        {contact !== null && <ContactCard message={contact} onOpenPerson={onOpenPerson} />}
                        {body !== null &&
                            body.length > 0 &&
                            poll === null &&
                            event === null &&
                            checklist === null &&
                            contact === null && (
                                <MessageText
                                    text={body}
                                    mentions={message?.mentions ?? pending?.mentions ?? []}
                                    style={styles.body}
                                />
                            )}
                    </>
                )}
                <View style={styles.metaRow}>
                    {message?.editedAt !== null && message?.editedAt !== undefined && !isDeleted && (
                        <ChatText style={[styles.meta, { color: theme.color.faint }]}>
                            {t('chat.message.edited')}
                        </ChatText>
                    )}
                    {allowStars && message?.isStarred === true && !isDeleted && (
                        <ChatText
                            accessibilityLabel={t('chat.message.starred')}
                            style={[styles.meta, { color: theme.color.accent }]}
                        >
                            ★
                        </ChatText>
                    )}
                    {remindAt !== null && !isDeleted && (
                        <View
                            accessible
                            accessibilityLabel={t('chat.message.reminder', {
                                when: formatScheduledTime(remindAt, translate, { locale, timeZone, now }),
                            })}
                        >
                            <ClockGlyph color={theme.color.accent} size={11} />
                        </View>
                    )}
                    {sentAt.length > 0 && (
                        <ChatText style={[styles.meta, { color: theme.color.faint }]}>
                            {formatMessageTime(sentAt, { locale, timeZone })}
                        </ChatText>
                    )}
                    {readState !== null && <ReadDot state={readState} theme={theme} />}
                </View>
            </Pressable>
            {message !== null && message.reactions.length > 0 && (
                <View style={[styles.reactions, isOwn ? styles.own : styles.other]}>
                    {message.reactions.map((reaction) => (
                        <Pressable
                            key={reaction.emoji}
                            accessibilityRole="button"
                            accessibilityState={{ selected: reaction.isMine }}
                            accessibilityLabel={t('chat.reaction.count', {
                                count: reaction.count,
                                emoji: reaction.emoji,
                            })}
                            onPress={() => {
                                onReact(message.id, reaction.isMine ? null : reaction.emoji);
                            }}
                            onLongPress={
                                showWhoReacted && onShowReactors !== undefined
                                    ? (): void => {
                                          onShowReactors(message);
                                      }
                                    : undefined
                            }
                            style={[
                                styles.chip,
                                reaction.isMine
                                    ? { backgroundColor: theme.color.accentSoft, borderColor: theme.color.accentLine }
                                    : { backgroundColor: theme.color.surface, borderColor: theme.color.line },
                            ]}
                        >
                            <ChatText style={styles.chipText}>
                                {reaction.emoji}
                                {reaction.count > 1 ? ` ${reaction.count}` : ''}
                            </ChatText>
                        </Pressable>
                    ))}
                </View>
            )}
            {pending?.status === 'waiting' && (
                <View style={styles.failed}>
                    <ChatText style={[styles.meta, { color: theme.color.muted }]}>{t('chat.message.waiting')}</ChatText>
                    <Pressable
                        accessibilityRole="button"
                        onPress={() => onDiscard(pending.clientMessageId)}
                        hitSlop={8}
                    >
                        <ChatText style={[styles.metaStrong, { color: theme.color.link }]}>
                            {t('chat.message.discard')}
                        </ChatText>
                    </Pressable>
                </View>
            )}
            {pending?.status === 'failed' && (
                <View style={styles.failed}>
                    <ChatText style={[styles.meta, { color: theme.color.critical }]}>
                        {t('chat.message.failed')}
                        {pending.error === null ? '' : ` · ${describeError(pending.error, translate)}`}
                    </ChatText>
                    <Pressable accessibilityRole="button" onPress={() => onRetry(pending.clientMessageId)} hitSlop={8}>
                        <ChatText style={[styles.metaStrong, { color: theme.color.link }]}>
                            {t('chat.common.retry')}
                        </ChatText>
                    </Pressable>
                    <Pressable
                        accessibilityRole="button"
                        onPress={() => onDiscard(pending.clientMessageId)}
                        hitSlop={8}
                    >
                        <ChatText style={[styles.metaStrong, { color: theme.color.muted }]}>
                            {t('chat.message.discard')}
                        </ChatText>
                    </Pressable>
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    voiceMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6 },
    unheard: { width: 8, height: 8, borderRadius: 4 },
    heard: { flexShrink: 1 },
    speed: {
        minWidth: 42,
        height: 28,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderRadius: 14,
        paddingHorizontal: 7,
    },
    column: { maxWidth: '85%', gap: 2 },
    own: { alignSelf: 'flex-end', alignItems: 'flex-end' },
    other: { alignSelf: 'flex-start', alignItems: 'flex-start' },
    sender: { fontSize: 12, fontWeight: '600', paddingHorizontal: 4, marginBottom: 2 },
    bubble: { borderWidth: 1, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6, gap: 6 },
    body: { fontSize: 16, lineHeight: 22 },
    quote: { borderLeftWidth: 3, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
    quoteName: { fontSize: 12, fontWeight: '600' },
    quoteText: { fontSize: 14, lineHeight: 19 },
    photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
    photo: { width: 120, height: 120, borderRadius: 10 },
    photoSingle: { width: 220, height: 180 },
    file: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, minWidth: 180 },
    fileName: { fontSize: 14, fontWeight: '500' },
    voice: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 200 },
    voiceButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    voiceBody: { flex: 1, gap: 2 },
    waveform: { flexDirection: 'row', alignItems: 'center', height: 26, gap: 2 },
    bar: { flex: 1, borderRadius: 2 },
    metaRow: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 6 },
    meta: { fontSize: 11, lineHeight: 14 },
    metaStrong: { fontSize: 12, fontWeight: '600' },
    readRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
    readDot: {
        width: 13,
        height: 13,
        borderRadius: 7,
        borderWidth: 1.4,
        alignItems: 'center',
        justifyContent: 'center',
    },
    readGlyph: { fontSize: 8, lineHeight: 10, fontWeight: '700' },
    reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: -6, paddingHorizontal: 8 },
    chip: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 8, height: 24, justifyContent: 'center' },
    chipText: { fontSize: 13 },
    failed: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 12,
        alignItems: 'center',
        justifyContent: 'flex-end',
        marginTop: 2,
    },
});
