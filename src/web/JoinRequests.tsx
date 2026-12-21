import type { UUID } from '@iveri/contracts';
import type { ChatConversation } from '@iveri/contracts/chat';
import { useState } from 'react';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useAnswerJoinRequest, useJoinRequests } from '../query/index.js';
import { describeError, formatInboxTime, personName } from '../util/index.js';

import { ChatAvatar } from './ChatAvatar.js';
import { ForwardIcon, PersonAddIcon } from './icons.js';
import { cn, FOCUS_RING, PRIMARY_BUTTON, QUIET_BUTTON } from './style.js';

/**
 * Over the thread, for a group's owners and admins: how many people wait to be let in, and the way to them. Only drawn
 * where the app can open the details, since that is where they are answered.
 */
export function JoinRequestBar({
    conversation,
    onOpenDetails,
}: Readonly<{ conversation: ChatConversation; onOpenDetails?: () => void }>): React.JSX.Element | null {
    const t = useChatText();
    const { allowJoinApproval } = useChatContext();
    const count = conversation.joinRequestCount ?? 0;

    if (!allowJoinApproval || count === 0 || onOpenDetails === undefined) return null;

    return (
        <button
            type="button"
            onClick={onOpenDetails}
            className={cn(
                'flex w-full items-center gap-3 border-b border-chat-line bg-chat-accent-soft px-4 py-2.5 text-start sm:px-6',
                FOCUS_RING,
            )}
        >
            <PersonAddIcon className="h-5 w-5 shrink-0 text-chat-accent" />
            <span className="min-w-0 flex-1 text-label font-semibold text-chat-ink">
                {t('chat.group.join-waiting', { count })}
            </span>
            <ForwardIcon className="h-4 w-4 shrink-0 text-chat-muted" />
        </button>
    );
}

/** The people waiting to be let into a group, each with the two answers. Nothing while nobody waits. */
export function JoinRequestList({ conversationId }: Readonly<{ conversationId: UUID }>): React.JSX.Element | null {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const now = useNow();
    const requests = useJoinRequests(conversationId, { enabled: true });
    const answer = useAnswerJoinRequest();
    const [problem, setProblem] = useState<string | null>(null);
    const waiting = requests.data ?? [];

    if (waiting.length === 0 && problem === null) return null;

    const give = (userId: UUID, letsIn: boolean): void => {
        setProblem(null);
        answer.mutateAsync({ conversationId, userId, letsIn }).catch((error: unknown) => {
            setProblem(describeError(error, translate));
        });
    };

    return (
        <section className="flex flex-col gap-2">
            <h3 className="text-caption font-semibold text-chat-faint">
                {t('chat.group.join-requests')} · {new Intl.NumberFormat(locale).format(waiting.length)}
            </h3>
            <ul className="flex flex-col gap-3">
                {waiting.map(({ person, askedAt }) => {
                    const name = personName(person, translate);

                    return (
                        <li key={person.userId} className="flex flex-col gap-2">
                            <span className="flex items-center gap-3">
                                <ChatAvatar name={name} image={person.avatar} size="sm" className="h-10 w-10" />
                                <span className="flex min-w-0 flex-1 flex-col">
                                    <span className="truncate text-body font-medium text-chat-ink">{name}</span>
                                    {person.handle !== null && (
                                        <span className="truncate text-caption text-chat-muted">@{person.handle}</span>
                                    )}
                                </span>
                                <span className="shrink-0 text-caption text-chat-faint tabular-nums">
                                    {formatInboxTime(askedAt, translate, { locale, timeZone, now })}
                                </span>
                            </span>
                            <span className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    aria-label={t('chat.group.join-approve-person', { name })}
                                    disabled={answer.isPending}
                                    onClick={() => {
                                        give(person.userId, true);
                                    }}
                                    className={cn(PRIMARY_BUTTON, 'min-h-9 px-3')}
                                >
                                    {t('chat.group.join-approve')}
                                </button>
                                <button
                                    type="button"
                                    aria-label={t('chat.group.join-decline-person', { name })}
                                    disabled={answer.isPending}
                                    onClick={() => {
                                        give(person.userId, false);
                                    }}
                                    className={cn(QUIET_BUTTON, 'min-h-9 px-3')}
                                >
                                    {t('chat.group.join-decline')}
                                </button>
                            </span>
                        </li>
                    );
                })}
            </ul>
            {problem !== null && (
                <p role="alert" className="text-small text-critical">
                    {problem}
                </p>
            )}
        </section>
    );
}
