import type { Nullable, UUID } from '@iveri/contracts';
import { useEffect, useState } from 'react';

import { isChatApiError } from '../client/index.js';
import type { ChatTranslate } from '../i18n/index.js';
import { useChatContext, useChatText, useNow } from '../provider/index.js';
import {
    useBlockChange,
    useBlocks,
    useCommonGroups,
    useContactChange,
    useContacts,
    usePerson,
    useStartDirectChat,
} from '../query/index.js';
import { describeError, formatLastActive, handleText, personName } from '../util/index.js';

import { ChatAvatar } from './ChatAvatar.js';
import { ChatDialog } from './ChatDialog.js';
import { ConfirmDialog } from './ConfirmDialog.js';
import {
    BlockIcon,
    ChatBubblesIcon,
    ContactIcon,
    EditIcon,
    FlagIcon,
    PersonAddIcon,
    PersonRemoveIcon,
} from './icons.js';
import { NameContactDialog } from './NameContactDialog.js';
import { ReportDialog } from './ReportDialog.js';
import { SendContactDialog } from './SendContactDialog.js';
import { StatusLineText } from './StatusLineText.js';
import { cn, FOCUS_RING, PRIMARY_BUTTON, QUIET_BUTTON } from './style.js';

export interface PersonDialogProps {
    userId: UUID;
    /** With a conversation to go to: ours, once Message made or found it, or a group we are both in. */
    onOpenConversation: (conversationId: UUID) => void;
    onClose: () => void;
}

type Step = 'card' | 'name' | 'send' | 'block' | 'report';

/** Groups named before the rest wait behind "Show all". */
const GROUPS_SHOWN = 4;

/**
 * One person in Baasi: who they are, the groups we share, and what I can do about them. Every other thing it offers
 * replaces the card rather than opening over it, so Escape and the focus belong to one dialog at a time, and closing one
 * comes back to the card.
 */
export function PersonDialog({ userId, onOpenConversation, onClose }: Readonly<PersonDialogProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone, currentUserId, allowContacts, allowContactNames } = useChatContext();
    const now = useNow();
    const [step, setStep] = useState<Step>('card');
    const [showsEveryGroup, setShowsEveryGroup] = useState(false);
    const [problem, setProblem] = useState<Nullable<string>>(null);
    const found = usePerson(userId);
    const contacts = useContacts();
    const blocks = useBlocks();
    // Asked for only where the app offers contacts, whose BFF relays it.
    const groups = useCommonGroups(allowContacts ? userId : null);
    const startDirect = useStartDirectChat();
    const contactChange = useContactChange();
    const blockChange = useBlockChange();
    const person = found.data;
    const isMe = currentUserId === userId;
    const isContact = (contacts.data ?? []).some((contact) => contact.person.userId === userId);
    const isBlocked = (blocks.data ?? []).some((block) => block.person.userId === userId);

    // The dialogs that take the card's place each hand the focus back to what opened them, which by then is gone.
    const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
    useEffect(
        () => (): void => {
            if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
        },
        [opener],
    );

    const back = (): void => {
        setStep('card');
    };
    const attempt = async (work: () => Promise<unknown>): Promise<void> => {
        setProblem(null);
        try {
            await work();
        } catch (error: unknown) {
            setProblem(describeError(error, translate));
        }
    };

    if (person === undefined) {
        return (
            <ChatDialog title={t('chat.person.title')} onClose={onClose}>
                <p role={found.isError ? 'alert' : 'status'} className="py-6 text-center text-body text-chat-muted">
                    {found.isError ? whyNobody(found.error, translate) : t('chat.common.loading')}
                </p>
            </ChatDialog>
        );
    }

    const name = personName(person, translate);
    if (step === 'name') return <NameContactDialog person={person} onClose={back} />;
    if (step === 'send') return <SendContactDialog person={person} onClose={back} />;
    if (step === 'report') return <ReportDialog target={{ kind: 'person', userId, name }} onClose={back} />;
    if (step === 'block') {
        return (
            <ConfirmDialog
                title={t('chat.person.block-title', { name })}
                body={t('chat.person.block-body')}
                confirmLabel={t('chat.thread.request.block')}
                onConfirm={() => blockChange.mutateAsync({ userId, isBlocked: true })}
                onClose={back}
            />
        );
    }

    const common = groups.data?.groups ?? [];
    const shownGroups = showsEveryGroup ? common : common.slice(0, GROUPS_SHOWN);

    return (
        <ChatDialog title={t('chat.person.title')} onClose={onClose}>
            <div className="flex flex-col gap-5">
                <div className="flex flex-col items-center gap-2 text-center">
                    <ChatAvatar name={name} image={person.avatar} size="lg" className="h-20 w-20 text-h2" />
                    <div className="flex max-w-full flex-col gap-0.5">
                        <h3 className="text-h3 font-semibold break-words text-chat-ink">{name}</h3>
                        {person.profileName !== undefined && (
                            <p className="text-caption break-words text-chat-muted">
                                {t('chat.contact.profile-name', { name: person.profileName })}
                            </p>
                        )}
                        <p className="text-small break-words text-chat-muted">
                            {[
                                handleText(person),
                                person.lastActiveAt === null
                                    ? null
                                    : formatLastActive(person.lastActiveAt, translate, { locale, timeZone, now }),
                            ]
                                .filter((part) => part !== null)
                                .join(' · ')}
                        </p>
                        <StatusLineText line={person.statusLine} className="text-small text-chat-ink-soft" />
                    </div>
                    {person.bio !== null && person.bio !== undefined && person.bio.length > 0 && (
                        <p className="max-w-prose text-body break-words whitespace-pre-line text-chat-ink-soft">
                            {person.bio}
                        </p>
                    )}
                </div>

                {!isMe && (
                    <div className="flex flex-wrap justify-center gap-2">
                        {!isBlocked && (
                            <button
                                type="button"
                                className={cn(PRIMARY_BUTTON, 'flex-1')}
                                disabled={startDirect.isPending}
                                onClick={() => {
                                    void attempt(async () => {
                                        onOpenConversation((await startDirect.mutateAsync({ userId })).id);
                                    });
                                }}
                            >
                                <ChatBubblesIcon className="h-4.5 w-4.5" />
                                {t('chat.people.message')}
                            </button>
                        )}
                        {!isBlocked && !isContact && (
                            <button
                                type="button"
                                className={cn(QUIET_BUTTON, 'flex-1')}
                                disabled={contactChange.isPending}
                                onClick={() => {
                                    void attempt(() => contactChange.mutateAsync({ userId, isContact: true }));
                                }}
                            >
                                <PersonAddIcon className="h-4.5 w-4.5" />
                                {t('chat.person.add-contact')}
                            </button>
                        )}
                    </div>
                )}

                {problem !== null && (
                    <p role="alert" className="text-center text-small text-critical">
                        {problem}
                    </p>
                )}

                {common.length > 0 && (
                    <section className="flex flex-col gap-1">
                        <h4 className="px-2.5 text-caption font-semibold text-chat-muted">
                            {t('chat.person.common-groups', { count: common.length })}
                        </h4>
                        <ul className="flex flex-col">
                            {shownGroups.map((group) => (
                                <li key={group.conversationId}>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onOpenConversation(group.conversationId);
                                        }}
                                        className={cn(
                                            'flex w-full items-center gap-3 rounded-chat-card px-2.5 py-2 text-start transition-colors duration-fast hover:bg-chat-raised',
                                            FOCUS_RING,
                                        )}
                                    >
                                        <ChatAvatar name={group.title} image={group.avatar} size="sm" />
                                        <span className="min-w-0 flex-1 text-body font-medium break-words text-chat-ink">
                                            {group.title}
                                        </span>
                                        <span className="shrink-0 text-caption text-chat-muted">
                                            {t('chat.thread.members', { count: group.memberCount })}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                        {common.length > shownGroups.length && (
                            <button
                                type="button"
                                className={cn(QUIET_BUTTON, 'self-start')}
                                onClick={() => {
                                    setShowsEveryGroup(true);
                                }}
                            >
                                {t('chat.person.common-groups-all')}
                            </button>
                        )}
                    </section>
                )}

                <ul className="flex flex-col border-t border-chat-line pt-2">
                    {allowContacts && !isBlocked && person.handle !== null && (
                        <CardAction
                            icon={<ContactIcon className="h-5 w-5" />}
                            label={t('chat.contact.send')}
                            onPress={() => {
                                setStep('send');
                            }}
                        />
                    )}
                    {allowContactNames && isContact && (
                        <CardAction
                            icon={<EditIcon className="h-5 w-5" />}
                            label={t('chat.contact.name')}
                            onPress={() => {
                                setStep('name');
                            }}
                        />
                    )}
                    {isContact && (
                        <CardAction
                            icon={<PersonRemoveIcon className="h-5 w-5" />}
                            label={t('chat.person.remove-contact')}
                            onPress={() => {
                                void attempt(() => contactChange.mutateAsync({ userId, isContact: false }));
                            }}
                        />
                    )}
                    {!isMe && (
                        <>
                            <CardAction
                                icon={<BlockIcon className="h-5 w-5" />}
                                label={t(isBlocked ? 'chat.person.unblock' : 'chat.person.block', { name })}
                                isDanger={!isBlocked}
                                onPress={() => {
                                    if (!isBlocked) setStep('block');
                                    else void attempt(() => blockChange.mutateAsync({ userId, isBlocked: false }));
                                }}
                            />
                            <CardAction
                                icon={<FlagIcon className="h-5 w-5" />}
                                label={t('chat.person.report', { name })}
                                isDanger
                                onPress={() => {
                                    setStep('report');
                                }}
                            />
                        </>
                    )}
                </ul>
            </div>
        </ChatDialog>
    );
}

function CardAction({
    icon,
    label,
    isDanger = false,
    onPress,
}: Readonly<{
    icon: React.JSX.Element;
    label: string;
    isDanger?: boolean;
    onPress: () => void;
}>): React.JSX.Element {
    return (
        <li>
            <button
                type="button"
                onClick={onPress}
                className={cn(
                    'flex min-h-11 w-full items-center gap-3 rounded-chat-control px-2.5 py-2 text-start text-body transition-colors duration-fast hover:bg-chat-raised',
                    isDanger ? 'text-critical' : 'text-chat-ink',
                    FOCUS_RING,
                )}
            >
                <span className="shrink-0">{icon}</span>
                <span className="min-w-0 break-words">{label}</span>
            </button>
        </li>
    );
}

/** Nobody to show is one answer; a request that failed is another, and must not read as somebody being gone. */
function whyNobody(error: unknown, translate: ChatTranslate): string {
    return isChatApiError(error) && error.status === 404
        ? translate('chat.contact.unavailable')
        : describeError(error, translate);
}
