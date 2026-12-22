import type { UUID } from '@iveri/contracts';
import { CHAT_FOLDER_LIMIT, CHAT_FOLDER_NAME_MAX_LENGTH } from '@iveri/contracts/chat';
import type { ChatConversationSummary } from '@iveri/contracts/chat';
import { useState, type ReactNode } from 'react';
import {
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    TextInput,
    View,
} from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import { useConversationFolders, useFoldersEditor, useInbox, type FoldersEditorOptions } from '../query/index.js';
import { canChooseFolders, conversationHeading, describeFolderError } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';

interface ActionProps {
    label: string;
    onPress: () => void;
    tone?: 'default' | 'primary' | 'danger';
    disabled?: boolean;
}

function Action({ label, onPress, tone = 'default', disabled = false }: Readonly<ActionProps>): React.JSX.Element {
    const { theme } = useChatNative();
    const c = theme.color;
    const background = tone === 'primary' ? c.accent : tone === 'danger' ? c.critical : undefined;

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={onPress}
            style={[styles.button, { backgroundColor: background, opacity: disabled ? 0.5 : 1 }]}
        >
            <ChatText
                style={{
                    color: tone === 'primary' ? c.accentInk : tone === 'danger' ? '#ffffff' : c.ink,
                    fontSize: 16,
                    fontWeight: tone === 'default' ? '400' : '600',
                }}
            >
                {label}
            </ChatText>
        </Pressable>
    );
}

/** A line to tick, with its whole width as the target. */
function Choice({
    label,
    isChosen,
    onPress,
}: Readonly<{ label: string; isChosen: boolean; onPress: () => void }>): React.JSX.Element {
    const { theme } = useChatNative();
    const c = theme.color;

    return (
        <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isChosen }}
            aria-checked={isChosen}
            onPress={onPress}
            style={[styles.choice, isChosen && { backgroundColor: c.accentSoft }]}
        >
            <ChatText style={[styles.choiceText, { color: c.ink }]}>{label}</ChatText>
            <ChatText style={{ color: isChosen ? c.accent : c.faint }}>{isChosen ? '●' : '○'}</ChatText>
        </Pressable>
    );
}

function NameField({
    value,
    onChange,
    onSubmit,
}: Readonly<{ value: string; onChange: (name: string) => void; onSubmit: () => void }>): React.JSX.Element {
    const t = useChatText();
    const { theme } = useChatNative();
    const c = theme.color;

    return (
        <TextInput
            value={value}
            autoFocus
            autoComplete="off"
            maxLength={CHAT_FOLDER_NAME_MAX_LENGTH}
            accessibilityLabel={t('chat.folders.name-label')}
            placeholder={t('chat.folders.name-label')}
            placeholderTextColor={c.faint}
            onChangeText={onChange}
            onSubmitEditing={onSubmit}
            style={[styles.input, { borderColor: c.line, color: c.ink }]}
        />
    );
}

function Sheet({
    title,
    children,
    problem,
    actions,
}: Readonly<{ title: string; children?: ReactNode; problem: string | null; actions: ReactNode }>): React.JSX.Element {
    const { theme } = useChatNative();
    const c = theme.color;

    return (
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
            <ChatText accessibilityRole="header" style={[styles.title, { color: c.ink }]}>
                {title}
            </ChatText>
            {children}
            {problem !== null && (
                <ChatText accessibilityRole="alert" style={[styles.caption, { color: c.critical }]}>
                    {problem}
                </ChatText>
            )}
            <View style={styles.actions}>{actions}</View>
        </View>
    );
}

export interface FolderSheetModalProps {
    onClose: () => void;
    children: ReactNode;
}

/** What the sheets below are drawn in: up from the bottom, above the keyboard. Mounted only while open. */
export function FolderSheetModal({ onClose, children }: Readonly<FolderSheetModalProps>): React.JSX.Element {
    const t = useChatText();

    return (
        <Modal visible transparent animationType="slide" onRequestClose={onClose}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.frame}>
                <Pressable accessibilityLabel={t('chat.common.close')} style={styles.scrim} onPress={onClose} />
                {children}
            </KeyboardAvoidingView>
        </Modal>
    );
}

export interface ConversationFoldersSheetProps {
    conversation: ChatConversationSummary;
    onClose: () => void;
}

/** Which of my folders a conversation is in, on a phone. Nothing changes until Save. */
export function ConversationFoldersSheet({
    conversation,
    onClose,
}: Readonly<ConversationFoldersSheetProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const filing = useConversationFolders(conversation);

    const save = async (): Promise<void> => {
        if (!filing.isPending && (await filing.save())) onClose();
    };

    return (
        <Sheet
            title={t('chat.folders.file-title', { title: conversationHeading(conversation, translate).title })}
            problem={
                filing.hasFailed
                    ? t('chat.folders.failed')
                    : filing.error === null
                      ? null
                      : describeFolderError(filing.error, translate)
            }
            actions={
                <>
                    <Action label={t('chat.common.cancel')} onPress={onClose} />
                    <Action
                        label={t('chat.common.save')}
                        tone="primary"
                        disabled={filing.isPending}
                        onPress={() => {
                            void save();
                        }}
                    />
                </>
            }
        >
            <ChatText style={[styles.caption, { color: c.muted }]}>{t('chat.folders.hint')}</ChatText>
            {filing.isLoading && (
                <ChatText style={[styles.caption, { color: c.muted }]}>{t('chat.common.loading')}</ChatText>
            )}
            {filing.folders.length > 0 && (
                <ScrollView
                    style={styles.list}
                    keyboardShouldPersistTaps="handled"
                    accessibilityLabel={t('chat.folders.title')}
                >
                    {filing.folders.map((folder) => (
                        <Choice
                            key={folder.id}
                            label={folder.name}
                            isChosen={filing.chosen.has(folder.id)}
                            onPress={() => {
                                filing.toggle(folder.id);
                            }}
                        />
                    ))}
                </ScrollView>
            )}
            {filing.newName !== null ? (
                <NameField
                    value={filing.newName}
                    onChange={filing.setNewName}
                    onSubmit={() => {
                        void save();
                    }}
                />
            ) : (
                filing.isReady &&
                (filing.folders.length < CHAT_FOLDER_LIMIT ? (
                    <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                            filing.setNewName('');
                        }}
                        style={styles.link}
                    >
                        <ChatText style={[styles.linkText, { color: c.accent }]}>
                            {`+ ${t('chat.folders.new')}`}
                        </ChatText>
                    </Pressable>
                ) : (
                    <ChatText style={[styles.caption, { color: c.muted }]}>
                        {t('chat.folders.problem.limit', { max: CHAT_FOLDER_LIMIT })}
                    </ChatText>
                ))
            )}
        </Sheet>
    );
}

export type FoldersSheetProps = FoldersEditorOptions;

/** My folders on a phone: making, naming, ordering and deleting them, and choosing what is in one. */
export function FoldersSheet(props: Readonly<FoldersSheetProps>): React.JSX.Element {
    const { onClose } = props;
    const t = useChatText();
    const { translate } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const editor = useFoldersEditor(props);
    const { step, folders } = editor;
    const problem = editor.hasFailed
        ? t('chat.folders.failed')
        : editor.error === null
          ? null
          : describeFolderError(editor.error, translate);
    const cancel = <Action label={t('chat.common.cancel')} onPress={editor.back} />;

    if (step.type === 'name') {
        return (
            <Sheet
                title={t(step.folder === null ? 'chat.folders.new' : 'chat.folders.rename-title')}
                problem={problem}
                actions={
                    <>
                        {cancel}
                        <Action
                            label={t(step.folder === null ? 'chat.folders.make' : 'chat.common.save')}
                            tone="primary"
                            disabled={editor.isPending || editor.name.trim().length === 0}
                            onPress={editor.submitName}
                        />
                    </>
                }
            >
                <NameField value={editor.name} onChange={editor.setName} onSubmit={editor.submitName} />
                <ChatText style={[styles.caption, { color: c.muted }]}>{t('chat.folders.hint')}</ChatText>
            </Sheet>
        );
    }

    if (step.type === 'delete') {
        return (
            <Sheet
                title={t('chat.folders.delete-title', { name: step.folder.name })}
                problem={problem}
                actions={
                    <>
                        {cancel}
                        <Action
                            label={t('chat.folders.delete-confirm')}
                            tone="danger"
                            disabled={editor.isPending}
                            onPress={editor.submitDelete}
                        />
                    </>
                }
            >
                <ChatText style={[styles.body, { color: c.inkSoft }]}>{t('chat.folders.delete-body')}</ChatText>
            </Sheet>
        );
    }

    if (step.type === 'choose') {
        return (
            <Sheet
                title={t('chat.folders.choose-title', { name: step.folder.name })}
                problem={problem}
                actions={
                    <>
                        {cancel}
                        <Action
                            label={t('chat.common.save')}
                            tone="primary"
                            disabled={editor.isPending}
                            onPress={editor.submitChoice}
                        />
                    </>
                }
            >
                <ConversationChoice folderId={step.folder.id} choice={editor.choice} onChoose={editor.choose} />
            </Sheet>
        );
    }

    return (
        <Sheet
            title={t('chat.folders.title')}
            problem={problem}
            actions={
                <>
                    <Action label={t('chat.common.close')} onPress={onClose} />
                    <Action
                        label={t('chat.folders.new')}
                        tone="primary"
                        disabled={!editor.isReady || folders.length >= CHAT_FOLDER_LIMIT}
                        onPress={() => {
                            editor.go({ type: 'name', folder: null });
                        }}
                    />
                </>
            }
        >
            <ChatText style={[styles.caption, { color: c.muted }]}>{t('chat.folders.hint')}</ChatText>
            {editor.isLoading && (
                <ChatText style={[styles.caption, { color: c.muted }]}>{t('chat.common.loading')}</ChatText>
            )}
            {editor.isReady && folders.length === 0 && (
                <View style={styles.empty}>
                    <ChatText style={{ fontSize: 16, fontWeight: '600', color: c.ink }}>
                        {t('chat.folders.empty')}
                    </ChatText>
                    <ChatText style={[styles.caption, styles.centered, { color: c.muted }]}>
                        {t('chat.folders.empty-hint')}
                    </ChatText>
                </View>
            )}
            {folders.length > 0 && (
                <ScrollView style={styles.list} accessibilityLabel={t('chat.folders.title')}>
                    {folders.map((folder, index) => (
                        <View key={folder.id} style={[styles.folder, { borderBottomColor: c.line }]}>
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={t('chat.folders.choose-of', { name: folder.name })}
                                onPress={() => {
                                    editor.go({ type: 'choose', folder });
                                }}
                                style={styles.folderName}
                            >
                                <ChatText style={{ fontSize: 16, color: c.ink }}>{folder.name}</ChatText>
                                <ChatText style={[styles.caption, { color: c.muted }]}>
                                    {t('chat.folders.count', { count: folder.conversationCount })}
                                </ChatText>
                            </Pressable>
                            {(
                                [
                                    { glyph: '↑', label: 'chat.folders.move-up', step: -1, isOff: index === 0 },
                                    {
                                        glyph: '↓',
                                        label: 'chat.folders.move-down',
                                        step: 1,
                                        isOff: index === folders.length - 1,
                                    },
                                    { glyph: '✎', label: 'chat.folders.rename', step: 'name', isOff: false },
                                    { glyph: '✕', label: 'chat.folders.delete', step: 'delete', isOff: false },
                                ] as const
                            ).map(({ glyph, label, step: action, isOff }) => (
                                <Pressable
                                    key={label}
                                    accessibilityRole="button"
                                    accessibilityLabel={t(label, { name: folder.name })}
                                    accessibilityState={{ disabled: isOff }}
                                    disabled={isOff}
                                    onPress={() => {
                                        if (typeof action === 'number') editor.move(folder.id, action);
                                        else editor.go({ type: action, folder });
                                    }}
                                    style={({ pressed }) => [
                                        styles.glyph,
                                        pressed && { backgroundColor: c.raised },
                                        isOff && { opacity: 0.3 },
                                    ]}
                                >
                                    <ChatText style={{ fontSize: 18, color: c.muted }}>{glyph}</ChatText>
                                </Pressable>
                            ))}
                        </View>
                    ))}
                </ScrollView>
            )}
            {folders.length >= CHAT_FOLDER_LIMIT && (
                <ChatText style={[styles.caption, { color: c.muted }]}>
                    {t('chat.folders.problem.limit', { max: CHAT_FOLDER_LIMIT })}
                </ChatText>
            )}
        </Sheet>
    );
}

interface ConversationChoiceProps {
    folderId: UUID;
    choice: ReadonlyMap<UUID, boolean>;
    onChoose: (conversationId: UUID, isIn: boolean, wasIn: boolean) => void;
}

/** My inbox as a list to tick: what is in the folder is ticked already. */
function ConversationChoice({ folderId, choice, onChoose }: Readonly<ConversationChoiceProps>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const inbox = useInbox('inbox');
    const [query, setQuery] = useState('');
    const wanted = query.trim().toLocaleLowerCase(locale);
    const rows = inbox.conversations
        .filter(canChooseFolders)
        .map((conversation) => ({ conversation, title: conversationHeading(conversation, translate).title }))
        .filter(({ title }) => wanted.length === 0 || title.toLocaleLowerCase(locale).includes(wanted));

    return (
        <>
            <TextInput
                value={query}
                onChangeText={setQuery}
                accessibilityLabel={t('chat.forward.search')}
                placeholder={t('chat.forward.search')}
                placeholderTextColor={c.faint}
                style={[styles.input, { borderColor: c.line, color: c.ink }]}
            />
            <ScrollView
                style={styles.list}
                keyboardShouldPersistTaps="handled"
                accessibilityLabel={t('chat.forward.choices')}
            >
                {rows.length === 0 && (
                    <ChatText style={[styles.caption, { color: c.muted }]}>
                        {inbox.isLoading
                            ? t('chat.common.loading')
                            : inbox.isError
                              ? t('chat.inbox.error')
                              : t('chat.folders.choose-empty')}
                    </ChatText>
                )}
                {rows.map(({ conversation, title }) => {
                    const wasIn = conversation.folderIds?.includes(folderId) === true;
                    const isChosen = choice.get(conversation.id) ?? wasIn;

                    return (
                        <Choice
                            key={conversation.id}
                            label={title}
                            isChosen={isChosen}
                            onPress={() => {
                                onChoose(conversation.id, !isChosen, wasIn);
                            }}
                        />
                    );
                })}
                {inbox.hasMore && (
                    <Pressable
                        accessibilityRole="button"
                        disabled={inbox.isLoadingMore}
                        onPress={inbox.loadMore}
                        style={styles.link}
                    >
                        <ChatText style={[styles.linkText, { color: c.accent }]}>
                            {t(inbox.isLoadingMore ? 'chat.common.loading' : 'chat.common.show-more')}
                        </ChatText>
                    </Pressable>
                )}
            </ScrollView>
        </>
    );
}

const styles = StyleSheet.create({
    frame: { flex: 1 },
    scrim: { flex: 1, backgroundColor: 'rgba(17, 23, 41, 0.4)' },
    sheet: { gap: 10, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 28 },
    title: { fontSize: 18, fontWeight: '600' },
    body: { fontSize: 15, lineHeight: 21 },
    caption: { fontSize: 13, lineHeight: 18 },
    centered: { textAlign: 'center' },
    input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
    list: { maxHeight: 320 },
    choice: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 12,
        paddingHorizontal: 8,
        borderRadius: 10,
    },
    choiceText: { flex: 1, fontSize: 16 },
    folder: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
    folderName: { flex: 1, minWidth: 0, gap: 2, paddingVertical: 10 },
    glyph: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
    link: { alignSelf: 'flex-start', paddingVertical: 8 },
    linkText: { fontSize: 15, fontWeight: '600' },
    empty: { alignItems: 'center', gap: 4, paddingVertical: 16 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
    button: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
});
