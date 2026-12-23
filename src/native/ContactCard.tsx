import type { UUID } from '@iveri/contracts';
import { Pressable, StyleSheet, View } from 'react-native';

import { useChatText } from '../provider/index.js';
import { handleText, publicName, type ChatContactMessage } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { ContactGlyph } from './ContactGlyph.js';
import { useChatNative } from './native-context.js';
import { PersonFace } from './PersonFace.js';

export interface ContactCardProps {
    message: ChatContactMessage;
    /** Opens the person's own screen. Absent, theirs is only drawn. */
    onOpenPerson?: (userId: UUID) => void;
}

/** A person somebody passed on. See the web `ContactCard` for what a reader who may not see them gets. */
export function ContactCard({ message, onOpenPerson }: Readonly<ContactCardProps>): React.JSX.Element {
    const t = useChatText();
    const { theme } = useChatNative();
    const c = theme.color;
    const { person } = message.contact;
    const name = person === null ? (message.body ?? '') : person.displayName;
    const theirOwn = person !== null && publicName(person) !== name ? publicName(person) : null;
    const canOpen = person !== null && onOpenPerson !== undefined;

    return (
        <Pressable
            accessibilityRole={canOpen ? 'button' : undefined}
            accessibilityLabel={canOpen ? t('chat.contact.open', { name }) : undefined}
            disabled={!canOpen}
            onPress={() => {
                if (person !== null) onOpenPerson?.(person.userId);
            }}
            style={styles.card}
        >
            <PersonFace name={name} image={person?.avatar ?? null} size={44} />
            <View style={styles.text}>
                <View style={styles.kind}>
                    <ContactGlyph color={c.muted} size={12} />
                    <ChatText style={[styles.caption, { color: c.muted }]}>{t('chat.contact.label')}</ChatText>
                </View>
                <ChatText style={[styles.name, { color: c.ink }]}>{name}</ChatText>
                <ChatText style={[styles.caption, { color: c.muted }]}>
                    {person === null
                        ? t('chat.contact.unavailable')
                        : [theirOwn, handleText(person)].filter((part) => part !== null).join(' · ')}
                </ChatText>
            </View>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    card: { flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 200, paddingVertical: 4 },
    text: { flexShrink: 1, gap: 1 },
    kind: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    name: { fontSize: 16, lineHeight: 21, fontWeight: '600' },
    caption: { fontSize: 12, lineHeight: 16 },
});
