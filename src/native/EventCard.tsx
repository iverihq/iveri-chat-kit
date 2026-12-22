import type { ChatEvent, ChatMessage } from '@iveri/contracts/chat';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useAnswerEvent, useCancelEvent } from '../query/index.js';
import {
    describeEventError,
    EVENT_ANSWERS,
    EVENT_STATE_LABEL,
    eventAnswerCount,
    eventState,
    formatScheduledTime,
    reminderText,
} from '../util/index.js';

import { ChatText } from './ChatText.js';
import { EventAnswersSheet } from './EventAnswersSheet.js';
import { EventSheet } from './EventSheet.js';
import { MessageText } from './MessageText.js';
import { useChatNative } from './native-context.js';

export interface NativeEventCardProps {
    message: ChatMessage & { event: ChatEvent };
}

/** An event in a group on a phone, drawn from the same rules as the web card. */
export function EventCard({ message }: Readonly<NativeEventCardProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const now = useNow();
    const event = message.event;
    const answer = useAnswerEvent(message.conversationId);
    const cancel = useCancelEvent();
    const [open, setOpen] = useState<'answers' | 'edit' | 'cancel' | null>(null);
    const state = eventState(event, now);
    const isAhead = state === 'upcoming';
    const isCancelled = state === 'cancelled';
    const error = answer.error ?? cancel.error;
    const link = (text: string, onPress: () => void, color: string = c.muted): React.JSX.Element => (
        <Pressable accessibilityRole="button" hitSlop={6} onPress={onPress} style={styles.link}>
            <ChatText style={[styles.linkText, { color }]}>{text}</ChatText>
        </Pressable>
    );
    const close = (): void => {
        setOpen(null);
    };

    return (
        <View style={styles.card}>
            <ChatText style={[styles.eyebrow, { color: isCancelled ? c.critical : c.muted }]}>
                {t(EVENT_STATE_LABEL[state])}
            </ChatText>
            <ChatText
                style={[styles.title, { color: c.ink, textDecorationLine: isCancelled ? 'line-through' : 'none' }]}
            >
                {message.body}
            </ChatText>
            <ChatText style={[styles.text, { color: c.ink, fontWeight: '500' }]}>
                {formatScheduledTime(event.startsAt, translate, { locale, timeZone, now })}
            </ChatText>
            {event.place !== null && <MessageText text={event.place} style={[styles.text, { color: c.inkSoft }]} />}
            {event.note !== null && <MessageText text={event.note} style={[styles.text, { color: c.inkSoft }]} />}
            {isAhead && event.remindMinutesBefore !== null && (
                <ChatText style={[styles.caption, { color: c.muted }]}>
                    {t('chat.event.reminder-set', { when: reminderText(event.remindMinutesBefore, translate) })}
                </ChatText>
            )}
            {!isCancelled &&
                EVENT_ANSWERS.map((option) => {
                    const count = eventAnswerCount(event, option.answer);
                    const isMine = event.myAnswer === option.answer;
                    const isOff = !isAhead || !event.canAnswer || answer.isPending;

                    return (
                        <Pressable
                            key={option.answer}
                            accessibilityRole="button"
                            accessibilityState={{ selected: isMine, disabled: isOff }}
                            accessibilityLabel={t('chat.event.answer-with-count', {
                                answer: t(option.labelKey),
                                count,
                            })}
                            disabled={isOff}
                            onPress={() => {
                                answer.mutate({ messageId: message.id, answer: isMine ? null : option.answer });
                            }}
                            style={[
                                styles.answer,
                                {
                                    borderColor: isMine ? c.accent : c.line,
                                    backgroundColor: isMine ? c.accent : c.surface,
                                },
                            ]}
                        >
                            <ChatText style={[styles.answerText, { color: isMine ? c.accentInk : c.ink }]}>
                                {t(option.labelKey)}
                            </ChatText>
                            <ChatText style={{ fontSize: 14, color: isMine ? c.accentInk : c.muted }}>
                                {new Intl.NumberFormat(locale).format(count)}
                            </ChatText>
                        </Pressable>
                    );
                })}
            {error !== null && (
                <ChatText accessibilityRole="alert" style={[styles.caption, { color: c.critical }]}>
                    {describeEventError(error, translate)}
                </ChatText>
            )}
            <View style={styles.footer}>
                {event.goingCount + event.maybeCount + event.notGoingCount > 0 &&
                    link(
                        t('chat.event.see-answers'),
                        () => {
                            setOpen('answers');
                        },
                        c.accent,
                    )}
                {isAhead &&
                    event.canEdit &&
                    link(t('chat.event.edit'), () => {
                        setOpen('edit');
                    })}
                {isAhead &&
                    event.canCancel &&
                    open !== 'cancel' &&
                    link(t('chat.event.cancel'), () => {
                        setOpen('cancel');
                    })}
            </View>
            {open === 'cancel' && isAhead && (
                <View style={[styles.confirm, { borderTopColor: c.line }]}>
                    <ChatText style={[styles.caption, { color: c.inkSoft }]}>{t('chat.event.cancel-body')}</ChatText>
                    <View style={styles.footer}>
                        {link(
                            t('chat.event.cancel'),
                            () => {
                                close();
                                cancel.mutate(message.id);
                            },
                            c.critical,
                        )}
                        {link(t('chat.common.cancel'), close)}
                    </View>
                </View>
            )}
            {open === 'answers' && <EventAnswersSheet message={message} onClose={close} />}
            {open === 'edit' && (
                <EventSheet conversationId={message.conversationId} editing={message} onClose={close} />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    card: { gap: 6, minWidth: 220 },
    eyebrow: { fontSize: 12, fontWeight: '600' },
    title: { fontSize: 16, fontWeight: '600' },
    text: { fontSize: 14, lineHeight: 20 },
    caption: { fontSize: 12, lineHeight: 17 },
    answer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 12,
        minHeight: 42,
    },
    answerText: { flex: 1, fontSize: 14, fontWeight: '500' },
    footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 },
    link: { minHeight: 28, justifyContent: 'center' },
    linkText: { fontSize: 13, fontWeight: '600' },
    confirm: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, gap: 4 },
});
