import type { UUID } from '@iveri/contracts';
import { CHAT_MESSAGE_MAX_LENGTH } from '@iveri/contracts/chat';
import type { ChatMention, ChatScheduledMessage } from '@iveri/contracts/chat';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { createClientMessageId } from '../client/index.js';
import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useScheduleMessage, useUpdateScheduledMessage } from '../query/index.js';
import {
    describeScheduleError,
    formatScheduledTime,
    isFailedSchedule,
    mentionsInText,
    schedulePresets,
    scheduleTimeProblem,
} from '../util/index.js';

import { ChatText } from './ChatText.js';
import { DateTimeSteps } from './DateTimeSteps.js';
import { useChatNative } from './native-context.js';

export type ScheduleSheetProps = {
    conversationId: UUID;
    onClose: () => void;
} & (
    | { body: string; mentions: ChatMention[]; onScheduled: () => void; editing?: undefined }
    | { editing: ChatScheduledMessage; body?: undefined; mentions?: undefined; onScheduled?: undefined }
);

/** Choosing when a message goes out, on a phone: the web dialog's rules, with steps in place of a calendar field. */
export function ScheduleSheet(props: Readonly<ScheduleSheetProps>): React.JSX.Element {
    const { conversationId, onClose, editing } = props;
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const now = useNow();
    const schedule = useScheduleMessage(conversationId);
    const update = useUpdateScheduledMessage(conversationId);
    const [presets] = useState(() => schedulePresets(now, timeZone));
    // One still waiting starts at its own time; anything else starts at the first time offered.
    const [at, setAt] = useState<Date>(() =>
        editing !== undefined && !isFailedSchedule(editing) ? new Date(editing.sendAt) : presets[0].at,
    );
    const [text, setText] = useState(editing?.body ?? '');
    const [problem, setProblem] = useState<string | null>(null);
    const [clientMessageId] = useState(createClientMessageId);
    const isPending = schedule.isPending || update.isPending;
    const isEmpty = editing !== undefined && text.trim().length === 0;

    const submit = async (): Promise<void> => {
        const key = scheduleTimeProblem(at, new Date());
        if (key !== null) {
            setProblem(t(key));

            return;
        }
        setProblem(null);
        try {
            if (editing === undefined) {
                await schedule.mutateAsync({
                    clientMessageId,
                    body: props.body,
                    sendAt: at.toISOString(),
                    mentionUserIds: props.mentions.map((mention) => mention.userId),
                });
                props.onScheduled();
            } else {
                const body = text.trim();
                await update.mutateAsync({
                    scheduledMessageId: editing.id,
                    body,
                    sendAt: at.toISOString(),
                    mentionUserIds: mentionsInText(body, editing.mentions).map((mention) => mention.userId),
                });
            }
            onClose();
        } catch (error: unknown) {
            setProblem(describeScheduleError(error, translate));
        }
    };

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
                <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                    <ChatText style={[styles.title, { color: c.ink }]}>
                        {t(editing === undefined ? 'chat.schedule.open' : 'chat.schedule.edit-title')}
                    </ChatText>
                    {editing === undefined ? (
                        <ChatText
                            numberOfLines={3}
                            style={[styles.preview, { backgroundColor: c.sunken, color: c.inkSoft }]}
                        >
                            {props.body}
                        </ChatText>
                    ) : (
                        <TextInput
                            value={text}
                            onChangeText={setText}
                            multiline
                            maxLength={CHAT_MESSAGE_MAX_LENGTH}
                            accessibilityLabel={t('chat.composer.label')}
                            style={[styles.input, { borderColor: c.line, color: c.ink }]}
                        />
                    )}
                    {presets.map((preset) => {
                        const isChosen = preset.at.getTime() === at.getTime();

                        return (
                            <Pressable
                                key={preset.key}
                                accessibilityRole="button"
                                accessibilityState={{ selected: isChosen }}
                                onPress={() => {
                                    setProblem(null);
                                    setAt(preset.at);
                                }}
                                style={[
                                    styles.preset,
                                    {
                                        borderColor: isChosen ? c.accent : c.line,
                                        backgroundColor: isChosen ? c.accentSoft : c.surface,
                                    },
                                ]}
                            >
                                <ChatText style={{ color: c.ink, fontSize: 15, fontWeight: '500' }}>
                                    {t(preset.labelKey)}
                                </ChatText>
                                <ChatText style={[styles.caption, { color: c.muted }]}>
                                    {formatScheduledTime(preset.at.toISOString(), translate, { locale, timeZone, now })}
                                </ChatText>
                            </Pressable>
                        );
                    })}
                    <ChatText style={[styles.label, { color: c.ink }]}>{t('chat.schedule.custom')}</ChatText>
                    <DateTimeSteps
                        at={at}
                        onChange={(next) => {
                            setProblem(null);
                            setAt(next);
                        }}
                    />
                    <ChatText style={[styles.caption, { color: c.muted }]}>{t('chat.schedule.hint')}</ChatText>
                    {problem !== null && (
                        <ChatText accessibilityRole="alert" style={{ color: c.critical, fontSize: 14 }}>
                            {problem}
                        </ChatText>
                    )}
                    <View style={styles.actions}>
                        <Pressable accessibilityRole="button" onPress={onClose} style={styles.button}>
                            <ChatText style={{ color: c.ink, fontSize: 16 }}>{t('chat.common.cancel')}</ChatText>
                        </Pressable>
                        <Pressable
                            accessibilityRole="button"
                            accessibilityState={{ disabled: isPending || isEmpty }}
                            disabled={isPending || isEmpty}
                            onPress={() => {
                                void submit();
                            }}
                            style={[
                                styles.button,
                                { backgroundColor: c.accent, opacity: isPending || isEmpty ? 0.5 : 1 },
                            ]}
                        >
                            <ChatText style={{ color: c.accentInk, fontSize: 16, fontWeight: '600' }}>
                                {t(editing === undefined ? 'chat.schedule.confirm' : 'chat.common.save')}
                            </ChatText>
                        </Pressable>
                    </View>
                </ScrollView>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    scrim: { flex: 1, backgroundColor: 'rgba(17, 23, 41, 0.4)' },
    sheet: { maxHeight: '88%' },
    body: { padding: 20, gap: 10 },
    title: { fontSize: 18, fontWeight: '600' },
    label: { fontSize: 14, fontWeight: '600', paddingTop: 4 },
    caption: { fontSize: 13 },
    preview: { borderRadius: 10, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
    input: {
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontSize: 15,
        minHeight: 72,
        textAlignVertical: 'top',
    },
    preset: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
    actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, paddingTop: 6 },
    button: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
});
