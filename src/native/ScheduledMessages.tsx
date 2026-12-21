import type { UUID } from '@iveri/contracts';
import type { ChatConversation, ChatScheduledMessage } from '@iveri/contracts/chat';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useCancelScheduledMessage, useScheduledMessages, useSendScheduledNow } from '../query/index.js';
import {
    describeError,
    formatScheduledTime,
    isFailedSchedule,
    scheduledCounts,
    scheduledFailureText,
} from '../util/index.js';

import { ChatText } from './ChatText.js';
import { ClockGlyph } from './ClockGlyph.js';
import { useChatNative } from './native-context.js';
import { ScheduleSheet } from './ScheduleSheet.js';

function ScheduledRow({
    message,
    conversationId,
    canSend,
    onEdit,
}: Readonly<{
    message: ChatScheduledMessage;
    conversationId: UUID;
    canSend: boolean;
    onEdit: () => void;
}>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const now = useNow();
    const sendNow = useSendScheduledNow(conversationId);
    const cancel = useCancelScheduledMessage(conversationId);
    // Asked here rather than in an alert of the platform's, which React Native has none of on the web.
    const [isDeleting, setIsDeleting] = useState(false);
    const hasFailed = isFailedSchedule(message);
    const when = formatScheduledTime(message.sendAt, translate, { locale, timeZone, now });
    const problem = sendNow.error ?? cancel.error;
    const action = (label: string, run: () => void, isDanger = false): React.JSX.Element => (
        <Pressable
            key={label}
            accessibilityRole="button"
            disabled={sendNow.isPending || cancel.isPending}
            onPress={run}
            style={[styles.action, { borderColor: c.line, backgroundColor: c.surface }]}
        >
            <ChatText style={{ fontSize: 14, fontWeight: '500', color: isDanger ? c.critical : c.ink }}>
                {label}
            </ChatText>
        </Pressable>
    );

    return (
        <View
            style={[
                styles.row,
                {
                    borderColor: hasFailed ? c.critical : c.line,
                    backgroundColor: hasFailed ? c.criticalSoft : c.canvas,
                },
            ]}
        >
            <ChatText style={[styles.when, { color: hasFailed ? c.critical : c.inkSoft }]}>
                {hasFailed ? `${t('chat.schedule.not-sent')} · ${when}` : when}
            </ChatText>
            <ChatText numberOfLines={6} style={{ color: c.ink, fontSize: 16, lineHeight: 22 }}>
                {message.body}
            </ChatText>
            {hasFailed && (
                <ChatText style={{ color: c.inkSoft, fontSize: 14 }}>
                    {scheduledFailureText(message, translate)}
                </ChatText>
            )}
            {problem !== null && (
                <ChatText accessibilityRole="alert" style={{ color: c.critical, fontSize: 14 }}>
                    {describeError(problem, translate)}
                </ChatText>
            )}
            {isDeleting ? (
                <>
                    <ChatText style={{ color: c.ink, fontSize: 14 }}>
                        {`${t('chat.schedule.delete-title')} ${t('chat.schedule.delete-body')}`}
                    </ChatText>
                    <View style={styles.actions}>
                        {action(t('chat.common.cancel'), () => {
                            setIsDeleting(false);
                        })}
                        {action(
                            t('chat.schedule.delete'),
                            () => {
                                cancel.mutate(message.id);
                            },
                            true,
                        )}
                    </View>
                </>
            ) : (
                <View style={styles.actions}>
                    {canSend &&
                        action(t('chat.schedule.send-now'), () => {
                            sendNow.mutate(message.id);
                        })}
                    {canSend && action(t(hasFailed ? 'chat.schedule.new-time' : 'chat.schedule.edit'), onEdit)}
                    {action(
                        t('chat.schedule.delete'),
                        () => {
                            setIsDeleting(true);
                        },
                        true,
                    )}
                </View>
            )}
        </View>
    );
}

function ScheduledList({
    conversation,
    onClose,
}: Readonly<{ conversation: ChatConversation; onClose: () => void }>): React.JSX.Element {
    const t = useChatText();
    const { theme } = useChatNative();
    const c = theme.color;
    const scheduled = useScheduledMessages(conversation.id);
    const [editing, setEditing] = useState<ChatScheduledMessage | null>(null);
    const messages = scheduled.data?.messages ?? [];

    // iOS shows one modal at a time, so changing one stands in the list's place and gives it back when it closes.
    if (editing !== null) {
        return (
            <ScheduleSheet
                conversationId={conversation.id}
                editing={editing}
                onClose={() => {
                    setEditing(null);
                }}
            />
        );
    }

    return (
        <Modal visible transparent animationType="slide" onRequestClose={onClose}>
            <Pressable accessibilityLabel={t('chat.common.close')} style={styles.scrim} onPress={onClose} />
            <View
                style={[
                    styles.sheet,
                    {
                        backgroundColor: c.surface,
                        borderTopLeftRadius: theme.radius.panel,
                        borderTopRightRadius: theme.radius.panel,
                    },
                ]}
            >
                <View style={styles.sheetHead}>
                    <ChatText style={[styles.title, { color: c.ink }]}>{t('chat.schedule.list-title')}</ChatText>
                    <Pressable accessibilityRole="button" onPress={onClose} hitSlop={10}>
                        <ChatText style={{ color: c.accent, fontSize: 16 }}>{t('chat.common.close')}</ChatText>
                    </Pressable>
                </View>
                <ScrollView contentContainerStyle={styles.list}>
                    {scheduled.isPending && (
                        <ActivityIndicator accessibilityLabel={t('chat.common.loading')} color={c.accent} />
                    )}
                    {scheduled.isError && messages.length === 0 && (
                        <Pressable accessibilityRole="button" onPress={() => void scheduled.refetch()}>
                            <ChatText style={{ color: c.inkSoft, textAlign: 'center' }}>
                                {t('chat.schedule.list-failed')}
                            </ChatText>
                            <ChatText style={{ color: c.accent, textAlign: 'center', fontWeight: '600' }}>
                                {t('chat.common.retry')}
                            </ChatText>
                        </Pressable>
                    )}
                    {scheduled.isSuccess && messages.length === 0 && (
                        <ChatText style={{ color: c.muted, textAlign: 'center' }}>
                            {t('chat.schedule.list-empty')}
                        </ChatText>
                    )}
                    {messages.map((message) => (
                        <ScheduledRow
                            key={message.id}
                            message={message}
                            conversationId={conversation.id}
                            canSend={conversation.canSend}
                            onEdit={() => {
                                setEditing(message);
                            }}
                        />
                    ))}
                </ScrollView>
            </View>
        </Modal>
    );
}

/** Over the composer on a phone: what waits to go out here, or that some did not. The web `ScheduledBar`'s rules. */
export function ScheduledBar({ conversation }: Readonly<{ conversation: ChatConversation }>): React.JSX.Element | null {
    const t = useChatText();
    const { allowScheduledMessages } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const [isOpen, setIsOpen] = useState(false);
    const { waiting, failed } = scheduledCounts(conversation);

    if (!allowScheduledMessages || (waiting + failed === 0 && !isOpen)) return null;

    const tint = failed > 0 ? c.critical : c.accent;

    return (
        <>
            {waiting + failed > 0 && (
                <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                        setIsOpen(true);
                    }}
                    style={[
                        styles.bar,
                        {
                            backgroundColor: failed > 0 ? c.criticalSoft : c.surface,
                            borderTopColor: failed > 0 ? c.critical : c.line,
                        },
                    ]}
                >
                    <ClockGlyph color={tint} size={16} />
                    <ChatText style={[styles.barText, { color: tint }]}>
                        {failed > 0
                            ? t('chat.schedule.bar-failed', { count: failed })
                            : t('chat.schedule.bar', { count: waiting })}
                    </ChatText>
                </Pressable>
            )}
            {isOpen && (
                <ScheduledList
                    conversation={conversation}
                    onClose={() => {
                        setIsOpen(false);
                    }}
                />
            )}
        </>
    );
}

const styles = StyleSheet.create({
    bar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 44,
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderTopWidth: StyleSheet.hairlineWidth,
    },
    barText: { flexShrink: 1, fontSize: 14, fontWeight: '500' },
    scrim: { flex: 1, backgroundColor: 'rgba(17, 23, 41, 0.4)' },
    sheet: { maxHeight: '88%' },
    sheetHead: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 20,
        paddingTop: 20,
        paddingBottom: 4,
    },
    title: { flex: 1, fontSize: 18, fontWeight: '600' },
    list: { padding: 20, gap: 10 },
    row: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
    when: { fontSize: 13, fontWeight: '600' },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    action: { minHeight: 40, justifyContent: 'center', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12 },
});
