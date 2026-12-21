import type { UUID } from '@iveri/contracts';
import { CHAT_MESSAGE_MAX_LENGTH } from '@iveri/contracts/chat';
import type { ChatMention, ChatScheduledMessage } from '@iveri/contracts/chat';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { createClientMessageId } from '../client/index.js';
import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useScheduleMessage, useUpdateScheduledMessage } from '../query/index.js';
import {
    calendarDateWords,
    calendarDay,
    describeScheduleError,
    formatScheduledTime,
    instantOf,
    isFailedSchedule,
    mentionsInText,
    schedulePresets,
    scheduleTimeProblem,
    wallClockOf,
    type ChatWallClock,
} from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

const MINUTE_STEP = 5;

export type ScheduleSheetProps = {
    conversationId: UUID;
    onClose: () => void;
} & (
    | { body: string; mentions: ChatMention[]; onScheduled: () => void; editing?: undefined }
    | { editing: ChatScheduledMessage; body?: undefined; mentions?: undefined; onScheduled?: undefined }
);

/** One part of the time with a way to each side of it: the kit asks no app for a native date picker. */
function Stepper({
    name,
    value,
    onStep,
}: Readonly<{ name: string; value: string; onStep: (step: number) => void }>): React.JSX.Element {
    const t = useChatText();
    const { theme } = useChatNative();
    const c = theme.color;
    const button = (step: number, label: string, glyph: string): React.JSX.Element => (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => {
                onStep(step);
            }}
            style={({ pressed }) => [styles.step, { borderColor: c.line }, pressed && { backgroundColor: c.raised }]}
        >
            <ChatText style={{ fontSize: 20, color: c.accent }}>{glyph}</ChatText>
        </Pressable>
    );

    return (
        <View style={styles.stepper}>
            <ChatText style={[styles.caption, styles.stepName, { color: c.muted }]}>{name}</ChatText>
            {button(-1, t('chat.schedule.earlier', { name }), '−')}
            <ChatText accessibilityLiveRegion="polite" style={[styles.stepValue, { color: c.ink }]}>
                {value}
            </ChatText>
            {button(1, t('chat.schedule.later', { name }), '＋')}
        </View>
    );
}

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
    const clock = wallClockOf(at, timeZone);
    const isPending = schedule.isPending || update.isPending;
    const isEmpty = editing !== undefined && text.trim().length === 0;

    const move = (change: (clock: ChatWallClock) => Partial<ChatWallClock>): void => {
        setProblem(null);
        setAt(instantOf({ ...clock, ...change(clock) }, timeZone));
    };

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

    const pad = (value: number): string => String(value).padStart(2, '0');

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
                    <Stepper
                        name={t('chat.schedule.day')}
                        value={calendarDateWords(calendarDay(at, timeZone), translate)}
                        onStep={(step) => {
                            move(({ day }) => ({ day: day + step }));
                        }}
                    />
                    <Stepper
                        name={t('chat.schedule.hour')}
                        value={pad(clock.hour)}
                        onStep={(step) => {
                            move(({ hour }) => ({ hour: hour + step }));
                        }}
                    />
                    <Stepper
                        name={t('chat.schedule.minute')}
                        value={pad(clock.minute)}
                        onStep={(step) => {
                            move(({ minute }) => ({
                                minute:
                                    (step > 0 ? Math.floor(minute / MINUTE_STEP) : Math.ceil(minute / MINUTE_STEP)) *
                                        MINUTE_STEP +
                                    step * MINUTE_STEP,
                            }));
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
    stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    stepName: { width: 64 },
    stepValue: { flex: 1, textAlign: 'center', fontSize: 16 },
    step: { width: 44, height: 44, borderWidth: 1, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, paddingTop: 6 },
    button: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
});
