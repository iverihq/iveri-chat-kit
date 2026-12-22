import type { Nullable } from '@iveri/contracts';
import { CHAT_CONTACT_NAME_MAX_LENGTH } from '@iveri/contracts/chat';
import type { ChatContact, ChatPersonCard } from '@iveri/contracts/chat';
import { useId, useState } from 'react';

import { useChatContext, useChatText } from '../provider/index.js';
import { useNameContact } from '../query/index.js';
import { describeError, publicName } from '../util/index.js';

import { ChatDialog } from './ChatDialog.js';
import { cn, PRIMARY_BUTTON, QUIET_BUTTON, TEXT_INPUT } from './style.js';

export interface NameContactDialogProps {
    person: Pick<ChatPersonCard, 'userId' | 'displayName' | 'profileName'>;
    /** With the contact as the server now names them, for an app that keeps a list of its own. */
    onNamed?: (contact: ChatContact) => void;
    onClose: () => void;
}

/** My own name for a contact. Only I see it, which the dialog says, since a name is often written for that reason. */
export function NameContactDialog({ person, onNamed, onClose }: Readonly<NameContactDialogProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const naming = useNameContact();
    const formId = useId();
    const hasOwnName = person.profileName !== undefined;
    const [name, setName] = useState(hasOwnName ? person.displayName : '');

    const save = (value: Nullable<string>): void => {
        naming.mutate(
            { userId: person.userId, name: value },
            {
                onSuccess: (contact) => {
                    onNamed?.(contact);
                    onClose();
                },
            },
        );
    };

    return (
        <ChatDialog
            title={t('chat.contact.name-title', { name: publicName(person) })}
            onClose={onClose}
            footer={
                <>
                    {hasOwnName && (
                        <button
                            type="button"
                            className={cn(QUIET_BUTTON, 'me-auto')}
                            disabled={naming.isPending}
                            onClick={() => {
                                save(null);
                            }}
                        >
                            {t('chat.contact.name-reset')}
                        </button>
                    )}
                    <button type="button" className={QUIET_BUTTON} onClick={onClose}>
                        {t('chat.common.cancel')}
                    </button>
                    <button
                        type="submit"
                        form={formId}
                        className={PRIMARY_BUTTON}
                        disabled={naming.isPending || name.trim().length === 0}
                    >
                        {t('chat.common.save')}
                    </button>
                </>
            }
        >
            <form
                id={formId}
                // The dialog's body scrolls, so it would clip the focus ring of a field at its very top.
                className="flex flex-col gap-2 pt-1"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (name.trim().length > 0) save(name.trim());
                }}
            >
                <input
                    aria-label={t('chat.contact.name-label')}
                    aria-describedby={`${formId}-hint`}
                    value={name}
                    maxLength={CHAT_CONTACT_NAME_MAX_LENGTH}
                    placeholder={publicName(person)}
                    autoFocus
                    autoComplete="off"
                    onChange={(event) => {
                        setName(event.target.value);
                    }}
                    className={TEXT_INPUT}
                />
                <p id={`${formId}-hint`} className="text-caption text-chat-muted">
                    {t('chat.contact.name-hint')}
                </p>
                {naming.error !== null && (
                    <p role="alert" className="text-small text-critical">
                        {describeError(naming.error, translate)}
                    </p>
                )}
            </form>
        </ChatDialog>
    );
}
