import type { Maybe, UUID } from '@iveri/contracts';
import type { ChatEventEntry } from '@iveri/contracts/chat';
import { Pressable, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useEvents } from '../query/index.js';
import {
    conversationHeading,
    EVENT_ANSWERS,
    EVENT_STATE_LABEL,
    eventState,
    formatScheduledTime,
} from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

export interface NativeEventListProps {
    /** One group's events; mine from every group without it. */
    conversationId?: Maybe<UUID>;
    /** Opens the conversation at the event. Without it the list is only read. */
    onOpen?: (entry: ChatEventEntry) => void;
}

/** Events still to come on a phone, soonest first: one group's, or mine from every group. At most a few dozen rows. */
export function EventList({ conversationId, onOpen }: Readonly<NativeEventListProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const now = useNow();
    const events = useEvents(conversationId);
    const isMine = conversationId === null || conversationId === undefined;

    if (events.isError) {
        return (
            <View style={styles.message}>
                <ChatText accessibilityRole="alert" style={[styles.text, { color: c.inkSoft }]}>
                    {t('chat.event.list-failed')}
                </ChatText>
                <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                        void events.refetch();
                    }}
                    style={styles.retry}
                >
                    <ChatText style={{ fontSize: 15, fontWeight: '600', color: c.accent }}>
                        {t('chat.common.retry')}
                    </ChatText>
                </Pressable>
            </View>
        );
    }

    if (events.data === undefined) {
        return (
            <View style={styles.message}>
                <ChatText style={[styles.text, { color: c.muted }]}>{t('chat.common.loading')}</ChatText>
            </View>
        );
    }

    if (events.data.events.length === 0) {
        return isMine ? (
            <View style={styles.empty}>
                <ChatText style={[styles.emptyTitle, { color: c.ink }]}>{t('chat.event.mine-empty')}</ChatText>
                <ChatText style={[styles.text, { color: c.muted, textAlign: 'center' }]}>
                    {t('chat.event.mine-empty-hint')}
                </ChatText>
            </View>
        ) : (
            <View style={styles.message}>
                <ChatText style={[styles.text, { color: c.muted }]}>{t('chat.event.group-empty')}</ChatText>
            </View>
        );
    }

    return (
        <View>
            {events.data.events.map((entry) => {
                const state = eventState(entry.event, now);
                const answer = EVENT_ANSWERS.find((option) => option.answer === entry.event.myAnswer);

                return (
                    <Pressable
                        key={entry.messageId}
                        accessibilityRole={onOpen === undefined ? undefined : 'button'}
                        disabled={onOpen === undefined}
                        onPress={() => {
                            onOpen?.(entry);
                        }}
                        style={({ pressed }) => [styles.row, pressed && { backgroundColor: c.raised }]}
                    >
                        <ChatText
                            numberOfLines={2}
                            style={[
                                styles.title,
                                { color: c.ink, textDecorationLine: state === 'cancelled' ? 'line-through' : 'none' },
                            ]}
                        >
                            {entry.title}
                        </ChatText>
                        <ChatText style={[styles.text, { color: c.inkSoft }]}>
                            {formatScheduledTime(entry.event.startsAt, translate, { locale, timeZone, now })}
                        </ChatText>
                        {isMine && (
                            <ChatText numberOfLines={1} style={[styles.caption, { color: c.muted }]}>
                                {conversationHeading(entry.conversation, translate).title}
                            </ChatText>
                        )}
                        <ChatText style={[styles.caption, { color: state === 'cancelled' ? c.critical : c.muted }]}>
                            {state === 'upcoming'
                                ? t(answer?.labelKey ?? 'chat.event.not-answered')
                                : t(EVENT_STATE_LABEL[state])}
                        </ChatText>
                    </Pressable>
                );
            })}
        </View>
    );
}

const styles = StyleSheet.create({
    row: { gap: 2, paddingHorizontal: 16, paddingVertical: 10 },
    title: { fontSize: 16, fontWeight: '600' },
    text: { fontSize: 14, lineHeight: 20 },
    caption: { fontSize: 12, lineHeight: 17 },
    message: { paddingHorizontal: 16, paddingVertical: 12, alignItems: 'flex-start' },
    retry: { paddingVertical: 10 },
    empty: { alignItems: 'center', paddingHorizontal: 32, paddingVertical: 56, gap: 6 },
    emptyTitle: { fontSize: 18, fontWeight: '600', textAlign: 'center' },
});
