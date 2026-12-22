import type { Nullable } from '@iveri/contracts';
import { CHAT_CONTACT_NAME_MAX_LENGTH } from '@iveri/contracts/chat';
import type { ChatContact, ChatPersonCard } from '@iveri/contracts/chat';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import { useNameContact } from '../query/index.js';
import { describeError, publicName } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

export interface NameContactModalProps {
    person: Pick<ChatPersonCard, 'userId' | 'displayName' | 'profileName'>;
    /** With the contact as the server now names them, for an app that keeps a list of its own. */
    onNamed?: (contact: ChatContact) => void;
    onClose: () => void;
}

/** My own name for a contact, on a phone. Mounted only while open. Only I see the name, which it says. */
export function NameContactModal({ person, onNamed, onClose }: Readonly<NameContactModalProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const naming = useNameContact();
    const hasOwnName = person.profileName !== undefined;
    const [name, setName] = useState(hasOwnName ? person.displayName : '');
    const canSave = name.trim().length > 0 && !naming.isPending;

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
        <Modal visible transparent animationType="slide" onRequestClose={onClose}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.frame}>
                <Pressable accessibilityLabel={t('chat.common.close')} style={styles.scrim} onPress={onClose} />
                <View
                    style={[
                        styles.sheet,
                        {
                            backgroundColor: c.surface,
                            borderTopLeftRadius: theme.radius.panel,
                            borderTopRightRadius: theme.radius.panel,
                        },
                    ]}
                >
                    <ChatText style={[styles.title, { color: c.ink }]}>
                        {t('chat.contact.name-title', { name: publicName(person) })}
                    </ChatText>
                    <TextInput
                        value={name}
                        autoFocus
                        autoComplete="off"
                        maxLength={CHAT_CONTACT_NAME_MAX_LENGTH}
                        accessibilityLabel={t('chat.contact.name-label')}
                        placeholder={publicName(person)}
                        placeholderTextColor={c.faint}
                        onChangeText={setName}
                        onSubmitEditing={() => {
                            if (canSave) save(name.trim());
                        }}
                        style={[styles.input, { borderColor: c.line, color: c.ink }]}
                    />
                    <ChatText style={[styles.caption, { color: c.muted }]}>{t('chat.contact.name-hint')}</ChatText>
                    {naming.error !== null && (
                        <ChatText accessibilityRole="alert" style={[styles.caption, { color: c.critical }]}>
                            {describeError(naming.error, translate)}
                        </ChatText>
                    )}
                    <View style={styles.actions}>
                        {hasOwnName && (
                            <Pressable
                                accessibilityRole="button"
                                disabled={naming.isPending}
                                onPress={() => {
                                    save(null);
                                }}
                                style={styles.button}
                            >
                                <ChatText style={{ color: c.ink, fontSize: 16 }}>
                                    {t('chat.contact.name-reset')}
                                </ChatText>
                            </Pressable>
                        )}
                        <Pressable accessibilityRole="button" onPress={onClose} style={styles.button}>
                            <ChatText style={{ color: c.ink, fontSize: 16 }}>{t('chat.common.cancel')}</ChatText>
                        </Pressable>
                        <Pressable
                            accessibilityRole="button"
                            accessibilityState={{ disabled: !canSave }}
                            disabled={!canSave}
                            onPress={() => {
                                save(name.trim());
                            }}
                            style={[styles.button, { backgroundColor: c.accent, opacity: canSave ? 1 : 0.5 }]}
                        >
                            <ChatText style={{ color: c.accentInk, fontSize: 16, fontWeight: '600' }}>
                                {t('chat.common.save')}
                            </ChatText>
                        </Pressable>
                    </View>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

const styles = StyleSheet.create({
    frame: { flex: 1 },
    scrim: { flex: 1, backgroundColor: 'rgba(17, 23, 41, 0.4)' },
    sheet: { gap: 10, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 28 },
    title: { fontSize: 18, fontWeight: '600' },
    input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
    caption: { fontSize: 13, lineHeight: 18 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
    button: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
});
