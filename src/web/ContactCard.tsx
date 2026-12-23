import type { UUID } from '@iveri/contracts';

import { useChatText } from '../provider/index.js';
import { handleText, publicName, type ChatContactMessage } from '../util/index.js';

import { ChatAvatar } from './ChatAvatar.js';
import { ContactIcon } from './icons.js';
import { CARD_WIDTH, cn, FOCUS_RING } from './style.js';

export interface ContactCardProps {
    message: ChatContactMessage;
    /** Opens the person's own card. Absent, theirs is only drawn. */
    onOpenPerson?: (userId: UUID) => void;
}

/**
 * A person somebody passed on: their face, name and handle. `person` is null for a reader who may not see them, after a
 * block or once they are gone; the name they were sent under stays, since it is the message's own words.
 */
export function ContactCard({ message, onOpenPerson }: Readonly<ContactCardProps>): React.JSX.Element {
    const t = useChatText();
    const { person } = message.contact;
    const name = person === null ? (message.body ?? '') : person.displayName;
    const theirOwn = person !== null && publicName(person) !== name ? publicName(person) : null;

    const card = (
        <>
            <ChatAvatar name={name} image={person?.avatar ?? null} size="md" />
            <span className="flex min-w-0 flex-1 flex-col text-start">
                <span className="flex items-center gap-1 text-caption text-chat-muted">
                    <ContactIcon className="h-3.5 w-3.5 shrink-0" />
                    {t('chat.contact.label')}
                </span>
                <span className="text-body font-semibold break-words text-chat-ink">{name}</span>
                {person === null ? (
                    <span className="text-caption text-chat-muted">{t('chat.contact.unavailable')}</span>
                ) : (
                    <span className="text-caption break-words text-chat-muted">
                        {[theirOwn, handleText(person)].filter((part) => part !== null).join(' · ')}
                    </span>
                )}
            </span>
        </>
    );

    if (person === null || onOpenPerson === undefined) {
        return (
            <div className={cn('py-1', CARD_WIDTH)}>
                <div className="flex items-center gap-3 py-1">{card}</div>
            </div>
        );
    }

    return (
        <div className={cn('py-1', CARD_WIDTH)}>
            <button
                type="button"
                aria-label={t('chat.contact.open', { name })}
                onClick={() => {
                    onOpenPerson(person.userId);
                }}
                className={cn(
                    '-mx-1.5 flex w-[calc(100%+0.75rem)] items-center gap-3 rounded-chat-control px-1.5 py-1 transition-colors duration-fast hover:bg-chat-surface/70',
                    FOCUS_RING,
                )}
            >
                {card}
            </button>
        </div>
    );
}
