import type { ChatEvent, ChatEventAnswers, ChatEventGuest, ChatMessage } from '@iveri/contracts/chat';
import { ChatEventAnswer } from '@iveri/contracts/chat';

import { useChatContext, useChatText } from '../provider/index.js';
import { useEventAnswers } from '../query/index.js';
import { EVENT_ANSWERS } from '../util/index.js';

import { ChatAvatar } from './ChatAvatar.js';
import { ChatDialog } from './ChatDialog.js';
import { QUIET_BUTTON } from './style.js';

export interface EventAnswersDialogProps {
    message: ChatMessage & { event: ChatEvent };
    onClose: () => void;
}

function guestsWho(answers: ChatEventAnswers, answer: ChatEventAnswer): readonly ChatEventGuest[] {
    if (answer === ChatEventAnswer.GOING) return answers.going;

    return answer === ChatEventAnswer.MAYBE ? answers.maybe : answers.notGoing;
}

/** Who is coming, who may come and who is not, by name, in the order they answered. Fetched when it is opened. */
export function EventAnswersDialog({ message, onClose }: Readonly<EventAnswersDialogProps>): React.JSX.Element {
    const t = useChatText();
    const { locale } = useChatContext();
    const answers = useEventAnswers(message.id);

    return (
        <ChatDialog
            title={t('chat.event.see-answers')}
            onClose={onClose}
            footer={
                <button type="button" className={QUIET_BUTTON} onClick={onClose}>
                    {t('chat.common.close')}
                </button>
            }
        >
            <p className="mb-3 text-body font-semibold break-words text-chat-ink">{message.body}</p>
            {answers.isLoading && <p className="text-small text-chat-muted">{t('chat.common.loading')}</p>}
            {answers.isError && (
                <div role="alert" className="flex flex-col items-start gap-3">
                    <p className="text-small text-critical">{t('chat.event.answers-failed')}</p>
                    <button
                        type="button"
                        className={QUIET_BUTTON}
                        onClick={() => {
                            void answers.refetch();
                        }}
                    >
                        {t('chat.common.retry')}
                    </button>
                </div>
            )}
            {answers.data !== undefined && (
                <div className="flex flex-col gap-4">
                    {EVENT_ANSWERS.map(({ answer, labelKey }) => {
                        const guests = guestsWho(answers.data, answer);

                        return (
                            <section key={answer} aria-label={t(labelKey)}>
                                <h3 className="flex items-baseline justify-between gap-3 text-small font-semibold text-chat-ink">
                                    <span className="min-w-0 break-words">{t(labelKey)}</span>
                                    <span className="shrink-0 text-caption text-chat-muted tabular-nums">
                                        {new Intl.NumberFormat(locale).format(guests.length)}
                                    </span>
                                </h3>
                                {guests.length === 0 ? (
                                    <p className="pt-1 text-caption text-chat-muted">{t('chat.event.no-answers')}</p>
                                ) : (
                                    <ul className="flex flex-col gap-1 pt-1.5">
                                        {guests.map((guest) => (
                                            <li key={guest.userId} className="flex items-center gap-2.5">
                                                <ChatAvatar name={guest.displayName} image={guest.avatar} size="xs" />
                                                <span className="min-w-0 text-small break-words text-chat-ink-soft">
                                                    {guest.isMe ? t('chat.common.you') : guest.displayName}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>
                        );
                    })}
                </div>
            )}
        </ChatDialog>
    );
}
