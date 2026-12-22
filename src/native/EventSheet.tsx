import type { UUID } from '@iveri/contracts';
import {
    CHAT_EVENT_NOTE_MAX_LENGTH,
    CHAT_EVENT_PLACE_MAX_LENGTH,
    CHAT_EVENT_REMINDER_MINUTES,
    CHAT_EVENT_TITLE_MAX_LENGTH,
} from '@iveri/contracts/chat';
import type { ChatEvent, ChatMessage } from '@iveri/contracts/chat';
import { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';

import { createClientMessageId } from '../client/index.js';
import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useSendEvent, useUpdateEvent } from '../query/index.js';
import {
    describeEventError,
    eventChangesOf,
    eventDraftOf,
    eventDraftProblem,
    eventRequestOf,
    fromDateTimeInput,
    isReminderTooLate,
    newEventDraft,
    reminderText,
    toDateTimeInput,
    type ChatEventDraft,
} from '../util/index.js';

import { ChatText } from './ChatText.js';
import { ChoiceChips } from './ChoiceChips.js';
import { DateTimeSteps } from './DateTimeSteps.js';
import { FolderSheetModal } from './FolderSheets.js';
import { useChatNative } from './native-context.js';
import { Sheet, SheetAction } from './Sheet.js';

export interface EventSheetProps {
    conversationId: UUID;
    /** The event being changed; a new one without it. */
    editing?: ChatMessage & { event: ChatEvent };
    onClose: () => void;
}

/** Writing an event for a group on a phone, or changing one: the web dialog's rules, the start in steps. */
export function EventSheet({ conversationId, editing, onClose }: Readonly<EventSheetProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, timeZone } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const now = useNow();
    const send = useSendEvent(conversationId);
    const update = useUpdateEvent();
    const [draft, setDraft] = useState<ChatEventDraft>(() =>
        editing === undefined
            ? newEventDraft(now, timeZone)
            : eventDraftOf(editing.body ?? '', editing.event, timeZone),
    );
    const [problem, setProblem] = useState<string | null>(null);
    const [clientMessageId] = useState(createClientMessageId);
    const isPending = send.isPending || update.isPending;

    const change = (part: Partial<ChatEventDraft>): void => {
        setProblem(null);
        setDraft((current) => ({ ...current, ...part }));
    };

    const submit = async (): Promise<void> => {
        const found = eventDraftProblem(draft, new Date(), timeZone);
        if (found !== null) {
            setProblem(t(found.key, found.values));

            return;
        }
        setProblem(null);
        try {
            if (editing === undefined) {
                await send.mutateAsync({ clientMessageId, ...eventRequestOf(draft, timeZone) });
            } else {
                const changes = eventChangesOf(draft, { title: editing.body ?? '', event: editing.event }, timeZone);
                if (Object.keys(changes).length > 0) await update.mutateAsync({ messageId: editing.id, ...changes });
            }
            onClose();
        } catch (error: unknown) {
            setProblem(describeEventError(error, translate));
        }
    };

    const label = (text: string): React.JSX.Element => (
        <ChatText style={[styles.label, { color: c.ink }]}>{text}</ChatText>
    );
    const field = (
        name: string,
        value: string,
        maxLength: number,
        onChangeText: (value: string) => void,
        isLong = false,
    ): React.JSX.Element => (
        <>
            {label(name)}
            <TextInput
                value={value}
                maxLength={maxLength}
                multiline={isLong}
                autoComplete="off"
                accessibilityLabel={name}
                onChangeText={onChangeText}
                style={[styles.input, isLong && styles.note, { borderColor: c.line, color: c.ink }]}
            />
        </>
    );

    return (
        <FolderSheetModal onClose={onClose}>
            <Sheet
                isLong
                title={t(editing === undefined ? 'chat.event.create.title' : 'chat.event.edit-title')}
                problem={problem}
                actions={
                    <>
                        <SheetAction label={t('chat.common.cancel')} onPress={onClose} />
                        <SheetAction
                            tone="primary"
                            label={t(editing === undefined ? 'chat.event.create.send' : 'chat.common.save')}
                            disabled={isPending}
                            onPress={() => {
                                void submit();
                            }}
                        />
                    </>
                }
            >
                {field(t('chat.event.field.title'), draft.title, CHAT_EVENT_TITLE_MAX_LENGTH, (title) => {
                    change({ title });
                })}
                {label(t('chat.schedule.custom'))}
                <DateTimeSteps
                    withWeeks
                    at={fromDateTimeInput(draft.startsAt, timeZone) ?? now}
                    onChange={(at) => {
                        change({ startsAt: toDateTimeInput(at, timeZone) });
                    }}
                />
                <ChatText style={[styles.caption, { color: c.muted }]}>{t('chat.event.field.time-hint')}</ChatText>
                {field(t('chat.event.field.place'), draft.place, CHAT_EVENT_PLACE_MAX_LENGTH, (place) => {
                    change({ place });
                })}
                {field(
                    t('chat.event.field.note'),
                    draft.note,
                    CHAT_EVENT_NOTE_MAX_LENGTH,
                    (note) => {
                        change({ note });
                    },
                    true,
                )}
                {label(t('chat.event.field.reminder'))}
                <ChoiceChips
                    label={t('chat.event.field.reminder')}
                    options={[null, ...CHAT_EVENT_REMINDER_MINUTES].map((minutes) => ({
                        key: String(minutes),
                        value: minutes,
                        label: reminderText(minutes, translate),
                    }))}
                    value={draft.remindMinutesBefore}
                    onChange={(remindMinutesBefore) => {
                        change({ remindMinutesBefore });
                    }}
                />
                {isReminderTooLate(draft, now, timeZone) && (
                    <ChatText style={[styles.caption, { color: c.inkSoft }]}>{t('chat.event.reminder-late')}</ChatText>
                )}
                {editing !== undefined && (
                    <ChatText style={[styles.caption, { color: c.muted }]}>{t('chat.event.edit-hint')}</ChatText>
                )}
            </Sheet>
        </FolderSheetModal>
    );
}

const styles = StyleSheet.create({
    label: { fontSize: 14, fontWeight: '600', paddingTop: 4 },
    caption: { fontSize: 13, lineHeight: 18 },
    input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
    note: { minHeight: 76, textAlignVertical: 'top' },
});
