import type { Nullable, UUID } from '@iveri/contracts';
import { CHAT_INVITE_LINKS_PER_GROUP } from '@iveri/contracts/chat';
import type { ChatInviteLink } from '@iveri/contracts/chat';
import { useId, useState } from 'react';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useCloseInviteLink, useInviteLinks } from '../query/index.js';
import { describeError, inviteLinkLines, inviteLinkState } from '../util/index.js';

import { ConfirmDialog } from './ConfirmDialog.js';
import { CreateInviteLinkDialog } from './CreateInviteLinkDialog.js';
import { LinkIcon } from './icons.js';
import { cn, FOCUS_RING, QUIET_BUTTON } from './style.js';

export interface InviteLinksProps {
    conversationId: UUID;
    /** The address a code opens; without it the code itself is shown. */
    linkFor?: (code: string) => string;
    /** Draws a link as a picture a camera reads. */
    renderCode?: (link: string, label: string) => React.ReactNode;
    /** Whoever comes by a link waits to be let in. */
    needsApproval: boolean;
}

/** Every link a group is joined by, for its owners and admins: each on its own, so closing one leaves the others. */
export function InviteLinks({
    conversationId,
    linkFor,
    renderCode,
    needsApproval,
}: Readonly<InviteLinksProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale } = useChatContext();
    const links = useInviteLinks(conversationId, { enabled: true });
    const closeLink = useCloseInviteLink();
    const [isCreating, setIsCreating] = useState(false);
    const [closing, setClosing] = useState<Nullable<ChatInviteLink>>(null);
    const list = links.data;

    return (
        <section className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
                <h3 className="flex items-center gap-2 text-label font-semibold text-chat-ink">
                    <LinkIcon className="h-4.5 w-4.5 shrink-0 text-chat-muted" />
                    {t('chat.invite-link.title')}
                    {list !== undefined && list.length > 0 && (
                        <span className="font-normal text-chat-muted">
                            {new Intl.NumberFormat(locale).format(list.length)}
                        </span>
                    )}
                </h3>
                <p className="text-caption text-chat-muted">
                    {t(needsApproval ? 'chat.group.join-approval-hint' : 'chat.group.invite-hint')}
                </p>
            </div>

            {list === undefined && (
                <p role="status" className="text-small text-chat-muted">
                    {links.isError ? describeError(links.error, translate) : t('chat.common.loading')}
                </p>
            )}
            {list?.length === 0 && <p className="text-small text-chat-muted">{t('chat.invite-link.empty')}</p>}
            {list !== undefined && list.length > 0 && (
                <ul className="flex flex-col gap-2">
                    {list.map((link) => (
                        <InviteLinkCard
                            key={link.id}
                            link={link}
                            address={linkFor?.(link.code) ?? link.code}
                            renderCode={renderCode}
                            onClose={() => {
                                setClosing(link);
                            }}
                        />
                    ))}
                </ul>
            )}

            {list !== undefined &&
                (list.length < CHAT_INVITE_LINKS_PER_GROUP ? (
                    <button
                        type="button"
                        className={cn(QUIET_BUTTON, 'self-start')}
                        onClick={() => {
                            setIsCreating(true);
                        }}
                    >
                        {t('chat.invite-link.create')}
                    </button>
                ) : (
                    <p className="text-caption text-chat-muted">
                        {t('chat.invite-link.limit', { max: CHAT_INVITE_LINKS_PER_GROUP })}
                    </p>
                ))}

            {isCreating && (
                <CreateInviteLinkDialog
                    conversationId={conversationId}
                    onClose={() => {
                        setIsCreating(false);
                    }}
                />
            )}
            {closing !== null && (
                <ConfirmDialog
                    title={t('chat.invite-link.close')}
                    body={t('chat.invite-link.close-body', { name: closing.name ?? t('chat.invite-link.unnamed') })}
                    confirmLabel={t('chat.invite-link.close')}
                    onConfirm={() => closeLink.mutateAsync({ conversationId, linkId: closing.id })}
                    onClose={() => {
                        setClosing(null);
                    }}
                />
            )}
        </section>
    );
}

function InviteLinkCard({
    link,
    address,
    renderCode,
    onClose,
}: Readonly<{
    link: ChatInviteLink;
    address: string;
    renderCode?: InviteLinksProps['renderCode'];
    onClose: () => void;
}>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const now = useNow();
    const [isCodeShown, setIsCodeShown] = useState(false);
    const [isCopied, setIsCopied] = useState(false);
    const nameId = useId();
    const state = inviteLinkState(link, now);
    // Named by the card they are in, so three of them stand in one row of a phone.
    const button = cn(
        'inline-flex min-h-10 items-center rounded-chat-control text-label font-medium text-chat-accent hover:underline',
        FOCUS_RING,
    );

    return (
        <li className="flex flex-col gap-2 rounded-chat-card border border-chat-line bg-chat-canvas p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p id={nameId} className="min-w-0 text-label font-semibold break-words text-chat-ink">
                    {link.name ?? t('chat.invite-link.unnamed')}
                </p>
                {state !== 'open' && (
                    <span className="rounded-chat-control bg-chat-sunken px-2 py-0.5 text-caption font-medium text-chat-ink-soft">
                        {t(state === 'ended' ? 'chat.invite-link.ended' : 'chat.invite-link.full')}
                    </span>
                )}
            </div>
            <code className="truncate rounded-chat-control bg-chat-surface px-2.5 py-1.5 font-mono text-small text-chat-ink-soft">
                {address}
            </code>
            <ul className="flex flex-col gap-0.5 text-caption text-chat-muted">
                {inviteLinkLines(link, translate, { locale, timeZone, now }).map((line) => (
                    <li key={line}>{line}</li>
                ))}
            </ul>
            {isCodeShown && state === 'open' && renderCode !== undefined && (
                <div className="flex flex-col items-center gap-2 py-1">
                    <div className="aspect-square w-full max-w-56 overflow-hidden rounded-chat-control border border-chat-line bg-white">
                        {renderCode(address, t('chat.group.invite-code'))}
                    </div>
                    <p className="text-center text-small text-chat-ink-soft">{t('chat.group.invite-code-hint')}</p>
                </div>
            )}
            <div className="-my-1 flex flex-wrap gap-x-4">
                {state === 'open' && (
                    <>
                        <button
                            type="button"
                            aria-describedby={nameId}
                            className={button}
                            onClick={() => {
                                void navigator.clipboard
                                    .writeText(address)
                                    .then(() => {
                                        setIsCopied(true);
                                    })
                                    .catch(() => undefined);
                            }}
                        >
                            {t(isCopied ? 'chat.invite-link.copied' : 'chat.invite-link.copy')}
                        </button>
                        {renderCode !== undefined && (
                            <button
                                type="button"
                                aria-expanded={isCodeShown}
                                aria-describedby={nameId}
                                className={button}
                                onClick={() => {
                                    setIsCodeShown((shown) => !shown);
                                }}
                            >
                                {t('chat.invite-link.code')}
                            </button>
                        )}
                    </>
                )}
                <button
                    type="button"
                    aria-describedby={nameId}
                    className={cn(button, 'ms-auto text-critical')}
                    onClick={onClose}
                >
                    {t('chat.invite-link.close-one')}
                </button>
            </div>
        </li>
    );
}
