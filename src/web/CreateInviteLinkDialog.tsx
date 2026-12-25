import type { Nullable, UUID } from '@iveri/contracts';
import { CHAT_INVITE_LINK_NAME_MAX_LENGTH } from '@iveri/contracts/chat';
import { useId, useState } from 'react';

import { useChatContext, useChatText } from '../provider/index.js';
import { useCreateInviteLink } from '../query/index.js';
import {
    describeInviteLinkError,
    INVITE_LINK_ENDS,
    INVITE_LINK_PLACES,
    type ChatInviteLinkOption,
} from '../util/index.js';

import { ChatDialog } from './ChatDialog.js';
import { cn, FOCUS_RING, PRIMARY_BUTTON, QUIET_BUTTON, TEXT_INPUT } from './style.js';

/** A few answers, all in sight and wrapping. Real radio buttons, so the arrow keys and a screen reader know them. */
function OptionChips({
    legend,
    options,
    value,
    onChange,
}: Readonly<{
    legend: string;
    options: readonly ChatInviteLinkOption[];
    value: Nullable<number>;
    onChange: (value: Nullable<number>) => void;
}>): React.JSX.Element {
    const t = useChatText();
    const { locale } = useChatContext();
    const name = useId();

    return (
        <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-label font-semibold text-chat-ink">{legend}</legend>
            <div className="flex flex-wrap gap-1.5">
                {options.map((option) => (
                    <label
                        key={option.key}
                        className={cn(
                            'flex min-h-10 cursor-pointer items-center rounded-chat-control border px-3 text-label has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-chat-accent',
                            option.value === value
                                ? 'border-chat-accent bg-chat-accent-soft font-semibold text-chat-ink'
                                : 'border-chat-line text-chat-ink hover:bg-chat-raised',
                        )}
                    >
                        <input
                            type="radio"
                            name={name}
                            checked={option.value === value}
                            onChange={() => {
                                onChange(option.value);
                            }}
                            className="sr-only"
                        />
                        {option.labelKey === null
                            ? new Intl.NumberFormat(locale).format(option.value ?? 0)
                            : t(option.labelKey)}
                    </label>
                ))}
            </div>
        </fieldset>
    );
}

/** Another link for a group: what it is for, until when it works and how many it lets in. Each may be left as it is. */
export function CreateInviteLinkDialog({
    conversationId,
    onClose,
}: Readonly<{ conversationId: UUID; onClose: () => void }>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const createLink = useCreateInviteLink();
    const [name, setName] = useState('');
    const [expiresInHours, setExpiresInHours] = useState<Nullable<number>>(null);
    const [maxUses, setMaxUses] = useState<Nullable<number>>(null);
    const [problem, setProblem] = useState<Nullable<string>>(null);
    const formId = useId();
    const nameId = useId();
    const hintId = useId();

    const submit = async (): Promise<void> => {
        setProblem(null);
        try {
            await createLink.mutateAsync({ conversationId, name: name.trim(), expiresInHours, maxUses });
            onClose();
        } catch (error: unknown) {
            setProblem(describeInviteLinkError(error, translate));
        }
    };

    return (
        <ChatDialog
            title={t('chat.invite-link.create-title')}
            onClose={onClose}
            footer={
                <>
                    <button type="button" className={QUIET_BUTTON} onClick={onClose}>
                        {t('chat.common.cancel')}
                    </button>
                    <button type="submit" form={formId} className={PRIMARY_BUTTON} disabled={createLink.isPending}>
                        {t('chat.invite-link.create-confirm')}
                    </button>
                </>
            }
        >
            <form
                id={formId}
                className="flex flex-col gap-5"
                onSubmit={(event) => {
                    event.preventDefault();
                    void submit();
                }}
            >
                <div className="flex flex-col gap-1.5">
                    <label htmlFor={nameId} className="text-label font-semibold text-chat-ink">
                        {t('chat.invite-link.name')}
                    </label>
                    <input
                        id={nameId}
                        value={name}
                        maxLength={CHAT_INVITE_LINK_NAME_MAX_LENGTH}
                        aria-describedby={hintId}
                        autoFocus
                        onChange={(event) => {
                            setName(event.target.value);
                        }}
                        className={cn(TEXT_INPUT, FOCUS_RING)}
                    />
                    <p id={hintId} className="text-caption text-chat-muted">
                        {t('chat.invite-link.name-hint')}
                    </p>
                </div>
                <OptionChips
                    legend={t('chat.invite-link.end')}
                    options={INVITE_LINK_ENDS}
                    value={expiresInHours}
                    onChange={setExpiresInHours}
                />
                <OptionChips
                    legend={t('chat.invite-link.places')}
                    options={INVITE_LINK_PLACES}
                    value={maxUses}
                    onChange={setMaxUses}
                />
                {problem !== null && (
                    <p role="alert" className="text-small text-critical">
                        {problem}
                    </p>
                )}
            </form>
        </ChatDialog>
    );
}
