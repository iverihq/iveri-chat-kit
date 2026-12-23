import type { Nullable } from '@iveri/contracts';
import type { ChatMessage, ChatPersonCard, ChatSharedContact } from '@iveri/contracts/chat';

/** A message that passes a person on. */
export type ChatContactMessage = ChatMessage & { contact: ChatSharedContact };

/** The message with its contact when it passes one on, null for every other. A deleted one carries nobody. */
export function contactMessage(message: Nullable<ChatMessage>): Nullable<ChatContactMessage> {
    const contact = message?.contact;
    if (message === null || message.isDeleted || contact === null || contact === undefined) return null;

    return { ...message, contact };
}

/** Under a person's name: their handle, for telling two people of one name apart. */
export function handleText(person: Pick<ChatPersonCard, 'handle'>): Nullable<string> {
    return person.handle === null ? null : `@${person.handle}`;
}
