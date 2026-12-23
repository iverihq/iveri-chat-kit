import type { ChatReminder } from '@iveri/contracts/chat';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useReminders, useSetReminder } from '../query/index.js';
import {
    describeReminderError,
    formatScheduledTime,
    isReminderDue,
    starredExcerpt,
    starredHeading,
} from '../util/index.js';

import { ChatText } from './ChatText.js';
import { FolderSheetModal } from './FolderSheets.js';
import { useChatNative } from './native-context.js';
import { ReminderSheet } from './ReminderSheet.js';

function ReminderRow({
    entry,
    now,
    onOpen,
}: Readonly<{ entry: ChatReminder; now: Date; onOpen: (entry: ChatReminder) => void }>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const done = useSetReminder();
    const [isChoosing, setIsChoosing] = useState(false);
    const isDue = isReminderDue(entry, now);
    const title = starredHeading(entry, translate).title;
    const excerpt = starredExcerpt(entry, translate);
    const when = formatScheduledTime(entry.remindAt, translate, { locale, timeZone, now });
    const close = (): void => {
        setIsChoosing(false);
    };

    return (
        <View style={[styles.row, isDue && { backgroundColor: c.accentSoft }]}>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${when}. ${title}. ${excerpt}`}
                onPress={() => {
                    onOpen(entry);
                }}
                style={styles.body}
            >
                <ChatText style={[styles.caption, { color: isDue ? c.accent : c.muted, fontWeight: '600' }]}>
                    {when}
                </ChatText>
                <ChatText numberOfLines={1} style={[styles.title, { color: c.ink }]}>
                    {title}
                </ChatText>
                <ChatText numberOfLines={2} style={[styles.excerpt, { color: c.inkSoft }]}>
                    {excerpt}
                </ChatText>
            </Pressable>
            <View style={styles.actions}>
                <Pressable
                    accessibilityRole="button"
                    disabled={done.isPending}
                    onPress={() => {
                        done.mutate({ messageId: entry.messageId, remindAt: null });
                    }}
                    style={styles.action}
                >
                    <ChatText style={[styles.actionText, { color: c.accent }]}>
                        {t(isDue ? 'chat.reminder.done' : 'chat.reminder.remove')}
                    </ChatText>
                </Pressable>
                <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                        setIsChoosing(true);
                    }}
                    style={styles.action}
                >
                    <ChatText style={[styles.actionText, { color: c.inkSoft }]}>
                        {t(isDue ? 'chat.reminder.put-off' : 'chat.action.change-reminder')}
                    </ChatText>
                </Pressable>
            </View>
            {done.isError && (
                <ChatText accessibilityRole="alert" style={[styles.caption, styles.problem, { color: c.critical }]}>
                    {describeReminderError(done.error, translate)}
                </ChatText>
            )}
            {isChoosing && (
                <FolderSheetModal onClose={close}>
                    <ReminderSheet
                        messageId={entry.messageId}
                        excerpt={excerpt}
                        remindAt={entry.remindAt}
                        onClose={close}
                    />
                </FolderSheetModal>
            )}
        </View>
    );
}

/** The messages I asked to be reminded about, on a phone: those whose time has come first, then the soonest. */
export function ReminderList({ onOpen }: Readonly<{ onOpen: (entry: ChatReminder) => void }>): React.JSX.Element {
    const t = useChatText();
    const { theme } = useChatNative();
    const c = theme.color;
    const now = useNow();
    const reminders = useReminders();

    if (reminders.isLoading) {
        return (
            <ActivityIndicator accessibilityLabel={t('chat.common.loading')} color={c.accent} style={styles.center} />
        );
    }

    return (
        <FlatList
            data={reminders.data?.reminders ?? []}
            keyExtractor={(entry) => entry.messageId}
            renderItem={({ item }) => <ReminderRow entry={item} now={now} onOpen={onOpen} />}
            ListEmptyComponent={
                <View style={styles.empty}>
                    <ChatText style={[styles.emptyTitle, { color: c.ink }]}>
                        {t(reminders.isError ? 'chat.reminder.list-failed' : 'chat.reminder.mine-empty')}
                    </ChatText>
                    {reminders.isError ? (
                        <Pressable
                            accessibilityRole="button"
                            onPress={() => {
                                void reminders.refetch();
                            }}
                            style={styles.action}
                        >
                            <ChatText style={[styles.actionText, { color: c.accent }]}>
                                {t('chat.common.retry')}
                            </ChatText>
                        </Pressable>
                    ) : (
                        <ChatText style={[styles.excerpt, { color: c.muted, textAlign: 'center' }]}>
                            {t('chat.reminder.mine-empty-hint')}
                        </ChatText>
                    )}
                </View>
            }
        />
    );
}

/** Over my conversations while a reminder's time has come and I have not said it is done. Nothing otherwise. */
export function DueRemindersBar({ onOpen }: Readonly<{ onOpen: () => void }>): React.JSX.Element | null {
    const t = useChatText();
    const { translate } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const now = useNow();
    const reminders = useReminders();
    const due = (reminders.data?.reminders ?? []).filter((entry) => isReminderDue(entry, now));

    if (due.length === 0) return null;

    return (
        <Pressable
            accessibilityRole="button"
            onPress={onOpen}
            style={[styles.bar, { backgroundColor: c.accentSoft, borderRadius: theme.radius.card }]}
        >
            <ChatText style={{ fontSize: 14, fontWeight: '600', color: c.ink }}>
                {t('chat.reminder.due', { count: due.length })}
            </ChatText>
            <ChatText numberOfLines={1} style={[styles.caption, { color: c.inkSoft }]}>
                {starredExcerpt(due[0], translate)}
            </ChatText>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    row: { paddingBottom: 2 },
    body: { paddingHorizontal: 16, paddingTop: 10, gap: 2 },
    title: { fontSize: 16, fontWeight: '600' },
    excerpt: { fontSize: 14, lineHeight: 20 },
    caption: { fontSize: 12, lineHeight: 17 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, paddingHorizontal: 16 },
    action: { minHeight: 40, justifyContent: 'center' },
    actionText: { fontSize: 14, fontWeight: '600' },
    problem: { paddingHorizontal: 16, paddingBottom: 8 },
    center: { marginTop: 48 },
    empty: { alignItems: 'center', paddingHorizontal: 32, paddingVertical: 56, gap: 6 },
    emptyTitle: { fontSize: 18, fontWeight: '600', textAlign: 'center' },
    bar: { marginHorizontal: 12, marginTop: 8, paddingHorizontal: 14, paddingVertical: 10, gap: 1 },
});
