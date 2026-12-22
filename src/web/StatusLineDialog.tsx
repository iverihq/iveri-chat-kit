import type { Nullable } from '@iveri/contracts';
import { CHAT_STATUS_LINE_MAX_LENGTH } from '@iveri/contracts/chat';
import type { ChatStatusLine } from '@iveri/contracts/chat';
import { useId, useState } from 'react';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useSetStatusLine } from '../query/index.js';
import {
    describeStatusLineError,
    formatScheduledTime,
    STATUS_LINE_ENDS,
    STATUS_LINE_PRESETS,
    statusLineDraftOf,
    statusLineEmojis,
    statusLineEnd,
    statusLineProblem,
    statusLineRequestOf,
    toDateTimeInput,
    type ChatStatusLineDraft,
    type ChatStatusLineEnd,
} from '../util/index.js';

import { ChatDialog } from './ChatDialog.js';
import { cn, FOCUS_RING, PRIMARY_BUTTON, QUIET_BUTTON, TEXT_INPUT } from './style.js';

export interface StatusLineDialogProps {
    /** The one in force now, or null. */
    current: Nullable<ChatStatusLine>;
    onClose: () => void;
}

const LABEL = 'text-label font-semibold text-chat-ink';

/** Writing my status: a likely one in one press, or an emoji and words of my own, and when it ends by itself. */
export function StatusLineDialog({ current, onClose }: Readonly<StatusLineDialogProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const now = useNow();
    const save = useSetStatusLine();
    const id = useId();
    const [draft, setDraft] = useState<ChatStatusLineDraft>(() => statusLineDraftOf(current, now, timeZone));
    const [problem, setProblem] = useState<string | null>(null);
    const ends = draft.end === 'custom' ? null : statusLineEnd(draft, now, timeZone);

    const change = (part: Partial<ChatStatusLineDraft>): void => {
        setProblem(null);
        setDraft((before) => ({ ...before, ...part }));
    };

    const send = async (line: Parameters<typeof save.mutateAsync>[0]): Promise<void> => {
        if (save.isPending) return;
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

    return (
        <ChatDialog
            title={t('chat.status-line.title')}
            onClose={onClose}
            footer={
                <>
                    {current !== null && (
                        <button
                            type="button"
                            className={cn(QUIET_BUTTON, 'me-auto')}
                            disabled={save.isPending}
                            onClick={() => {
                                void send(null);
                            }}
                        >
                            {t('chat.status-line.clear')}
                        </button>
                    )}
                    <button type="button" className={QUIET_BUTTON} onClick={onClose}>
                        {t('chat.common.cancel')}
                    </button>
                    <button type="submit" form={`${id}-form`} className={PRIMARY_BUTTON} disabled={save.isPending}>
                        {t('chat.common.save')}
                    </button>
                </>
            }
        >
            <form
                id={`${id}-form`}
                noValidate
                className="flex flex-col gap-4 pt-1"
                onSubmit={(event) => {
                    event.preventDefault();
                    submit();
                }}
            >
                <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${id}-text`} className={LABEL}>
                        {t('chat.status-line.field.text')}
                    </label>
                    <input
                        id={`${id}-text`}
                        value={draft.text}
                        maxLength={CHAT_STATUS_LINE_MAX_LENGTH}
                        aria-describedby={`${id}-hint`}
                        autoFocus
                        autoComplete="off"
                        onChange={(event) => {
                            change({ text: event.target.value });
                        }}
                        className={cn(TEXT_INPUT, 'min-h-11')}
                    />
                    <p id={`${id}-hint`} className="text-caption text-chat-muted">
                        {t('chat.status-line.hint')}
                    </p>
                </div>
                <div role="group" aria-labelledby={`${id}-emoji`} className="flex flex-col gap-1.5">
                    <span id={`${id}-emoji`} className={LABEL}>
                        {t('chat.status-line.field.emoji')}
                    </span>
                    <div className="flex flex-wrap gap-1">
                        {statusLineEmojis(draft.emoji).map((emoji) => {
                            const isChosen = draft.emoji === emoji;

                            return (
                                <button
                                    key={emoji}
                                    type="button"
                                    aria-pressed={isChosen}
                                    onClick={() => {
                                        change({ emoji: isChosen ? '' : emoji });
                                    }}
                                    className={cn(
                                        'flex h-10 w-10 items-center justify-center rounded-chat-control border text-h3 transition-colors duration-fast',
                                        isChosen
                                            ? 'border-chat-accent bg-chat-accent-soft'
                                            : 'border-transparent hover:bg-chat-raised',
                                        FOCUS_RING,
                                    )}
                                >
                                    {emoji}
                                </button>
                            );
                        })}
                    </div>
                </div>
                <div role="group" aria-labelledby={`${id}-suggestions`} className="flex flex-col gap-1.5">
                    <span id={`${id}-suggestions`} className={LABEL}>
                        {t('chat.status-line.suggestions')}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                        {STATUS_LINE_PRESETS.map((preset) => (
                            <button
                                key={preset.textKey}
                                type="button"
                                onClick={() => {
                                    change({ emoji: preset.emoji, text: t(preset.textKey), end: preset.end });
                                }}
                                className={cn(QUIET_BUTTON, 'px-3 text-small')}
                            >
                                <span aria-hidden="true">{preset.emoji}</span>
                                {t(preset.textKey)}
                            </button>
                        ))}
                    </div>
                </div>
                <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${id}-end`} className={LABEL}>
                        {t('chat.status-line.field.end')}
                    </label>
                    <select
                        id={`${id}-end`}
                        value={draft.end}
                        onChange={(event) => {
                            change({ end: event.target.value as ChatStatusLineEnd });
                        }}
                        className={cn(TEXT_INPUT, 'min-h-11')}
                    >
                        {STATUS_LINE_ENDS.map(({ end, labelKey }) => (
                            <option key={end} value={end}>
                                {t(labelKey)}
                            </option>
                        ))}
                    </select>
                    {draft.end === 'custom' && (
                        <input
                            type="datetime-local"
                            aria-label={t('chat.schedule.custom')}
                            value={draft.customUntil}
                            min={toDateTimeInput(now, timeZone)}
                            onChange={(event) => {
                                change({ customUntil: event.target.value });
                            }}
                            className={cn(TEXT_INPUT, 'min-h-11 tabular-nums')}
                        />
                    )}
                    {ends !== null && (
                        <p className="text-caption text-chat-muted">
                            {t('chat.status-line.until', {
                                when: formatScheduledTime(ends.toISOString(), translate, { locale, timeZone, now }),
                            })}
                        </p>
                    )}
                </div>
                {problem !== null && (
                    <p role="alert" className="text-small text-critical">
                        {problem}
                    </p>
                )}
            </form>
        </ChatDialog>
    );
}
