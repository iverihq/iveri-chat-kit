import type { UUID } from '@iveri/contracts';
import {
    CHAT_EVENT_NOTE_MAX_LENGTH,
    CHAT_EVENT_PLACE_MAX_LENGTH,
    CHAT_EVENT_REMINDER_MINUTES,
    CHAT_EVENT_TITLE_MAX_LENGTH,
} from '@iveri/contracts/chat';
import type { ChatEvent, ChatMessage } from '@iveri/contracts/chat';
import { useId, useState, type ReactNode } from 'react';

import { createClientMessageId } from '../client/index.js';
import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useSendEvent, useUpdateEvent } from '../query/index.js';
import {
    describeEventError,
    eventChangesOf,
    eventDraftOf,
    eventDraftProblem,
    eventRequestOf,
    isReminderTooLate,
    newEventDraft,
    reminderText,
    toDateTimeInput,
    type ChatEventDraft,
} from '../util/index.js';

import { ChatDialog } from './ChatDialog.js';
import { cn, PRIMARY_BUTTON, QUIET_BUTTON, TEXT_INPUT } from './style.js';

export interface EventDialogProps {
    conversationId: UUID;
    /** The event being changed; a new one without it. */
    editing?: ChatMessage & { event: ChatEvent };
    onClose: () => void;
}

const NO_REMINDER = 'none';

function Field({
    id,
    label,
    children,
}: Readonly<{ id: string; label: string; children: ReactNode }>): React.JSX.Element {
    return (
        <div className="flex flex-col gap-1.5">
            <label htmlFor={id} className="text-label font-semibold text-chat-ink">
                {label}
            </label>
            {children}
        </div>
    );
}

/** Writing an event for a group, or changing one. The start is this device's clock; `chat-api` keeps the instant. */
export function EventDialog({ conversationId, editing, onClose }: Readonly<EventDialogProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, timeZone } = useChatContext();
    const now = useNow();
    const send = useSendEvent(conversationId);
    const update = useUpdateEvent();
    const id = useId();
    const [openedAt] = useState(now);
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
        if (isPending) return;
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

    return (
        <ChatDialog
            title={t(editing === undefined ? 'chat.event.create.title' : 'chat.event.edit-title')}
            onClose={onClose}
            footer={
                <>
                    <button type="button" className={QUIET_BUTTON} onClick={onClose}>
                        {t('chat.common.cancel')}
                    </button>
                    <button type="submit" form={`${id}-form`} className={PRIMARY_BUTTON} disabled={isPending}>
                        {t(editing === undefined ? 'chat.event.create.send' : 'chat.common.save')}
                    </button>
                </>
            }
        >
            <form
                id={`${id}-form`}
                // Its own words for what is missing, in the reader's language, rather than the browser's.
                noValidate
                className="flex flex-col gap-4 pt-1"
                onSubmit={(event) => {
                    event.preventDefault();
                    void submit();
                }}
            >
                <Field id={`${id}-title`} label={t('chat.event.field.title')}>
                    <input
                        id={`${id}-title`}
                        value={draft.title}
                        maxLength={CHAT_EVENT_TITLE_MAX_LENGTH}
                        autoFocus
                        autoComplete="off"
                        onChange={(event) => {
                            change({ title: event.target.value });
                        }}
                        className={cn(TEXT_INPUT, 'min-h-11')}
                    />
                </Field>
                <Field id={`${id}-start`} label={t('chat.schedule.custom')}>
                    <input
                        id={`${id}-start`}
                        type="datetime-local"
                        value={draft.startsAt}
                        min={toDateTimeInput(openedAt, timeZone)}
                        aria-describedby={`${id}-start-hint`}
                        onChange={(event) => {
                            change({ startsAt: event.target.value });
                        }}
                        className={cn(TEXT_INPUT, 'min-h-11 tabular-nums')}
                    />
                    <p id={`${id}-start-hint`} className="text-caption text-chat-muted">
                        {t('chat.event.field.time-hint')}
                    </p>
                </Field>
                <Field id={`${id}-place`} label={t('chat.event.field.place')}>
                    <input
                        id={`${id}-place`}
                        value={draft.place}
                        maxLength={CHAT_EVENT_PLACE_MAX_LENGTH}
                        autoComplete="off"
                        onChange={(event) => {
                            change({ place: event.target.value });
                        }}
                        className={cn(TEXT_INPUT, 'min-h-11')}
                    />
                </Field>
                <Field id={`${id}-note`} label={t('chat.event.field.note')}>
                    <textarea
                        id={`${id}-note`}
                        value={draft.note}
                        rows={3}
                        maxLength={CHAT_EVENT_NOTE_MAX_LENGTH}
                        onChange={(event) => {
                            change({ note: event.target.value });
                        }}
                        className={cn(TEXT_INPUT, 'resize-y')}
                    />
                </Field>
                <Field id={`${id}-reminder`} label={t('chat.event.field.reminder')}>
                    <select
                        id={`${id}-reminder`}
                        value={draft.remindMinutesBefore ?? NO_REMINDER}
                        onChange={(event) => {
                            const { value } = event.target;
                            change({ remindMinutesBefore: value === NO_REMINDER ? null : Number(value) });
                        }}
                        className={cn(TEXT_INPUT, 'min-h-11')}
                    >
                        <option value={NO_REMINDER}>{reminderText(null, translate)}</option>
                        {CHAT_EVENT_REMINDER_MINUTES.map((minutes) => (
                            <option key={minutes} value={minutes}>
                                {reminderText(minutes, translate)}
                            </option>
                        ))}
                    </select>
                    {isReminderTooLate(draft, now, timeZone) && (
                        <p role="status" className="text-caption text-chat-ink-soft">
                            {t('chat.event.reminder-late')}
                        </p>
                    )}
                </Field>
                {editing !== undefined && <p className="text-caption text-chat-muted">{t('chat.event.edit-hint')}</p>}
                {problem !== null && (
                    <p role="alert" className="text-small text-critical">
                        {problem}
                    </p>
                )}
            </form>
        </ChatDialog>
    );
}
