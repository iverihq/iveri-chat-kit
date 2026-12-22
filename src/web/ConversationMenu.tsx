import { ChatConversationKind } from '@iveri/contracts/chat';
import type { ChatConversationSummary } from '@iveri/contracts/chat';
import { useState } from 'react';

import { useChatContext, useChatText, useNow } from '../provider/index.js';
import { isMuted, useConversationSettings } from '../query/index.js';
import { canChooseFolders, isConversationUnread } from '../util/index.js';

import { ChatMenu, type ChatMenuItem } from './ChatMenu.js';
import { ConfirmDialog } from './ConfirmDialog.js';
import { ConversationFoldersDialog } from './FolderDialogs.js';
import {
    ArchiveIcon,
    BellIcon,
    CheckIcon,
    FolderIcon,
    InfoIcon,
    LeaveIcon,
    MarkUnreadIcon,
    MuteIcon,
    PinIcon,
    TrashIcon,
} from './icons.js';

export interface ConversationMenuProps {
    conversation: ChatConversationSummary;
    /** The trigger's accessible name. */
    label: string;
    onOpenDetails?: () => void;
    /** After leaving or deleting for me, so the app can move away from a conversation that is gone. */
    onGone?: () => void;
    /** Actions only the caller knows about, drawn after the conversation's own. */
    extraItems?: ChatMenuItem[];
    triggerClassName?: string;
    /**
     * Offers "mark as unread" or "mark as read". Only where the conversation is a row in a list: inside an
     * open thread a mark would be taken away again as soon as it was read.
     */
    offerReadToggle?: boolean;
}

/**
 * My own settings for one conversation, as a menu: read or unread (in a list), pin, mute, archive, details,
 * leave, delete for me. A request offers no "mark as unread": it waits in its own list until I accept it.
 */
export function ConversationMenu({
    conversation,
    label,
    onOpenDetails,
    onGone,
    extraItems = [],
    triggerClassName,
    offerReadToggle = false,
}: Readonly<ConversationMenuProps>): React.JSX.Element {
    const t = useChatText();
    const { allowFolders } = useChatContext();
    const now = useNow();
    const settings = useConversationSettings(conversation.id);
    const [isFiling, setIsFiling] = useState(false);
    const [confirming, setConfirming] = useState<'delete' | 'leave' | null>(null);
    const muted = isMuted(conversation.mutedUntil, now);

    const isUnread = isConversationUnread(conversation);
    const readItems: ChatMenuItem[] =
        !offerReadToggle || conversation.isRequest
            ? []
            : [
                  isUnread
                      ? {
                            key: 'mark-read',
                            label: t('chat.action.mark-read'),
                            icon: <CheckIcon />,
                            onSelect: (): void => {
                                void settings.markRead(conversation.lastSeq).catch(() => undefined);
                            },
                        }
                      : {
                            key: 'mark-unread',
                            label: t('chat.action.mark-unread'),
                            icon: <MarkUnreadIcon />,
                            onSelect: (): void => {
                                void settings.markUnread().catch(() => undefined);
                            },
                        },
              ];

    const items: ChatMenuItem[] = [
        ...readItems,
        {
            key: 'pin',
            label: t(conversation.isPinned ? 'chat.action.unpin' : 'chat.action.pin'),
            icon: <PinIcon />,
            onSelect: (): void => {
                void settings.pin(!conversation.isPinned).catch(() => undefined);
            },
        },
        ...(allowFolders && canChooseFolders(conversation)
            ? [
                  {
                      key: 'folders',
                      label: t('chat.folders.file'),
                      icon: <FolderIcon />,
                      onSelect: (): void => {
                          setIsFiling(true);
                      },
                  },
              ]
            : []),
        ...(muted
            ? [
                  {
                      key: 'unmute',
                      label: t('chat.action.unmute'),
                      icon: <BellIcon />,
                      onSelect: (): void => {
                          void settings.mute(null).catch(() => undefined);
                      },
                  },
              ]
            : ([
                  { type: 'heading', key: 'mute-heading', label: t('chat.action.mute') },
                  ...(['8h', 'week', 'always'] as const).map((duration) => ({
                      key: `mute-${duration}`,
                      label: t(
                          duration === '8h'
                              ? 'chat.action.mute-8h'
                              : duration === 'week'
                                ? 'chat.action.mute-week'
                                : 'chat.action.mute-always',
                      ),
                      icon: <MuteIcon />,
                      onSelect: (): void => {
                          void settings.mute(duration).catch(() => undefined);
                      },
                  })),
              ] satisfies ChatMenuItem[])),
        { type: 'separator', key: 'separator-archive' },
        {
            key: 'archive',
            label: t(conversation.isArchived ? 'chat.action.unarchive' : 'chat.action.archive'),
            icon: <ArchiveIcon />,
            onSelect: (): void => {
                void settings.archive(!conversation.isArchived).catch(() => undefined);
            },
        },
        ...(onOpenDetails === undefined
            ? []
            : [{ key: 'details', label: t('chat.action.details'), icon: <InfoIcon />, onSelect: onOpenDetails }]),
        ...extraItems,
        { type: 'separator', key: 'separator-danger' },
        ...(conversation.kind === ChatConversationKind.GROUP
            ? [
                  {
                      key: 'leave',
                      label: t('chat.action.leave'),
                      icon: <LeaveIcon />,
                      tone: 'danger' as const,
                      onSelect: (): void => {
                          setConfirming('leave');
                      },
                  },
              ]
            : []),
        {
            key: 'delete',
            label: t('chat.action.delete-conversation'),
            icon: <TrashIcon />,
            tone: 'danger',
            onSelect: (): void => {
                setConfirming('delete');
            },
        },
    ];

    return (
        <>
            <ChatMenu label={label} items={items} triggerClassName={triggerClassName} />
            {isFiling && (
                <ConversationFoldersDialog
                    conversation={conversation}
                    onClose={() => {
                        setIsFiling(false);
                    }}
                />
            )}
            {confirming === 'delete' && (
                <ConfirmDialog
                    title={t('chat.delete-conversation.title')}
                    body={t('chat.delete-conversation.body')}
                    confirmLabel={t('chat.delete-conversation.confirm')}
                    onConfirm={async () => {
                        await settings.deleteForMe();
                        onGone?.();
                    }}
                    onClose={() => {
                        setConfirming(null);
                    }}
                />
            )}
            {confirming === 'leave' && (
                <ConfirmDialog
                    title={t('chat.group.leave-title')}
                    body={t('chat.group.leave-body')}
                    confirmLabel={t('chat.action.leave')}
                    onConfirm={async () => {
                        await settings.leave();
                        onGone?.();
                    }}
                    onClose={() => {
                        setConfirming(null);
                    }}
                />
            )}
        </>
    );
}
