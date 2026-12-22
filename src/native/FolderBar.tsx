import type { Maybe, UUID } from '@iveri/contracts';
import type { ChatFolders } from '@iveri/contracts/chat';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import { fitFolders, folderEntries, formatUnreadBadge, isEntryUnread, type FolderEntry } from '../util/index.js';

import { ChatText } from './ChatText.js';
import { useChatNative } from './native-context.js';
import { useFolderEntryLabel } from './use-folder-entry-label.js';

const GAP = 6;
const MORE = 'more';

export interface FolderBarProps {
    folders: ChatFolders;
    selectedId: Maybe<UUID>;
    onSelect: (folderId: UUID | null) => void;
    /** With what did not fit, for the sheet that lists it. */
    onMore: (hidden: FolderEntry[]) => void;
}

/**
 * "All" and my folders over the phone's inbox, on one line, with what does not fit behind "More": the row never scrolls
 * sideways. Every entry is laid out once out of sight, and only what is then known to fit is drawn.
 */
export function FolderBar({ folders, selectedId, onSelect, onMore }: Readonly<FolderBarProps>): React.JSX.Element {
    const t = useChatText();
    const { locale } = useChatContext();
    const { theme } = useChatNative();
    const c = theme.color;
    const labelOf = useFolderEntryLabel();
    const [available, setAvailable] = useState<number | null>(null);
    const [widths, setWidths] = useState<ReadonlyMap<string, number>>(new Map());
    const entries = folderEntries(folders, t('chat.folders.all'));
    const selectedIndex = Math.max(
        0,
        entries.findIndex((entry) => entry.id === (selectedId ?? null)),
    );
    const isMeasured = available !== null && entries.every((entry) => widths.has(entry.id ?? 'all'));
    const shown = isMeasured
        ? fitFolders({
              widths: entries.map((entry) => widths.get(entry.id ?? 'all') ?? 0),
              available,
              moreWidth: widths.get(MORE) ?? 0,
              gap: GAP,
              selectedIndex,
          })
        : [0, selectedIndex];
    const hidden = isMeasured ? entries.filter((_entry, index) => !shown.includes(index)) : [];
    const hasHiddenUnread = hidden.some(isEntryUnread);

    const measure = (key: string, width: number): void => {
        setWidths((current) => (current.get(key) === width ? current : new Map(current).set(key, width)));
    };
    const mark = (entry: FolderEntry, isSelected: boolean): React.JSX.Element | null => {
        const badge = formatUnreadBadge(entry.unreadCount, locale);
        if (badge.length > 0) {
            return <ChatText style={[styles.badge, { color: isSelected ? c.accent : c.inkSoft }]}>{badge}</ChatText>;
        }

        return entry.hasMarkedUnread ? <View style={[styles.dot, { backgroundColor: c.accent }]} /> : null;
    };
    const face = (entry: FolderEntry, isSelected: boolean): React.JSX.Element => (
        <>
            <ChatText
                numberOfLines={1}
                style={[
                    styles.name,
                    { fontWeight: isSelected ? '600' : '500', color: isSelected ? c.accent : c.muted },
                ]}
            >
                {entry.name}
            </ChatText>
            {mark(entry, isSelected)}
        </>
    );

    return (
        <View
            style={styles.frame}
            onLayout={(event) => {
                setAvailable(event.nativeEvent.layout.width);
            }}
        >
            <View accessibilityLabel={t('chat.folders.title')} style={styles.row}>
                {entries.map((entry, index) => {
                    if (!shown.includes(index)) return null;
                    const isSelected = index === selectedIndex;

                    return (
                        <Pressable
                            key={entry.id ?? 'all'}
                            accessibilityRole="button"
                            accessibilityState={{ selected: isSelected }}
                            aria-pressed={isSelected}
                            accessibilityLabel={labelOf(entry)}
                            onPress={() => {
                                onSelect(entry.id);
                            }}
                            style={[
                                styles.chip,
                                // Only the chosen one gives way, when it is longer than the row itself.
                                isSelected
                                    ? { backgroundColor: c.accentSoft, borderColor: c.accentLine, flexShrink: 1 }
                                    : { borderColor: c.line, flexShrink: 0 },
                            ]}
                        >
                            {face(entry, isSelected)}
                        </Pressable>
                    );
                })}
                {hidden.length > 0 && (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t(hasHiddenUnread ? 'chat.folders.more-unread' : 'chat.folders.more-label')}
                        onPress={() => {
                            onMore(hidden);
                        }}
                        style={[styles.chip, styles.more, { borderColor: c.line }]}
                    >
                        <ChatText style={[styles.name, { fontWeight: '500', color: c.muted }]}>
                            {t('chat.folders.more')}
                        </ChatText>
                        {hasHiddenUnread && <View style={[styles.dot, { backgroundColor: c.accent }]} />}
                    </Pressable>
                )}
            </View>
            <View
                aria-hidden
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                pointerEvents="none"
                style={styles.ruler}
            >
                {entries.map((entry) => (
                    <View
                        key={entry.id ?? 'all'}
                        style={[styles.chip, styles.whole]}
                        onLayout={(event) => {
                            measure(entry.id ?? 'all', event.nativeEvent.layout.width);
                        }}
                    >
                        {face(entry, true)}
                    </View>
                ))}
                <View
                    style={[styles.chip, styles.whole]}
                    onLayout={(event) => {
                        measure(MORE, event.nativeEvent.layout.width);
                    }}
                >
                    <ChatText style={[styles.name, { fontWeight: '500' }]}>{t('chat.folders.more')}</ChatText>
                    <View style={styles.dot} />
                </View>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    frame: { marginHorizontal: 12, marginBottom: 8 },
    row: { flexDirection: 'row', gap: GAP },
    chip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 34,
        minWidth: 0,
        paddingHorizontal: 12,
        borderWidth: 1,
        borderColor: 'transparent',
        borderRadius: 17,
    },
    more: { flexShrink: 0, marginLeft: 'auto' },
    whole: { position: 'absolute', left: 0, top: 0 },
    name: { flexShrink: 1, fontSize: 14 },
    badge: { fontSize: 12, fontWeight: '600' },
    dot: { width: 8, height: 8, borderRadius: 4 },
    // As wide as any name can be and no height, so nothing is wrapped to the screen and nothing is seen.
    ruler: { position: 'absolute', left: 0, top: 0, width: 1000, height: 0, overflow: 'hidden', opacity: 0 },
});
