import type { Nullable, UUID } from '@iveri/contracts';
import { CHAT_INVITE_LINK_NAME_MAX_LENGTH, CHAT_INVITE_LINKS_PER_GROUP } from '@iveri/contracts/chat';
import type { ChatInviteLink } from '@iveri/contracts/chat';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { useCloseInviteLink, useCreateInviteLink, useInviteLinks } from '../query/index.js';
import {
    describeError,
    describeInviteLinkError,
    INVITE_LINK_ENDS,
    INVITE_LINK_PLACES,
    inviteLinkLines,
    inviteLinkState,
    type ChatInviteLinkOption,
    formatNumber,
} from '../util/index.js';

import { ChatText } from './ChatText.js';
import { ChoiceChips } from './ChoiceChips.js';
import { useChatNative } from './native-context.js';
import { Sheet, SheetAction } from './Sheet.js';

export interface InviteLinksProps {
    conversationId: UUID;
    /** The address a code opens; without it the code itself is shown. */
    linkFor?: (code: string) => string;
    /** Draws a link as a picture a camera reads. */
    renderCode?: (link: string, label: string) => React.ReactNode;
    /** Opens the phone's own way of sending a link on. */
    share?: (link: string) => void;
    /** Whoever comes by a link waits to be let in. */
    needsApproval: boolean;
}

/** Every link a group is joined by, for its owners and admins, each with what can be done with it. */
export function InviteLinks({
    conversationId,
    linkFor,
    renderCode,
    share,
    needsApproval,
}: Readonly<InviteLinksProps>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const links = useInviteLinks(conversationId, { enabled: true });
    const [isCreating, setIsCreating] = useState(false);
    const [closing, setClosing] = useState<Nullable<ChatInviteLink>>(null);
    const list = links.data;

    return (
        <View>
            <ChatText style={[styles.padded, styles.caption, { color: c.muted }]}>
                {t(needsApproval ? 'chat.group.join-approval-hint' : 'chat.group.invite-hint')}
            </ChatText>
            {(list === undefined || list.length === 0) && (
                <ChatText style={[styles.padded, { color: c.muted, fontSize: 14 }]}>
                    {list !== undefined
                        ? t('chat.invite-link.empty')
                        : links.isError
                          ? describeError(links.error, translate)
                          : t('chat.common.loading')}
                </ChatText>
            )}
            {(list ?? []).map((link) => (
                <InviteLinkBlock
                    key={link.id}
                    link={link}
                    address={linkFor?.(link.code) ?? link.code}
                    renderCode={renderCode}
                    share={share}
                    onClose={() => {
                        setClosing(link);
                    }}
                />
            ))}
            {list !== undefined &&
                (list.length < CHAT_INVITE_LINKS_PER_GROUP ? (
                    <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                            setIsCreating(true);
                        }}
                        style={({ pressed }) => [styles.create, pressed && { backgroundColor: c.raised }]}
                    >
                        <ChatText style={{ color: c.accent, fontSize: 16, fontWeight: '600' }}>
                            {t('chat.invite-link.create')}
                        </ChatText>
                    </Pressable>
                ) : (
                    <ChatText style={[styles.padded, styles.caption, { color: c.muted }]}>
                        {t('chat.invite-link.limit', { max: CHAT_INVITE_LINKS_PER_GROUP })}
                    </ChatText>
                ))}

            {isCreating && (
                <InviteLinkModal
                    onClose={() => {
                        setIsCreating(false);
                    }}
                >
                    <CreateInviteLinkSheet
                        conversationId={conversationId}
                        onClose={() => {
                            setIsCreating(false);
                        }}
                    />
                </InviteLinkModal>
            )}
            {closing !== null && (
                <InviteLinkModal
                    onClose={() => {
                        setClosing(null);
                    }}
                >
                    <CloseInviteLinkSheet
                        conversationId={conversationId}
                        link={closing}
                        onClose={() => {
                            setClosing(null);
                        }}
                    />
                </InviteLinkModal>
            )}
        </View>
    );
}

function InviteLinkModal({
    onClose,
    children,
}: Readonly<{ onClose: () => void; children: React.ReactNode }>): React.JSX.Element {
    const t = useChatText();

    return (
        <Modal visible transparent animationType="slide" onRequestClose={onClose}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.fill}>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.common.close')}
                    style={styles.scrim}
                    onPress={onClose}
                />
                {children}
            </KeyboardAvoidingView>
        </Modal>
    );
}

function InviteLinkBlock({
    link,
    address,
    renderCode,
    share,
    onClose,
}: Readonly<{
    link: ChatInviteLink;
    address: string;
    renderCode?: InviteLinksProps['renderCode'];
    share?: InviteLinksProps['share'];
    onClose: () => void;
}>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale, timeZone } = useChatContext();
    const { theme, capabilities } = useChatNative();
    const c = theme.color;
    const now = useNow();
    const [isCodeShown, setIsCodeShown] = useState(false);
    const [isCopied, setIsCopied] = useState(false);
    const state = inviteLinkState(link, now);
    const name = link.name ?? t('chat.invite-link.unnamed');

    const action = (
        label: string,
        onPress: () => void,
        { color = c.accent, isExpanded }: { color?: string; isExpanded?: boolean } = {},
    ): React.JSX.Element => (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${name}`}
            accessibilityState={isExpanded === undefined ? undefined : { expanded: isExpanded }}
            onPress={onPress}
            hitSlop={4}
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
            <ChatText style={[styles.actionLabel, { color }]}>{label}</ChatText>
        </Pressable>
    );

    return (
        <View style={[styles.link, { borderBottomColor: c.line }]}>
            <View style={styles.heading}>
                <ChatText style={[styles.name, { color: c.ink }]}>{name}</ChatText>
                {state !== 'open' && (
                    <ChatText style={[styles.badge, { backgroundColor: c.sunken, color: c.inkSoft }]}>
                        {t(state === 'ended' ? 'chat.invite-link.ended' : 'chat.invite-link.full')}
                    </ChatText>
                )}
            </View>
            <ChatText selectable style={[styles.address, { color: c.inkSoft }]}>
                {address}
            </ChatText>
            <View>
                {inviteLinkLines(link, translate, { locale, timeZone, now }).map((line) => (
                    <ChatText key={line} style={[styles.caption, { color: c.muted }]}>
                        {line}
                    </ChatText>
                ))}
            </View>
            {isCodeShown && state === 'open' && renderCode !== undefined && (
                <View style={styles.code}>
                    <View style={[styles.codeFrame, { borderColor: c.line }]}>
                        {renderCode(address, t('chat.group.invite-code'))}
                    </View>
                    <ChatText style={[styles.codeHint, { color: c.inkSoft }]}>
                        {t('chat.group.invite-code-hint-app')}
                    </ChatText>
                </View>
            )}
            <View style={styles.actions}>
                {state === 'open' && (
                    <>
                        {share !== undefined &&
                            action(t('chat.invite-link.share'), () => {
                                share(address);
                            })}
                        {capabilities.copyText !== undefined &&
                            action(t(isCopied ? 'chat.invite-link.copied' : 'chat.invite-link.copy'), () => {
                                capabilities.copyText?.(address);
                                setIsCopied(true);
                            })}
                        {renderCode !== undefined &&
                            action(
                                t('chat.invite-link.code'),
                                () => {
                                    setIsCodeShown((shown) => !shown);
                                },
                                { isExpanded: isCodeShown },
                            )}
                    </>
                )}
                {action(t('chat.invite-link.close-one'), onClose, { color: c.critical })}
            </View>
        </View>
    );
}

function CloseInviteLinkSheet({
    conversationId,
    link,
    onClose,
}: Readonly<{ conversationId: UUID; link: ChatInviteLink; onClose: () => void }>): React.JSX.Element {
    const t = useChatText();
    const { translate } = useChatContext();
    const { theme } = useChatNative();
    const closeLink = useCloseInviteLink();
    const [problem, setProblem] = useState<Nullable<string>>(null);

    const close = async (): Promise<void> => {
        setProblem(null);
        try {
            await closeLink.mutateAsync({ conversationId, linkId: link.id });
            onClose();
        } catch (error: unknown) {
            setProblem(describeInviteLinkError(error, translate));
        }
    };

    return (
        <Sheet
            title={t('chat.invite-link.close')}
            problem={problem}
            actions={
                <>
                    <SheetAction label={t('chat.common.cancel')} onPress={onClose} />
                    <SheetAction
                        label={t('chat.invite-link.close')}
                        tone="danger"
                        disabled={closeLink.isPending}
                        onPress={() => {
                            void close();
                        }}
                    />
                </>
            }
        >
            <ChatText style={{ color: theme.color.inkSoft, fontSize: 15, lineHeight: 21 }}>
                {t('chat.invite-link.close-body', { name: link.name ?? t('chat.invite-link.unnamed') })}
            </ChatText>
        </Sheet>
    );
}

/** What it is for, until when it works and how many it lets in. Each may be left as it is. */
function CreateInviteLinkSheet({
    conversationId,
    onClose,
}: Readonly<{ conversationId: UUID; onClose: () => void }>): React.JSX.Element {
    const t = useChatText();
    const { translate, locale } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const createLink = useCreateInviteLink();
    const [name, setName] = useState('');
    const [expiresInHours, setExpiresInHours] = useState<Nullable<number>>(null);
    const [maxUses, setMaxUses] = useState<Nullable<number>>(null);
    const [problem, setProblem] = useState<Nullable<string>>(null);

    const labelled = (
        options: readonly ChatInviteLinkOption[],
    ): { key: string; value: Nullable<number>; label: string }[] =>
        options.map(({ key, value, labelKey }) => ({
            key,
            value,
            label: labelKey === null ? formatNumber(value ?? 0, locale) : t(labelKey),
        }));

    const create = async (): Promise<void> => {
        setProblem(null);
        try {
            await createLink.mutateAsync({ conversationId, name: name.trim(), expiresInHours, maxUses });
            onClose();
        } catch (error: unknown) {
            setProblem(describeInviteLinkError(error, translate));
        }
    };

    return (
        <Sheet
            title={t('chat.invite-link.create-title')}
            problem={problem}
            isLong
            actions={
                <>
                    <SheetAction label={t('chat.common.cancel')} onPress={onClose} />
                    <SheetAction
                        label={t('chat.invite-link.create-confirm')}
                        tone="primary"
                        disabled={createLink.isPending}
                        onPress={() => {
                            void create();
                        }}
                    />
                </>
            }
        >
            <ChatText style={[styles.label, { color: c.ink }]}>{t('chat.invite-link.name')}</ChatText>
            <TextInput
                value={name}
                maxLength={CHAT_INVITE_LINK_NAME_MAX_LENGTH}
                accessibilityLabel={t('chat.invite-link.name')}
                onChangeText={setName}
                style={[styles.input, { borderColor: c.line, color: c.ink, backgroundColor: c.canvas }]}
            />
            <ChatText style={[styles.caption, { color: c.muted }]}>{t('chat.invite-link.name-hint')}</ChatText>
            <ChatText style={[styles.label, { color: c.ink }]}>{t('chat.invite-link.end')}</ChatText>
            <ChoiceChips
                label={t('chat.invite-link.end')}
                options={labelled(INVITE_LINK_ENDS)}
                value={expiresInHours}
                onChange={setExpiresInHours}
            />
            <ChatText style={[styles.label, { color: c.ink }]}>{t('chat.invite-link.places')}</ChatText>
            <ChoiceChips
                label={t('chat.invite-link.places')}
                options={labelled(INVITE_LINK_PLACES)}
                value={maxUses}
                onChange={setMaxUses}
            />
        </Sheet>
    );
}

const styles = StyleSheet.create({
    fill: { flex: 1 },
    scrim: { flex: 1, backgroundColor: 'rgba(17, 23, 41, 0.4)' },
    padded: { paddingHorizontal: 16, paddingVertical: 10 },
    caption: { fontSize: 13, lineHeight: 18 },
    link: {
        gap: 8,
        paddingHorizontal: 16,
        paddingTop: 14,
        paddingBottom: 4,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    heading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    name: { flexShrink: 1, fontSize: 16, fontWeight: '600' },
    badge: { fontSize: 13, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
    address: { fontFamily: 'Courier', fontSize: 13 },
    // Four short words, so a phone holds them in one row and ten links do not bury the members.
    actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 8 },
    action: { minHeight: 44, justifyContent: 'center' },
    actionLabel: { fontSize: 14, fontWeight: '600' },
    pressed: { opacity: 0.6 },
    create: { paddingHorizontal: 16, paddingVertical: 14 },
    code: { alignItems: 'center', gap: 10 },
    // White in every theme: another phone's camera has to read it.
    codeFrame: {
        width: '100%',
        maxWidth: 248,
        aspectRatio: 1,
        borderWidth: 1,
        borderRadius: 10,
        overflow: 'hidden',
        backgroundColor: '#FFFFFF',
    },
    codeHint: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
    label: { fontSize: 14, fontWeight: '600', paddingTop: 4 },
    input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
});
