import type { IsoDateTime, Maybe, UUID } from '@iveri/contracts';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useSetReminder } from '../query/index.js';
import { describeReminderError, formatScheduledTime, reminderPresets, reminderTimeProblem } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { DateTimeSteps } from './DateTimeSteps.js';
import { useChatNative } from './native-context.js';
import { Sheet, SheetAction } from './Sheet.js';

export interface ReminderSheetProps {
    messageId: UUID;
    excerpt: string;
    /** When I am reminded now, to change it or take it away. */
    remindAt?: Maybe<IsoDateTime>;
    onClose: () => void;
}

/** Choosing when to be reminded about a message, on a phone. Drawn inside whatever modal opened it. */
export function ReminderSheet({
    messageId,
    excerpt,
    remindAt,
    onClose,
}: Readonly<ReminderSheetProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const now = useNow();
    const reminder = useSetReminder();
    const [presets] = useState(() => reminderPresets(new Date(), timeZone));
    const current = remindAt === null || remindAt === undefined ? null : new Date(remindAt);
    // One still ahead starts at its own time; anything else at the first time offered.
    const [at, setAt] = useState<Date>(() =>
        current !== null && current.getTime() > now.getTime() ? current : presets[0].at,
    );
    const [problem, setProblem] = useState<string | null>(null);

    const save = async (wanted: Date | null): Promise<void> => {
        setProblem(null);
        try {
            await reminder.mutateAsync({ messageId, remindAt: wanted });
            onClose();
        } catch (error: unknown) {
            setProblem(describeReminderError(error, translate));
        }
    };

    const submit = (): void => {
        const key = reminderTimeProblem(at, new Date());
        if (key === null) void save(at);
        else setProblem(t(key));
    };

    return (
        <Sheet
            title={t('chat.reminder.title')}
            problem={problem}
            isLong
            actions={
                <>
                    {current !== null && (
                        <SheetAction
                            label={t('chat.reminder.remove')}
                            disabled={reminder.isPending}
                            onPress={() => {
                                void save(null);
                            }}
                        />
                    )}
                    <SheetAction label={t('chat.common.cancel')} onPress={onClose} />
                    <SheetAction
                        label={t('chat.reminder.confirm')}
                        tone="primary"
                        disabled={reminder.isPending}
                        onPress={submit}
                    />
                </>
            }
        >
            {excerpt.length > 0 && (
                <ChatText numberOfLines={3} style={[styles.preview, { backgroundColor: c.sunken, color: c.inkSoft }]}>
                    {excerpt}
                </ChatText>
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
            <ChatText style={[styles.caption, { color: c.muted }]}>{t('chat.reminder.hint')}</ChatText>
        </Sheet>
    );
}

const styles = StyleSheet.create({
    label: { fontSize: 14, fontWeight: '600', paddingTop: 4 },
    caption: { fontSize: 13, lineHeight: 18 },
    preview: { borderRadius: 10, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
    preset: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
});
