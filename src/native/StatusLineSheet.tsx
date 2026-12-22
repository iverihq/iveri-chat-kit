import type { Nullable } from '@iveri/contracts';
import { CHAT_STATUS_LINE_MAX_LENGTH } from '@iveri/contracts/chat';
import type { ChatStatusLine } from '@iveri/contracts/chat';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useSetStatusLine } from '../query/index.js';
import {
    describeStatusLineError,
    formatScheduledTime,
    fromDateTimeInput,
    STATUS_LINE_ENDS,
    STATUS_LINE_PRESETS,
    statusLineDraftOf,
    statusLineEmojis,
    statusLineEnd,
    statusLineProblem,
    statusLineRequestOf,
    toDateTimeInput,
    type ChatStatusLineDraft,
} from '../util/index.js';

import { ChatText } from './ChatText.js';
import { ChoiceChips } from './ChoiceChips.js';
import { DateTimeSteps } from './DateTimeSteps.js';
import { FolderSheetModal } from './FolderSheets.js';
import { useChatNative } from './native-context.js';
import { Sheet, SheetAction } from './Sheet.js';

export interface StatusLineSheetProps {
    /** The one in force now, or null. */
    current: Nullable<ChatStatusLine>;
    onClose: () => void;
}

/** Writing my status on a phone: the web dialog's rules. */
export function StatusLineSheet({ current, onClose }: Readonly<StatusLineSheetProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const now = useNow();
    const save = useSetStatusLine();
    const [draft, setDraft] = useState<ChatStatusLineDraft>(() => statusLineDraftOf(current, now, timeZone));
    const [problem, setProblem] = useState<string | null>(null);
    const ends = draft.end === 'custom' ? null : statusLineEnd(draft, now, timeZone);

    const change = (part: Partial<ChatStatusLineDraft>): void => {
        setProblem(null);
        setDraft((before) => ({ ...before, ...part }));
    };

    const send = async (line: Parameters<typeof save.mutateAsync>[0]): Promise<void> => {
        setProblem(null);
        try {
            await save.mutateAsync(line);
            onClose();
        } catch (error: unknown) {
            setProblem(describeStatusLineError(error, translate));
        }
    };

    const submit = (): void => {
        const at = new Date();
        const found = statusLineProblem(draft, at, timeZone);
        if (found === null) void send(statusLineRequestOf(draft, at, timeZone));
        else setProblem(t(found.key, found.values));
    };

    const label = (text: string): React.JSX.Element => (
        <ChatText style={[styles.label, { color: c.ink }]}>{text}</ChatText>
    );

    return (
        <FolderSheetModal onClose={onClose}>
            <Sheet
                isLong
                title={t('chat.status-line.title')}
                problem={problem}
                actions={
                    <>
                        {current !== null && (
                            <SheetAction
                                label={t('chat.status-line.clear')}
                                disabled={save.isPending}
                                onPress={() => {
                                    void send(null);
                                }}
                            />
                        )}
                        <SheetAction label={t('chat.common.cancel')} onPress={onClose} />
                        <SheetAction
                            tone="primary"
                            label={t('chat.common.save')}
                            disabled={save.isPending}
                            onPress={submit}
                        />
                    </>
                }
            >
                {label(t('chat.status-line.field.text'))}
                <TextInput
                    value={draft.text}
                    maxLength={CHAT_STATUS_LINE_MAX_LENGTH}
                    autoComplete="off"
                    accessibilityLabel={t('chat.status-line.field.text')}
                    onChangeText={(text) => {
                        change({ text });
                    }}
                    style={[styles.input, { borderColor: c.line, color: c.ink }]}
                />
                <ChatText style={[styles.caption, { color: c.muted }]}>{t('chat.status-line.hint')}</ChatText>
                {label(t('chat.status-line.field.emoji'))}
                <View style={styles.wrap}>
                    {statusLineEmojis(draft.emoji).map((emoji) => {
                        const isChosen = draft.emoji === emoji;

                        return (
                            <Pressable
                                key={emoji}
                                accessibilityRole="button"
                                accessibilityLabel={emoji}
                                accessibilityState={{ selected: isChosen }}
                                onPress={() => {
                                    change({ emoji: isChosen ? '' : emoji });
                                }}
                                style={[
                                    styles.emoji,
                                    {
                                        borderColor: isChosen ? c.accent : c.line,
                                        backgroundColor: isChosen ? c.accentSoft : c.surface,
                                    },
                                ]}
                            >
                                <ChatText style={{ fontSize: 22 }}>{emoji}</ChatText>
                            </Pressable>
                        );
                    })}
                </View>
                {label(t('chat.status-line.suggestions'))}
                <View style={styles.wrap}>
                    {STATUS_LINE_PRESETS.map((preset) => (
                        <Pressable
                            key={preset.textKey}
                            accessibilityRole="button"
                            onPress={() => {
                                change({ emoji: preset.emoji, text: t(preset.textKey), end: preset.end });
                            }}
                            style={[styles.preset, { borderColor: c.line }]}
                        >
                            <ChatText style={{ fontSize: 15, color: c.ink }}>
                                {`${preset.emoji} ${t(preset.textKey)}`}
                            </ChatText>
                        </Pressable>
                    ))}
                </View>
                {label(t('chat.status-line.field.end'))}
                <ChoiceChips
                    label={t('chat.status-line.field.end')}
                    options={STATUS_LINE_ENDS.map(({ end, labelKey }) => ({
                        key: end,
                        value: end,
                        label: t(labelKey),
                    }))}
                    value={draft.end}
                    onChange={(end) => {
                        change({ end });
                    }}
                />
                {draft.end === 'custom' && (
                    <DateTimeSteps
                        at={fromDateTimeInput(draft.customUntil, timeZone) ?? now}
                        onChange={(at) => {
                            change({ customUntil: toDateTimeInput(at, timeZone) });
                        }}
                    />
                )}
                {ends !== null && (
                    <ChatText style={[styles.caption, { color: c.muted }]}>
                        {t('chat.status-line.until', {
                            when: formatScheduledTime(ends.toISOString(), translate, { locale, timeZone, now }),
                        })}
                    </ChatText>
                )}
            </Sheet>
        </FolderSheetModal>
    );
}

const styles = StyleSheet.create({
    label: { fontSize: 14, fontWeight: '600', paddingTop: 4 },
    caption: { fontSize: 13, lineHeight: 18 },
    input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
    wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    emoji: { width: 44, height: 44, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    preset: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, minHeight: 40, justifyContent: 'center' },
});
