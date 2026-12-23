import type { IsoDateTime, Maybe, UUID } from '@iveri/contracts';
import { useId, useState } from 'react';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useSetReminder } from '../query/index.js';
import {
    describeReminderError,
    formatScheduledTime,
    fromDateTimeInput,
    reminderPresets,
    reminderTimeProblem,
    toDateTimeInput,
} from '../util/index.js';

import { ChatDialog } from './ChatDialog.js';
import { cn, FOCUS_RING, PRIMARY_BUTTON, QUIET_BUTTON, TEXT_INPUT } from './style.js';

export interface ReminderDialogProps {
    messageId: UUID;
    /** The words I will be reminded of, so it is plain which message this is about. */
    excerpt: string;
    /** When I am reminded now, to change it or take it away. */
    remindAt?: Maybe<IsoDateTime>;
    onClose: () => void;
}

/** Choosing when to be reminded about a message, or that I no longer want to be. By this device's clock. */
export function ReminderDialog({
    messageId,
    excerpt,
    remindAt,
    onClose,
}: Readonly<ReminderDialogProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const now = useNow();
    const reminder = useSetReminder();
    const [openedAt] = useState(now);
    const [presets] = useState(() => reminderPresets(new Date(), timeZone));
    const current = remindAt === null || remindAt === undefined ? null : new Date(remindAt);
    // One whose time has come starts with no time chosen: being put off is choosing a new one.
    const [value, setValue] = useState(() =>
        current !== null && current.getTime() > now.getTime() ? toDateTimeInput(current, timeZone) : '',
    );
    const [problem, setProblem] = useState<string | null>(null);
    const fieldId = useId();
    const hintId = useId();

    const save = async (at: Date | null): Promise<void> => {
        setProblem(null);
        try {
            await reminder.mutateAsync({ messageId, remindAt: at });
            onClose();
        } catch (error: unknown) {
            setProblem(describeReminderError(error, translate));
        }
    };

    const submit = (): void => {
        const chosen = fromDateTimeInput(value, timeZone);
        const key = reminderTimeProblem(chosen, new Date());
        if (key === null) void save(chosen);
        else setProblem(t(key));
    };

    return (
        <ChatDialog
            title={t('chat.reminder.title')}
            onClose={onClose}
            footer={
                <>
                    {current !== null && (
                        <button
                            type="button"
                            className={cn(QUIET_BUTTON, 'me-auto')}
                            disabled={reminder.isPending}
                            onClick={() => {
                                void save(null);
                            }}
                        >
                            {t('chat.reminder.remove')}
                        </button>
                    )}
                    <button type="button" className={PRIMARY_BUTTON} disabled={reminder.isPending} onClick={submit}>
                        {t('chat.reminder.confirm')}
                    </button>
                </>
            }
        >
            <div className="flex flex-col gap-4">
                {excerpt.length > 0 && (
                    <p className="line-clamp-3 rounded-chat-control bg-chat-sunken px-3 py-2 text-small break-words text-chat-ink-soft">
                        {excerpt}
                    </p>
                )}
                <ul className="flex flex-col gap-1.5">
                    {presets.map((preset) => {
                        const presetValue = toDateTimeInput(preset.at, timeZone);
                        const isChosen = presetValue === value;

                        return (
                            <li key={preset.key}>
                                <button
                                    type="button"
                                    aria-pressed={isChosen}
                                    onClick={() => {
                                        setValue(presetValue);
                                        setProblem(null);
                                    }}
                                    className={cn(
                                        'flex min-h-11 w-full flex-wrap items-center justify-between gap-x-3 rounded-chat-control border px-3 py-2 text-start text-label transition-colors duration-fast',
                                        isChosen
                                            ? 'border-chat-accent bg-chat-accent-soft text-chat-ink'
                                            : 'border-chat-line text-chat-ink hover:bg-chat-raised',
                                        FOCUS_RING,
                                    )}
                                >
                                    <span className="font-medium">{t(preset.labelKey)}</span>
                                    <span className="text-small text-chat-muted tabular-nums">
                                        {formatScheduledTime(preset.at.toISOString(), translate, {
                                            locale,
                                            timeZone,
                                            now: openedAt,
                                        })}
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
                <div className="flex flex-col gap-1.5">
                    <label htmlFor={fieldId} className="text-label font-semibold text-chat-ink">
                        {t('chat.schedule.custom')}
                    </label>
                    <input
                        id={fieldId}
                        type="datetime-local"
                        value={value}
                        min={toDateTimeInput(openedAt, timeZone)}
                        aria-describedby={hintId}
                        onChange={(event) => {
                            setValue(event.target.value);
                            setProblem(null);
                        }}
                        className={cn(TEXT_INPUT, 'min-h-11 tabular-nums')}
                    />
                    <p id={hintId} className="text-caption text-chat-muted">
                        {t('chat.reminder.hint')}
                    </p>
                </div>
                {problem !== null && (
                    <p role="alert" className="text-small text-critical">
                        {problem}
                    </p>
                )}
            </div>
        </ChatDialog>
    );
}
