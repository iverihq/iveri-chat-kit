import { useChatConnectionLost, useChatText } from '../provider/index.js';

/**
 * Says there is no connection, over the inbox and over an open conversation. In a conversation it also says what happens
 * to what is written meanwhile, which is the question somebody about to write has.
 */
export function ConnectionBar({ withHint = false }: Readonly<{ withHint?: boolean }>): React.JSX.Element {
    const t = useChatText();
    const isLost = useChatConnectionLost();

    // The live region is there before the words are, or a screen reader would not read them.
    return (
        <div role="status">
            {isLost && (
                <p className="border-b border-chat-line bg-chat-sunken px-4 py-2 text-small text-chat-muted sm:px-6">
                    <span className="font-semibold text-chat-ink">{t('chat.connection.lost')}</span>
                    {withHint && <span> {t('chat.connection.lost-hint')}</span>}
                </p>
            )}
        </div>
    );
}
