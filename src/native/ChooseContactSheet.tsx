import type { Nullable, UUID } from '@iveri/contracts';
import type { ChatPersonCard } from '@iveri/contracts/chat';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import { SEARCH_MIN_LENGTH, useContacts, usePeopleSearch, useSendContact } from '../query/index.js';
import { describeError, handleText } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { FolderSheetModal } from './FolderSheets.js';
import { useChatNative } from './native-context.js';
import { PersonFace } from './PersonFace.js';
import { Sheet, SheetAction } from './Sheet.js';

export interface ChooseContactSheetProps {
    /** Where the person chosen is sent. */
    conversationId: UUID;
    onClose: () => void;
}

/** Choosing somebody to pass on in this conversation: my contacts first, everybody once something is written. */
export function ChooseContactSheet({ conversationId, onClose }: Readonly<ChooseContactSheetProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, currentUserId } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const [query, setQuery] = useState('');
    const [chosen, setChosen] = useState<Nullable<ChatPersonCard>>(null);
    const [problem, setProblem] = useState<Nullable<string>>(null);
    const contacts = useContacts();
    const search = usePeopleSearch(query);
    const sending = useSendContact();
    const isSearching = query.trim().length >= SEARCH_MIN_LENGTH;
    const people = (isSearching ? search.results : (contacts.data ?? []).map((contact) => contact.person)).filter(
        (person) => person.userId !== currentUserId,
    );
    const isLoading = isSearching ? search.isFetching : contacts.isLoading;

    const send = async (): Promise<void> => {
        if (chosen === null) return;
        setProblem(null);
        const [{ error }] = await sending.mutateAsync({ userId: chosen.userId, conversationIds: [conversationId] });
        if (error === null) onClose();
        else setProblem(describeError(error, translate));
    };

    return (
        <FolderSheetModal onClose={onClose}>
            <Sheet
                title={t('chat.contact.send')}
                problem={problem}
                actions={
                    <>
                        <SheetAction label={t('chat.common.cancel')} onPress={onClose} />
                        <SheetAction
                            label={t('chat.composer.send')}
                            tone="primary"
                            disabled={chosen === null || sending.isPending}
                            onPress={() => {
                                void send();
                            }}
                        />
                    </>
                }
            >
                <TextInput
                    value={query}
                    onChangeText={setQuery}
                    autoCapitalize="none"
                    accessibilityLabel={t('chat.people.search')}
                    placeholder={t('chat.people.search')}
                    placeholderTextColor={c.faint}
                    style={[styles.search, { borderColor: c.line, color: c.ink }]}
                />
                <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
                    {!isLoading && people.length === 0 && (
                        <ChatText style={[styles.caption, { color: c.muted }]}>
                            {t(isSearching ? 'chat.people.empty' : 'chat.people.search-hint')}
                        </ChatText>
                    )}
                    {people.map((person) => {
                        const isChosen = chosen?.userId === person.userId;

                        return (
                            <Pressable
                                key={person.userId}
                                accessibilityRole="radio"
                                accessibilityState={{ checked: isChosen }}
                                aria-checked={isChosen}
                                onPress={() => {
                                    setChosen(isChosen ? null : person);
                                }}
                                style={[styles.row, isChosen && { backgroundColor: c.accentSoft }]}
                            >
                                <PersonFace name={person.displayName} image={person.avatar} size={40} />
                                <View style={styles.text}>
                                    <ChatText style={[styles.name, { color: c.ink }]}>{person.displayName}</ChatText>
                                    <ChatText style={[styles.caption, { color: c.muted }]} numberOfLines={1}>
                                        {handleText(person)}
                                    </ChatText>
                                </View>
                                <ChatText style={{ color: isChosen ? c.accent : c.faint }}>
                                    {isChosen ? '●' : '○'}
                                </ChatText>
                            </Pressable>
                        );
                    })}
                </ScrollView>
            </Sheet>
        </FolderSheetModal>
    );
}

const styles = StyleSheet.create({
    search: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
    list: { maxHeight: 340 },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 8,
        paddingHorizontal: 8,
        borderRadius: 10,
    },
    text: { flex: 1 },
    name: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
    caption: { fontSize: 13, lineHeight: 18 },
});
