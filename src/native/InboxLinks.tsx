import { Pressable, StyleSheet, View } from 'react-native';

import { useChatContext, useChatText } from '../provider/index.js';
import { formatUnreadBadge, splitInboxLinks, type InboxLink, type InboxOwnList } from '../util/index.js';

import { CalendarGlyph } from './CalendarGlyph.js';
import { ChatText } from './ChatText.js';
import { ClockGlyph } from './ClockGlyph.js';
import { FolderGlyph } from './FolderGlyph.js';
import { useChatNative } from './native-context.js';

const LINK_KEYS = {
    starred: 'chat.starred.title',
    mentions: 'chat.mentions.title',
    events: 'chat.event.mine-title',
    reminders: 'chat.reminder.mine-title',
    folders: 'chat.folders.title',
} as const;

/** The same in a word or two, for a third of a narrow phone. */
const SHORT_KEYS = {
    starred: 'chat.inbox.links.starred',
    mentions: 'chat.inbox.links.mentions',
    events: 'chat.inbox.links.events',
    reminders: 'chat.reminder.mine-title',
    folders: 'chat.folders.title',
} as const;

/** What waits for me behind a link: how many, and the same in words for a screen reader. */
export type InboxLinksWaiting = Partial<Record<InboxLink, { count: number; label: string }>>;

function LinkGlyph({ link, color }: Readonly<{ link: InboxLink; color: string }>): React.JSX.Element {
    if (link === 'events') return <CalendarGlyph color={color} />;
    if (link === 'reminders') return <ClockGlyph color={color} size={18} />;
    if (link === 'mentions') return <ChatText style={[styles.at, { color }]}>@</ChatText>;
    if (link === 'folders') return <FolderGlyph color={color} />;

    return <ChatText style={[styles.star, { color }]}>★</ChatText>;
}

/** Side by side with their whole names. */
const MOST_IN_FULL = 2;
function WaitingMark({ count }: Readonly<{ count: number }>): React.JSX.Element {
    const { locale } = useChatContext();
    const c = useChatNative().theme.color;

    return (
        <View style={[styles.mark, { backgroundColor: c.accent }]}>
            <ChatText style={[styles.markText, { color: c.accentInk }]}>{formatUnreadBadge(count, locale)}</ChatText>
        </View>
    );
}

/**
 * What is kept beside the conversations, over their list, always on one line that never scrolls sideways. One or two
 * stand with their whole names; three are tiles with short ones; from four on the third tile is "More", which opens
 * `MoreInboxLinksSheet`.
 */
export function InboxLinks({
    links,
    waiting = {},
    onOpen,
    onMore,
}: Readonly<{
    links: readonly InboxLink[];
    waiting?: InboxLinksWaiting;
    onOpen: (link: InboxLink) => void;
    onMore: () => void;
}>): React.JSX.Element {
    const t = useChatText();
    const c = useChatNative().theme.color;
    const isTiled = links.length > MOST_IN_FULL;
    const { shown, hidden } = splitInboxLinks(links);
    const behind = hidden.flatMap((link) => waiting[link] ?? []);

    const entry = (
        key: string,
        face: { name: string; glyph: React.ReactNode; count: number; label?: string },
        onPress: () => void,
    ): React.JSX.Element => (
        <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={face.label}
            onPress={onPress}
            style={({ pressed }) => [
                styles.link,
                isTiled ? styles.tile : styles.full,
                { backgroundColor: pressed ? c.sunken : c.raised },
            ]}
        >
            <View
                aria-hidden
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={styles.glyph}
            >
                {face.glyph}
                {face.count > 0 && <WaitingMark count={face.count} />}
            </View>
            <ChatText style={[styles.label, isTiled ? styles.tileLabel : styles.sharedLabel, { color: c.ink }]}>
                {face.name}
            </ChatText>
        </Pressable>
    );

    return (
        <View style={styles.links}>
            {shown.map((link) => {
                const name = t((isTiled ? SHORT_KEYS : LINK_KEYS)[link]);
                const mark = waiting[link];

                return entry(
                    link,
                    {
                        name,
                        glyph: <LinkGlyph link={link} color={c.accent} />,
                        count: mark?.count ?? 0,
                        label: mark && `${name}. ${mark.label}`,
                    },
                    () => {
                        onOpen(link);
                    },
                );
            })}
            {hidden.length > 0 &&
                entry(
                    'more',
                    {
                        name: t('chat.inbox.links.more'),
                        glyph: <ChatText style={[styles.dots, { color: c.accent }]}>•••</ChatText>,
                        count: behind.reduce((sum, mark) => sum + mark.count, 0),
                        label: [
                            t('chat.inbox.links.more-label', { count: hidden.length }),
                            ...behind.map((mark) => mark.label),
                        ].join('. '),
                    },
                    onMore,
                )}
        </View>
    );
}

/** The links that did not fit, each with its whole name. */
export function MoreInboxLinksSheet({
    links,
    waiting = {},
    onOpen,
}: Readonly<{
    links: readonly InboxLink[];
    waiting?: InboxLinksWaiting;
    onOpen: (link: InboxLink) => void;
}>): React.JSX.Element {
    const t = useChatText();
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
            <ChatText accessibilityRole="header" style={[styles.sheetTitle, { color: c.ink }]}>
                {t('chat.inbox.links.more')}
            </ChatText>
            {splitInboxLinks(links).hidden.map((link) => {
                const mark = waiting[link];
                const name = t(LINK_KEYS[link]);

                return (
                    <Pressable
                        key={link}
                        accessibilityRole="button"
                        accessibilityLabel={mark && `${name}. ${mark.label}`}
                        onPress={() => {
                            onOpen(link);
                        }}
                        style={({ pressed }) => [styles.sheetItem, pressed && { backgroundColor: c.raised }]}
                    >
                        <View style={styles.glyph}>
                            <LinkGlyph link={link} color={c.accent} />
                        </View>
                        <ChatText style={[styles.sheetName, { color: c.ink }]}>{name}</ChatText>
                        {mark !== undefined && <WaitingMark count={mark.count} />}
                    </Pressable>
                );
            })}
        </View>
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
    links: { flexDirection: 'row', gap: 8, marginTop: 8, paddingHorizontal: 12 },
    full: { flex: 1 },
    link: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 44,
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 10,
    },
    // Each as wide as its word and a share of what is left, since "Mentions" is three times "More" in Georgian.
    tile: {
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: 'auto',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 2,
        paddingHorizontal: 6,
        paddingVertical: 6,
    },
    glyph: {
        minWidth: 22,
        minHeight: 22,
        flexDirection: 'row',
        gap: 4,
        alignItems: 'center',
        justifyContent: 'center',
    },
    star: { fontSize: 18, lineHeight: 22 },
    at: { fontSize: 18, lineHeight: 22, fontWeight: '600' },
    dots: { fontSize: 11, lineHeight: 22, letterSpacing: 1 },
    label: { fontSize: 14, lineHeight: 18, fontWeight: '500' },
    sharedLabel: { flex: 1 },
    tileLabel: { fontSize: 13, lineHeight: 17, textAlign: 'center' },
    mark: {
        minWidth: 18,
        height: 18,
        borderRadius: 9,
        paddingHorizontal: 5,
        alignItems: 'center',
        justifyContent: 'center',
    },
    markText: { fontSize: 11, lineHeight: 14, fontWeight: '600' },
    sheet: { paddingTop: 12, paddingBottom: 28 },
    sheetTitle: { fontSize: 18, fontWeight: '600', paddingHorizontal: 20, paddingBottom: 4 },
    sheetItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 48,
        paddingHorizontal: 20,
        paddingVertical: 10,
    },
    sheetName: { flex: 1, fontSize: 16 },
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
