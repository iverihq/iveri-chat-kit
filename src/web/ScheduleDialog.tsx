import type { UUID } from '@iveri/contracts';
import { CHAT_MESSAGE_MAX_LENGTH } from '@iveri/contracts/chat';
import type { ChatMention, ChatScheduledMessage } from '@iveri/contracts/chat';
import { useId, useState } from 'react';

import { createClientMessageId } from '../client/index.js';
import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useScheduleMessage, useUpdateScheduledMessage } from '../query/index.js';
import {
    describeScheduleError,
    formatScheduledTime,
    fromDateTimeInput,
    isFailedSchedule,
    mentionsInText,
    schedulePresets,
    scheduleTimeProblem,
    toDateTimeInput,
} from '../util/index.js';

import { ChatDialog } from './ChatDialog.js';
import { cn, FOCUS_RING, PRIMARY_BUTTON, QUIET_BUTTON, TEXT_INPUT } from './style.js';

export type ScheduleDialogProps = {
    conversationId: UUID;
    onClose: () => void;
} & (
    | {
          /** What the composer holds, shown as it will go out. */
          body: string;
          mentions: ChatMention[];
          onScheduled: () => void;
          editing?: undefined;
      }
    | { editing: ChatScheduledMessage; body?: undefined; mentions?: undefined; onScheduled?: undefined }
);

/**
 * Choosing when a message goes out: a few likely times and a date and time of one's own. Changing one that waits
 * edits its words here too. The time is this device's clock, whatever zone it is in now; `chat-api` keeps the instant.
 */
export function ScheduleDialog(props: Readonly<ScheduleDialogProps>): React.JSX.Element {
    const { conversationId, onClose, editing } = props;
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const now = useNow();
    const schedule = useScheduleMessage(conversationId);
    const update = useUpdateScheduledMessage(conversationId);
    const [openedAt] = useState(now);
    const [presets] = useState(() => schedulePresets(now, timeZone));
    // One that failed has a time already past, so it starts with none chosen; one still waiting starts at its own.
    const [value, setValue] = useState(() =>
        editing !== undefined && !isFailedSchedule(editing) ? toDateTimeInput(new Date(editing.sendAt), timeZone) : '',
    );
    const [text, setText] = useState(editing?.body ?? '');
    const [problem, setProblem] = useState<string | null>(null);
    const [clientMessageId] = useState(createClientMessageId);
    const fieldId = useId();
    const hintId = useId();
    const chosen = fromDateTimeInput(value, timeZone);
    const isPending = schedule.isPending || update.isPending;

    const submit = async (): Promise<void> => {
        const key = scheduleTimeProblem(chosen, new Date());
        if (key !== null || chosen === null) {
            setProblem(t(key ?? 'chat.schedule.problem.missing'));

            return;
        }
        setProblem(null);
        try {
            if (editing === undefined) {
                await schedule.mutateAsync({
                    clientMessageId,
                    body: props.body,
                    sendAt: chosen.toISOString(),
                    mentionUserIds: props.mentions.map((mention) => mention.userId),
                });
                props.onScheduled();
            } else {
                const body = text.trim();
                await update.mutateAsync({
                    scheduledMessageId: editing.id,
                    body,
                    sendAt: chosen.toISOString(),
                    mentionUserIds: mentionsInText(body, editing.mentions).map((mention) => mention.userId),
                });
            }
            onClose();
        } catch (error: unknown) {
            setProblem(describeScheduleError(error, translate));
        }
    };

    const isTooLong = text.length > CHAT_MESSAGE_MAX_LENGTH;
    const cannotSubmit = isPending || (editing !== undefined && (text.trim().length === 0 || isTooLong));

    return (
        <ChatDialog
            title={t(editing === undefined ? 'chat.schedule.open' : 'chat.schedule.edit-title')}
            onClose={onClose}
            footer={
                <>
                    <button type="button" className={QUIET_BUTTON} onClick={onClose}>
                        {t('chat.common.cancel')}
                    </button>
                    <button
                        type="button"
                        className={PRIMARY_BUTTON}
                        disabled={cannotSubmit}
                        onClick={() => {
                            void submit();
                        }}
                    >
                        {t(editing === undefined ? 'chat.schedule.confirm' : 'chat.common.save')}
                    </button>
                </>
            }
        >
            <div className="flex flex-col gap-4">
                {editing === undefined ? (
                    <p className="line-clamp-4 rounded-chat-control bg-chat-sunken px-3 py-2 text-small break-words whitespace-pre-wrap text-chat-ink-soft">
                        {props.body}
                    </p>
                ) : (
                    <textarea
                        value={text}
                        rows={3}
                        aria-label={t('chat.composer.label')}
                        onChange={(event) => {
                            setText(event.target.value);
                        }}
                        className={cn(TEXT_INPUT, 'resize-y')}
                    />
                )}
                {isTooLong && (
                    <p role="alert" className="text-small text-critical">
                        {t('chat.composer.too-long', { max: CHAT_MESSAGE_MAX_LENGTH })}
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
                        {t('chat.schedule.hint')}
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
