# @iveri/chat-kit

Baasi conversations for every Iveri product, and for a customer's own app: a headless client with React hooks, and
ready components for React on the web and React Native. Baasi's own site and app are built from it, a product drops
it into its own screens (Taxi's ride, Ezo's Messages), and a company with its own users and sign-in mounts it the same
way (see [In a customer's app](#in-a-customers-app)).

```text
@iveri/chat-kit          the HTTP client, ChatProvider, TanStack Query hooks, the realtime connection, pure helpers
@iveri/chat-kit/web      ChatInbox, ChatThread, ChatComposer, GroupInfo, PersonPicker, ReportDialog, … (Tailwind 4)
@iveri/chat-kit/native   ChatInboxScreen, ChatThreadScreen, ChatComposer, MessageBubble (React Native core only)
@iveri/chat-kit/web.css  makes the app's Tailwind scan the web components
```

ESM only. Peers: `react` 19, `@tanstack/react-query` 5, `@iveri/contracts` ≥ 0.70 (one copy, the app's), and the
optional `react-dom` (for `/web`) and `react-native` (for `/native`). The root never imports either, which the build
proves by loading each entry point in Node with the other made unresolvable. `socket.io-client` is a plain dependency:
every app with live updates needs it, and a missing peer would only fail when a socket opened.

## Mounting it

```tsx
import { ChatProvider, createChatClient } from '@iveri/chat-kit';

const chatClient = createChatClient({
    baseUrl: import.meta.env.VITE_CHAT_API_URL, // chat-api including /api/v1
    getAccessToken: () => tokenStore.access(),
    onUnauthorized: refreshSession, // the app's single-flight refresh; return false when the session is gone
});

<QueryClientProvider client={queryClient}>
    <ChatProvider
        client={chatClient}
        realtimeUrl={import.meta.env.VITE_CHAT_REALTIME_URL} // optional: without it the kit polls
        locale={locale}
        translate={t} // the app's own t, which has pulled the chat-kit namespace
        currentUserId={session.userId} // optional: left out, it is read from GET /me
    >
        …
    </ChatProvider>
</QueryClientProvider>;
```

On the web, import the stylesheet after the app's theme:

```css
@import 'tailwindcss';
@import '@iveri/react-kit/theme.css';
@import '@iveri/chat-kit/web.css';
```

The components draw with `chat-*` tokens (`bg-chat-surface`, `text-chat-ink`, `bg-chat-accent`, …), each of which
reads a theme's property first and the fleet's semantic token second, so with no theme they wear the app's palette:
Ezo's courtyard colours apply with no Ezo code here.

`ChatInbox` and `ChatThread` are separate so a desktop page can show both side by side and a phone one at a time
(`onBack` puts a back button in the thread's header).

## Behind a cookie BFF

A browser app with its own backend-for-frontend (`iveri-infra/docs/bff-plan.md`) holds no token: the BFF keeps the
session behind an httpOnly cookie and forwards the kit's routes to `chat-api`. Give the client `transport: 'cookie'`
and the BFF's address for those routes:

```tsx
const chatClient = createChatClient({
    transport: 'cookie',
    baseUrl: `${import.meta.env.VITE_CHAT_WEB_BFF_URL}/api/v1/chat`, // the BFF's forwarding prefix
    onSessionEnded: () => session.clear(), // the BFF answered 401: it could not refresh, so the session is over
});

<ChatProvider client={chatClient} realtimeUrl={import.meta.env.VITE_CHAT_REALTIME_URL}>
    …
</ChatProvider>;
```

- **Every request carries `credentials: 'include'` and `X-Iveri-Csrf: 1`, and never `Authorization`.** Uploads too
  (`withCredentials`).
- **A 401 is never retried.** The BFF refreshes the access token itself before it answers, so a 401 means the
  session is gone; `onSessionEnded` is called and the request fails.
- **The socket always presents a ticket**, whatever `realtimeTicket` says: the kit asks `POST /realtime/ticket` through
  the BFF before each attempt, and `chat-realtime` admits each ticket once, within a minute of its issue. When the socket
  is closed for expiry, the next ticket request is what makes the BFF refresh.
- Bearer mode is unchanged and stays the default.

## In a customer's app

A company that sells its own product and has its own users mounts the kit exactly as above. Nothing in the kit assumes
Iveri's identity service: **the token and its refresh are the app's**, and the kit never reads inside the token.

```tsx
const chatClient = createChatClient({
    baseUrl: 'https://chat.example/api/v1',
    // The token the customer's server signed with its app secret (or minted at POST /server/tokens).
    getAccessToken: () => chatTokenStore.current(),
    // On a 401 the kit asks once for a fresh one, then retries. Fetch it from the customer's own server,
    // single-flight; return false when the user is signed out.
    onUnauthorized: () => chatTokenStore.refreshFromOwnServer(),
});

<ChatProvider client={chatClient} realtimeUrl="https://chat-realtime.example" realtimeTicket locale={locale}>
    …
</ChatProvider>;
```

- **No `translate` is needed.** The kit carries its own words in English, Russian and Georgian and formats them in
  `locale`; see [Strings](#strings) for changing a wording, adding a language, or wording the app's own notices.

- **`realtimeTicket`** (default off) makes the socket present a **ticket** instead of the token. Before every
  connection attempt, the first and each reconnect, the kit calls `chat-api`'s `POST /realtime/ticket` with the current
  token and presents the `ticket` it answers. A customer's app needs it: its users' tokens are signed with an app
  secret only `chat-api` holds, so `chat-realtime` cannot verify them itself. **A ticket that does not arrive is the
  socket being down**: the attempt is abandoned, the poll carries on, and the kit tries again on capped delays for as
  long as a screen holds the connection. Iveri's own products present identity tokens and leave it off.
- **`currentUserId` may be left out.** A customer's user is known to Baasi by an id derived from the app's own user id,
  so the kit reads it from `GET /me` (`userId`) rather than asking the app to compute it. Until that answers, nothing is
  drawn as the reader's own.
- `client.createRealtimeTicket()` is the same exchange, for an app that opens its own socket.

## Theming

A customer's chat should look like the customer's product, not like Iveri's. `ChatProvider` takes a `theme`, one
object for the web and the phone alike, and **only the keys it names change anything**:

```tsx
import { ChatProvider, type ChatTheme } from '@iveri/chat-kit';

const brand: Partial<ChatTheme> = {
    colorAccent: '#c2410c', // buttons, links, the read mark, the selected row, the focus ring
    colorAccentText: '#ffffff', // text on the accent
    colorSurface: '#fffaf5', // panels and the composer; the canvas, hovers and hairlines are mixed from it
    colorText: '#1c1917',
    colorMuted: '#78716c', // times, hints, previews
    colorBubbleOwn: '#ffedd5', // the reader's own messages (defaults to a wash of the accent)
    colorBubbleOther: '#ffffff', // everybody else's (defaults to the surface)
    radius: 18, // a bubble's and a card's corners, in pixels; controls and sheets follow
    fontFamily: "'Source Sans 3', sans-serif",
};

<ChatProvider client={chatClient} locale={locale} theme={brand}>
    …
</ChatProvider>;
```

| Key            | Web                                                                                                              | React Native                                                         |
| -------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| How it arrives | `--baasi-*` custom properties on a `display: contents` element around `ChatInbox`, `ChatThread` and every dialog | The native palette through context, laid over `ChatNativeProvider`'s |
| A key left out | The app's own Tailwind token, untouched                                                                          | The fleet's palette (or `ChatNativeProvider`'s)                      |
| Derived shades | `color-mix()` in the browser                                                                                     | Mixed as hex; a colour that is not hex stands in for its own shades  |
| `fontFamily`   | A font stack, on everything the kit draws                                                                        | One loaded face, used only where `resolveFontFamily` picks none      |

- **Give colours both platforms accept**: hex or `rgb()`. A `var(--x)` or `oklch()` is fine on the web and an invalid
  colour on a phone.
- **`defaultChatTheme` is today's look**: the fleet's palette, with the fleet's own shades rather than mixed ones, and
  an empty `fontFamily` meaning the app's own. Passing no theme and passing `defaultChatTheme` draw the same in an app
  on the fleet's palette, which is why Iveri's own products pass nothing.
- **A kit component mounted on its own** (a `ChatComposer` outside a `ChatThread`, say) sits in no theme element; wrap
  it in `<ChatThemeScope>` from `@iveri/chat-kit/web`. `chatThemeVariables(theme)` returns the same properties for an
  element of the app's own.
- Status colours (an error, a warning) and the scrim behind a dialog are not themable: they mean the same thing in
  every product.

## Strings

Every string is a key in the **`chat-kit` namespace** (`iveri-infra/scripts/i18n/chat-kit.mjs`), all starting with
`chat.`, and **the package carries the published namespace** in English, Russian and Georgian
(`CHAT_KIT_DEFAULT_CATALOGUE`). How an app reaches the words depends on whether it has a catalogue of its own:

| The app                                                  | It passes                | The words                                                              |
| -------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------------- |
| A customer's, signed in through Baasi with an app secret | nothing, or `messages`   | The kit's own, in `locale`, with the app's `messages` read first       |
| Iveri's own (chat-web, chat-app, HR, Taxi, Ezo)          | `translate`, its own `t` | Its pulled catalogue, which holds `chat-kit` beside its own namespaces |

A given `translate` is used for every word and `messages` is then not read. Without one, a key is looked up in
`messages` and then in the kit's words, first in `locale` (`ka-GE`), then its language (`ka`), then English, and is
**formatted with the plural rules of the locale that supplied it**: English shown to a Georgian reader is still English.

```tsx
<ChatProvider
    client={chatClient}
    locale="ka"
    messages={{
        // Another wording for one of the kit's keys, in one language; the others keep the kit's.
        en: { 'chat.composer.placeholder': 'Message the shop' },
        // A language the kit does not carry: every key it lacks falls back to English.
        de: { 'chat.composer.send': 'Senden' },
    }}
>
```

### The app's own notices

`POST /server/conversations/:id/notices` takes a **key and variables, never text**, so each reader sees a notice in
their own language. A key the kit does not have (anything outside `chat.*`) is the app's to word, in `messages`, as an
ICU pattern over the variables it posts:

```ts
// The app's server
await baasi.post(`/server/conversations/${conversationId}/notices`, {
    key: 'acme.order.shipped',
    variables: { order: 'A-17' },
    idempotencyKey,
});
```

```tsx
// The app
<ChatProvider
    client={chatClient}
    locale={locale}
    messages={{
        en: { 'acme.order.shipped': 'Order {order} is on its way' },
        ka: { 'acme.order.shipped': 'შეკვეთა {order} გზაშია' },
    }}
>
```

Give the app's keys **its own prefix** (`acme.`), never `chat.`, which belongs to the kit and may gain a key of the same
name. A key nobody worded, in any language, is drawn as the neutral "Something changed in this conversation" (`chat.system.unknown`)
rather than as the key; so is a notice whose variables did not arrive.

### In Iveri's own apps

An app adds `chat-kit` to its own row in `APP_NAMESPACES`, pulls it with its others and passes its `t`. Its
`catalog.spec.ts` should assert the pulled catalogue holds every key in `CHAT_KIT_MESSAGE_KEYS` (the kit renders from
`node_modules`, where the app's own source scan never reaches) and that no value contains a stem in
`CHAT_KIT_FORBIDDEN_WORDS`: Baasi's messages are not end-to-end encrypted, so nothing may call them encrypted, secure
or private. The kit's own spec asserts the same of the words it carries.

## Embedding in a product

The product's **server** opens the conversation through `chat-api`'s embedding API; the client only finds it:

```tsx
const { data: conversation } = useConversationByContext({ product: 'taxi', type: 'ride', id: rideId });
return conversation ? <ChatThread conversationId={conversation.id} showHeader /> : null;
```

A 404 means "not a participant, or not open yet", which a page shows as no chat.

An embedding can narrow the thread to what its product allows and name its back control for where it leads:

```tsx
<ChatThread
    conversationId={conversation.id}
    onBack={() => navigate(`/rides/${rideId}`)}
    backLabel={t('ride.chat.back')}
    attachmentKinds={[ChatAttachmentKind.PHOTO]}
    allowVoice={false}
/>
```

On a phone the same limits come from the capabilities the app passes to `ChatNativeProvider`.

**Labels and titles a product sends:** a participant's `label` and a context conversation's `title`/`subtitle` that
start with `chat.` are keys in the `chat-kit` namespace and are translated for the reader (`chat.label.driver`,
`chat.title.taxi-ride`, `chat.title.social-direct`); anything else is the product's own text and is shown exactly as
written. `productText()` is that rule.

**Headings:** a context conversation between two people leads with the other person's name, their label beside it,
and the translated product title beneath ("Giorgi B. · Driver", then "Taxi ride"). An inbox summary has no
participants, so there `chat-api` fills `other` with the other person and the same rule applies; without `other` the
translated title leads. `conversationHeading()` is that rule, used by both component sets.

**Deleted accounts:** a Baasi member who deleted their account comes with an empty name and `isErased` (or
`senderIsErased` on a preview or a quote); the kit draws `chat.person.deleted-account` ("Deleted account") wherever
their name would be. `personName()` and `senderNameOf()` are that rule, for an app drawing a name of its own.

## Stars and who reacted

Both are off until the app turns them on, on `ChatProvider`:

```tsx
<ChatProvider client={client} locale={locale} allowStars showWhoReacted>
```

- **`allowStars`** offers Star and Unstar in a message's menu (the sheet on a phone), a star on a message I starred,
  and a star beside the inbox's search (a link above the folders on a phone) opening the messages I starred. Choosing
  one calls `onSelectConversation(conversationId, { seq })`; `ChatThread`'s and `ChatThreadScreen`'s `focusSeq` open
  the conversation at it.
- **`showWhoReacted`** offers "See who reacted" in the menu and as a last chip after a message's reactions (a long
  press on a reaction on a phone), listing each emoji with the people who chose it.
- An app behind a BFF turns them on only once the BFF relays `PUT`/`DELETE /messages/:id/star`, `GET /me/starred`
  and `GET /messages/:id/reactions`. Needs `@iveri/contracts` 0.183.0.

## A group's invitation links

`GroupInfo` and `ChatConversationDetailsScreen` show whoever manages a group **every link it is joined by**, each with its
name, how many joined by it, its end and the places left, and let them make another or close one without touching the
rest. Nothing turns it on: it takes the place of the single link. **Needs `@iveri/contracts` 0.303.0 and a `chat-api`
that has `/conversations/:id/invite-links`**, and a BFF in front of it has to relay the `GET`, `POST` and `DELETE`.

- `inviteLinkFor(code)` turns a code into the address your app opens.
- **`renderInviteCode(link, label)`** offers each link as a QR code too, for somebody in the same room. The kit has no
  code maker of its own: draw the code with yours, filling the square it is given, black on white, with `label` as its
  accessible name.
- A screen of your own reads `useInviteLinks`, `useCreateInviteLink` and `useCloseInviteLink`, with `inviteLinkState`,
  `inviteLinkLines` and `describeInviteLinkError` for the words. `conversation.inviteCode` and `useResetGroupInvite` stay
  for an app that shows one link: they mean the oldest that still lets people in.
- **Removing somebody asks first**, on both, and where people join by links the question says that no link lets this person
  back in. From `chat-api` with `removed-from-group` (`@iveri/contracts` 0.311.0), opening or accepting a link is refused with
  that reason until an owner or admin adds them again. An app's own groups have no links, and the question does not name them.

```tsx
<GroupInfo … inviteLinkFor={linkFor} renderInviteCode={(link, label) => <QrCode value={link} label={label} />} />
```

## Shared media and scheduled messages

Both are off until the app turns them on, on `ChatProvider`:

```tsx
<ChatProvider client={client} locale={locale} allowSharedMedia allowScheduledMessages>
```

- **`allowSharedMedia`** lists the photos, voice notes and files shared in a conversation, in its details (`GroupInfo`,
  `ChatConversationDetailsScreen`). Those also need **`onOpenMessage(seq)`**, since each one opens the conversation at
  the message it came in: give `seq` to the thread's `focusSeq`, and something that changes on every choice (a router's
  location key) to `focusKey`, so choosing the same photograph twice goes to it twice.
- **`allowScheduledMessages`** puts "Send later" beside Send while the field holds words and nothing else, a bar over the
  composer saying how many messages wait or could not go out, and the list behind it (send now, change, delete). An
  inbox row names one that was not sent.
- An app behind a BFF turns them on only once the BFF relays `GET /conversations/:id/media`,
  `GET`/`POST /conversations/:id/scheduled-messages`, `PATCH`/`DELETE /scheduled-messages/:id` and
  `POST /scheduled-messages/:id/send`. Needs `@iveri/contracts` 0.219.0 and a `chat-api` with both.

## Notes to myself, and letting people into a group one by one

- **`useOpenNotes()`** opens a conversation with nobody else in it, making it the first time (`POST /conversations/self`,
  network only). The kit names and draws it by itself; the app only decides where the way in is.
- **`allowJoinApproval`** on `ChatProvider` (off by default) gives a Baasi group's owners and admins "Approve who joins by
  the link" in its details, the people waiting there with Let in and Decline, and a bar over the thread saying how many
  wait (drawn only where the thread has `onOpenDetails`).
- An app with its own invitation screen reads **`needsApproval`** and **`isWaiting`** from `useInvitation`, and handles a
  **null `conversationId`** from `useAcceptInvitation`: the person has asked and now waits. `useWithdrawInvitation` takes
  it back.
- Behind a BFF, relay `POST /conversations/self`, `GET /conversations/:id/join-requests`,
  `POST /conversations/:id/join-requests/:userId/approve`, `DELETE /conversations/:id/join-requests/:userId` and
  `DELETE /invitations/:code/accept`. An app that offers either needs `@iveri/contracts` 0.222.0 and a `chat-api`
  with both; one that does not can stay on 0.219.0.

## Choosing several messages, and my own name for a contact

- **Choosing several messages** (`allowSelection`, off by default): "Select" in a message's menu, then copy, forward or
  delete up to 30 together. Needs a `chat-api` with `POST /conversations/:id/forwarded-messages` and
  `POST /conversations/:id/messages/delete`.
- **My own name for a contact** (`allowContactNames`, off by default): in a two-person conversation's details, and as
  `NameContactDialog` (web) or `NameContactModal` (native) for an app's own people page. Only its author sees the name.
  Needs a `chat-api` with `PUT /contacts/:userId/name`. Both need `@iveri/contracts` 0.227.0.

### Folders of my own

- **`allowFolders`** on `ChatProvider` (off by default) lets somebody sort their conversations into folders only they see:
  a row over the inbox ("All" and each folder, with what is unread in it), a dialog or sheet to make, name, order and
  delete them, and "Choose folders" in a conversation's menu and, on a phone, its details. Search works inside the open
  one. Needs `@iveri/contracts` 0.235.0 and a `chat-api` with `/me/folders`, which only Baasi's own apps may use.
- **`ChatInbox`** takes `customFolderId` and `onCustomFolderChange`, so an app can keep the open folder in its address. One
  that no longer exists shows everything.
- An inbox narrowed to one `product` never offers folders: they are kept over the whole inbox.
- An app that draws its own uses `useFolders`, `useConversationFolders` and `useFoldersEditor`.

### Events in a group, and a status line

Both need `@iveri/contracts` 0.241.0 and a `chat-api` with the routes, are off by default on `ChatProvider`, and are for
Baasi's own people and groups only.

- **`allowEvents`** adds "Event" to a group's attachments, a group's events to its details, and all of mine behind the
  calendar beside the inbox's search (a link above the folders on a phone). An event says when, where and what; people
  answer Going, Maybe or Not going in one press, and pressing the same answer again takes it back. One already in a thread
  is drawn whether or not the option is on. `EventList` stands alone too.
- **`allowStatusLine`** draws what somebody says they are doing ("In a meeting") beside their name, until the time they
  gave it. Set mine with `StatusLineButton` (`/web`) or `StatusLineRow` (`/native`), placed by the app; they draw nothing
  for somebody outside the Baasi network. `StatusLineText` draws anybody's.
- An app that draws its own uses `useEvents`, `useSendEvent`, `useAnswerEvent` and `useSetStatusLine`.
- Behind a BFF, relay `GET` and `POST /me/folders`, `PUT /me/folders/order`, `PATCH` and `DELETE /me/folders/:folderId`,
  `PUT` and `DELETE /me/folders/:folderId/conversations/:conversationId`, and let `folderId` through on
  `GET /conversations` and `GET /search/messages`.

### Where I was mentioned

**`allowMentions`** on `ChatProvider` adds the messages that name me with `@` to the inbox, newest first and those I have not
read marked, and in an open group a button that goes to them one by one. It needs `@iveri/contracts` 0.282.0 and a
`chat-api` with `GET /me/mentions` (relay it behind a BFF), and is off by default. `MentionedList` (on a phone `MentionedListScreen`) stands alone too; an app
that draws its own uses `useMentionedMessages` and `useUnseenMentions`.

### A shared list, and "Remind me"

Both need `@iveri/contracts` 0.251.0 and a `chat-api` with the routes, are off by default on `ChatProvider`, and are for
Baasi's own people only.

- **`allowChecklists`** adds "List" to the attachments of a two-person conversation and a group, and the conversation's
  lists to its details. Whoever can write there ticks things off and adds more; a thing is taken off by whoever added it,
  by the list's author, or by a group's owner and admins. A list already in a thread is drawn whether or not the option
  is on. `ChecklistList` stands alone too.
- **`allowReminders`** adds "Remind me" to a message's menu, a bell on the message, and all of mine behind the bell beside
  the inbox's search, with a bar over the conversations while one is due. Nobody else learns of one. `ReminderList` and
  `DueRemindersBar` stand alone too.
- On a phone, when more than one of polls, events and lists is on, they share one button beside the message field.
- An app that draws its own uses `useChecklists`, `useSendChecklist`, `useTickChecklistItem`, `useReminders` and
  `useSetReminder`.
- Behind a BFF, relay `GET /conversations/:id/checklists`, `POST /messages/:id/checklist/items`, `DELETE
/messages/:id/checklist/items/:itemId`, `PUT` and `DELETE /messages/:id/checklist/items/:itemId/done`, `PUT` and
  `DELETE /messages/:id/reminder`, and `GET /me/reminders`.

### Passing a person on, and more from voice notes

Both need `@iveri/contracts` 0.259.0 and a `chat-api` with the routes, are off by default on `ChatProvider`, and are for
Baasi's own people only.

- **`allowContacts`** adds "Contact" to the attachments of a two-person conversation and a group, and "Send contact" to a
  person's card. A person already in a thread is drawn whether or not the option is on; somebody who may not see them
  reads the name they were sent under. An app on an older kit draws the name as an ordinary message.
- **`PersonDialog`** (`/web`) is that card: photo, handle, status, what they wrote about themselves, the groups we share,
  and Message, contact, name, block and report. Pressing a person in a thread opens it once `ChatThread` has
  `onOpenConversation`. On a phone `ChatThreadScreen` takes `onOpenPerson` and the app opens its own screen, where
  `SendContactSheet` and `useCommonGroups` are what it needs.
- **`allowOfflineSending`** keeps a message written while Baasi cannot be reached: it says "Waiting for a connection", goes
  out by itself when the connection is back, in the order written and never twice, and the inbox and the thread say there
  is no connection. Off, such a message is "Not sent" with its retry. What waits is in memory, so closing the app loses it;
  on the web leaving the page asks first. A photo, a file and a voice note wait the same way, before Send and after it.
  `useChatConnectionLost()` is the same fact for an app's own screen.
- **`showSearch`** on the phone's `ChatInboxScreen` adds a field that finds my conversations by name and my messages by
  text. Off by default; the web's `ChatInbox` has had it on from the start. A BFF relays `GET /search/messages`.
- **An app with its own composer** sends a recording with `sender.send(voiceNoteToSend({ file, name, durationMs, levels }))`
  and what `useComposerAttachments` holds with `sender.send({ body, ...drafts.take() })`: both upload on the way.
- **`allowVoiceExtras`** adds a speed (1×, 1.5×, 2×, kept on the device), a dot on a voice note I have not listened to, the
  next one starting when one ends, and "Heard" under mine. Pass `voiceSpeedStorage` where there is no `localStorage`. On a
  phone `playAudio` receives `rate`, and a playback with `setRate` changes speed while it plays.
- An app that draws its own uses `useSendContact`, `useCommonGroups` and `useVoicePlayback`.
- Behind a BFF, relay `PUT /messages/:id/heard` and `GET /people/:userId/common-groups`.

## Realtime and the poll

`useChatRealtime()` (called by `ChatInbox` and `ChatThread`) holds one socket per provider to `<realtimeUrl>/chat`,
presenting the current token on every connection attempt (or, with `realtimeTicket`, a ticket fetched for that
attempt). A frame invalidates exactly what it names; the thread then
fetches what is after the newest `seq` it holds and re-reads its tail (edits and reactions do not move the `seq`). When
the gateway closes the socket with `TOKEN_EXPIRED` the session is refreshed through `onUnauthorized` and the socket
reconnects; `UNAUTHENTICATED` and `FORBIDDEN` stop it. The poll stays: an open conversation every 5 s and the inbox
every 15 s without a socket, every 30 s with one.

## On a phone

The native components take device capabilities from the app through `ChatNativeProvider`: `pickImage`, `pickFile`,
`recordVoice`, `playAudio`, `openUrl`, `copyText`. The kit depends on no Expo module; a capability left out removes its
control. On the **web build** of the native components a browser cannot upload React Native's `{ uri, name, type }`, so
`pickImage`, `pickFile` and `recordVoice` should also return the `File` as `file` (Expo's pickers give it as
`asset.file`); without it the kit reads the `blob:` or `data:` address itself. There a tap on a message opens its actions,
where a phone uses a long press. `resolveFontFamily` carries the app's `AppText` rule, because React Native has no per-glyph fallback and
Georgian needs Noto.

## Calls

Voice and video between the two people of a conversation, carried by Baasi's own LiveKit server
(`iveri-infra/docs/baasi-calls-plan.md`). The web screens are their own entry point, `@iveri/chat-kit/web-call`, because
they need `livekit-client` (an optional peer) and nothing else in the kit does:

```tsx
import { ChatCallLayer } from '@iveri/chat-kit/web-call';

<ChatProvider client={client} /* … */>
    <ChatCallLayer>
        <App />
    </ChatCallLayer>
</ChatProvider>;
```

- **Mount `ChatCallLayer` once, around the app.** It hears calls ringing for this person (a `chat.call.updated` frame, or
  `GET /me/calls/incoming` every four seconds while the socket is down), shows who is calling with Answer and Decline,
  and carries the one call under way on a screen over the app.
- **A thread draws Call and Video call only inside a layer**, and only when the server's `canCall` says so: a request, a
  block or a product that does not allow calls draws no button. Without a layer nothing changes.
- **Group calls** (chat-api with `@iveri/contracts` 0.104 or later): a group's thread shows a banner over a call going on
  there that I am not in, with how many are in it and Join (or that it is full), and pressing Call in a group that
  already has one joins it. The group screen draws one person large, whoever spoke last, with the others in a row under
  it, eight videos at most (`CHAT_CALL_VIDEO_TILES`) and "+N more"; leaving leaves the call to the others. The incoming
  card says which group is calling. The headless pieces are `callTitle`, `callRingLine`, `callPeopleIn`, `isCallFull`,
  `orderCallTiles` and `arrangeCallStage`, and the session's controller has `joinCall`.
- **Screen sharing from a browser** (0.10.0): both web call screens have a Share your screen control wherever the
  browser has `getDisplayMedia` (not on a phone). A shared screen is drawn whole and large with who is sharing it; in a
  group it takes the large place from the speaker. The browser's own "Stop sharing" ends it too. The screen's sound is
  not sent. The phone screens show a screen shared from a browser but never share one.
- **Choosing the microphone, camera and speaker** (0.13.0): both web call screens have a devices control once connected.
  It lists the browser's microphones, its cameras in a video call, and its speakers where the browser can route a
  call's sound (`supportsAudioOutputSelection`; not Safari on a phone), and switches through LiveKit while the call goes
  on. `useCallDevices` and the headless `callDeviceChoice` are exported for an app drawing its own screen.
- **Nothing is asked about calls while nobody is signed in** (`currentUserId` null), so a layer mounted before sign-in
  does not poll `GET /me/calls/incoming` into a 401 every four seconds.
- **The kit never decides how a call ended.** Leaving the room only leaves it; `chat-api` hears it from LiveKit and the
  screen reads the call. The headless rules are `callPhase`, `callEndLine` and `formatCallClock`, and the hooks are
  `useIncomingCalls`, `useCall`, `useCurrentCall` and `useCallActions`, for an app drawing its own screen.
- **No string says a call is encrypted, secure or private**: like messages, calls pass through Iveri's servers and are
  not end-to-end encrypted.
- **On a phone, `@iveri/chat-kit/native-call`** draws the same: `ChatNativeCallLayer` inside `ChatProvider` and
  `ChatNativeProvider`, on `@livekit/react-native` (an optional peer, with `@livekit/react-native-webrtc` and
  `livekit-client`). The app calls `registerGlobals()` from `@livekit/react-native` once at start, needs a development
  build (not Expo Go) with LiveKit's config plugin, and declares the microphone and camera. **It rings only while the app
  is open**: a closed phone rings through CallKit or ConnectionService, woken by the VoIP or FCM push `chat-api` sends,
  which the app wires itself and which needs a real phone to prove.
- What both layers do is one hook, `useCallSession`: what is ringing, the one call under way, start, join, answer,
  decline.

## Developing

```sh
pnpm build        # tsc, then scripts/verify-package.mjs
pnpm test         # Vitest: jsdom for the client, hooks and web components; react-native-web for the native ones
pnpm preview      # the gallery on :5191, reading the strings from ../iveri-infra (or IVERI_INFRA_DIR)
```

**Before a release, pull the published namespace into the package** with the local stack running, and commit the
result if it changed. CI cannot reach the localization service, so this is the one step that cannot run there:

```sh
IDENTITY_API_URL=http://localhost:<identity port> node scripts/pull-catalogue.mjs
```

Released by tag: `git tag -a vX.Y.Z -m vX.Y.Z && git push origin vX.Y.Z`, one tag at a time, never `--follow-tags`.
