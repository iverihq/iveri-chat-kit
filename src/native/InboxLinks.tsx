import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useChatText } from '../provider/index.js';

import { CalendarGlyph } from './CalendarGlyph.js';
import { ChatText } from './ChatText.js';
import { ClockGlyph } from './ClockGlyph.js';
import { FolderGlyph } from './FolderGlyph.js';
import { useChatNative } from './native-context.js';

/** A list of my own that stands in place of the inbox. */
export type InboxOwnList = 'starred' | 'mentions' | 'events' | 'reminders';
export type InboxLink = InboxOwnList | 'folders';

const LINK_KEYS = {
    starred: 'chat.starred.title',
    mentions: 'chat.mentions.title',
    events: 'chat.event.mine-title',
    reminders: 'chat.reminder.mine-title',
    folders: 'chat.folders.title',
} as const;

function LinkGlyph({ link, color }: Readonly<{ link: InboxLink; color: string }>): React.JSX.Element {
    if (link === 'events') return <CalendarGlyph color={color} />;
    if (link === 'reminders') return <ClockGlyph color={color} size={18} />;
    if (link === 'mentions') return <ChatText style={[styles.at, { color }]}>@</ChatText>;
    if (link === 'folders') return <FolderGlyph color={color} />;

    return <ChatText style={[styles.star, { color }]}>★</ChatText>;
}

/** More than these would push the conversations down by another row. */
const MOST_ON_A_ROW = 2;

/**
 * What is kept beside the conversations, over their list. Two share a row; more stand in one line that slides sideways,
 * each as wide as its name, since a Georgian or Russian name does not fit a quarter of a phone and is never cut.
 */
export function InboxLinks({
    links,
    onOpen,
}: Readonly<{ links: readonly InboxLink[]; onOpen: (link: InboxLink) => void }>): React.JSX.Element {
    const t = useChatText();
    const c = useChatNative().theme.color;

    const slides = links.length > MOST_ON_A_ROW;

    const entries = links.map((link) => (
        <Pressable
            key={link}
            accessibilityRole="button"
            onPress={() => {
                onOpen(link);
            }}
            style={({ pressed }) => [
                styles.link,
                !slides && styles.shared,
                { backgroundColor: pressed ? c.sunken : c.raised },
            ]}
        >
            <View
                aria-hidden
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={styles.glyph}
            >
                <LinkGlyph link={link} color={c.accent} />
            </View>
            <ChatText style={[styles.label, !slides && styles.sharedLabel, { color: c.ink }]}>
                {t(LINK_KEYS[link])}
            </ChatText>
        </Pressable>
    ));

    if (!slides) return <View style={[styles.links, styles.line]}>{entries}</View>;

    return (
        <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={styles.line}
            contentContainerStyle={styles.links}
        >
            {entries}
        </ScrollView>
    );
}

/** Over a list of my own: what it is, and the way back to the conversations. */
export function InboxOwnListHeader({
    list,
    onBack,
}: Readonly<{ list: InboxOwnList; onBack: () => void }>): React.JSX.Element {
    const t = useChatText();
    const c = useChatNative().theme.color;

    return (
        <View style={[styles.header, { borderBottomColor: c.line }]}>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('chat.starred.back')}
                onPress={onBack}
                style={({ pressed }) => [styles.back, pressed && { backgroundColor: c.raised }]}
            >
                <ChatText style={{ fontSize: 26, lineHeight: 30, color: c.accent }}>‹</ChatText>
            </Pressable>
            <ChatText accessibilityRole="header" style={[styles.title, { color: c.ink }]}>
                {t(LINK_KEYS[list])}
            </ChatText>
        </View>
    );
}

const styles = StyleSheet.create({
    // It never grows, or the list of conversations under it would share the screen with it.
    line: { flexGrow: 0, flexShrink: 0, marginTop: 8 },
    links: { flexDirection: 'row', gap: 8, paddingHorizontal: 12 },
    shared: { flex: 1 },
    sharedLabel: { flex: 1 },
    link: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 44,
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 10,
    },
    glyph: { width: 22, alignItems: 'center' },
    star: { fontSize: 18, lineHeight: 22 },
    at: { fontSize: 18, lineHeight: 22, fontWeight: '600' },
    label: { fontSize: 14, lineHeight: 18, fontWeight: '500' },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    title: { flex: 1, fontSize: 17, lineHeight: 22, fontWeight: '600' },
});
