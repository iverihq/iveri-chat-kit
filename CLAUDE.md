# @iveri/chat-kit — repo rules

Read `/Users/roma/Desktop/CODING/IVERI/CLAUDE.md` and `iveri-infra/docs/messenger-plan.md` first. The README says how
an app mounts the kit; this file records the decisions behind it.

## The headless half is the product

Every rule lives in the root entry point and is tested once: the optimistic send, the message window, read state,
grouping, the realtime connection, permissions, the heading rule. The web and native components only draw. A rule
written into a component is a rule the other platform does not have.

## Decisions worth not re-litigating

| Decision                                                                                                                    | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Messages are one ordered window per conversation, not TanStack infinite pages                                               | Older pages prepend and frames append; infinite pages refetch from the newest down on every invalidation. A refresh re-reads from a little before the newest held message and **replaces** that range, so an edit, a reaction or a delete-for-me (absent from the answer) all land                                                                                                                                                                                                                                                 |
| A pending message lives outside the query cache                                                                             | No refetch or garbage collection may lose a message somebody is waiting to retry. It is dropped when a confirmed message with its `clientMessageId` exists, whichever arrives first                                                                                                                                                                                                                                                                                                                                                |
| A retry presents the same `clientMessageId`                                                                                 | A send whose answer was lost already reached the server; the retry gets the first message back instead of a duplicate                                                                                                                                                                                                                                                                                                                                                                                                              |
| `@iveri/contracts` is a peer, `socket.io-client` a dependency                                                               | Contracts nested under the kit would be a second, stale copy (react-kit's 0.31-vs-0.9 lesson). Every app with live updates needs the socket client anyway                                                                                                                                                                                                                                                                                                                                                                          |
| The web components do not depend on `@iveri/react-kit`                                                                      | A peer on it would tie every product's kit upgrade to this one. The focus ring and the avatar rule are copied character for character, and the tokens are the same names                                                                                                                                                                                                                                                                                                                                                           |
| Relative times are namespace plurals, not `Intl.RelativeTimeFormat`                                                         | A reduced-ICU browser has no Georgian relative-time data and answers in English inside a Georgian sentence. Seen in the gallery                                                                                                                                                                                                                                                                                                                                                                                                    |
| `chat.` prefix on every key                                                                                                 | The namespace is merged with each app's own; the pull refuses a duplicate key, so a shared prefix would eventually collide                                                                                                                                                                                                                                                                                                                                                                                                         |
| A socket ticket is fetched for every connection attempt, behind `realtimeTicket` (default off)                              | A ticket expires with the token it was exchanged for, so one kept from an earlier attempt may be stale. A ticket that does not arrive abandons the attempt and retries without a cap while held: sending an empty credential would earn a final `UNAUTHENTICATED` for what is only `chat-api` not answering                                                                                                                                                                                                                        |
| Nothing assumes Iveri identity: the token getter and the refresh are the app's, and `currentUserId` falls back to `GET /me` | A customer's app signs its own tokens and knows its users by its own ids; Baasi's id for them is derived, and the app should not have to compute it                                                                                                                                                                                                                                                                                                                                                                                |
| The kit carries its own words; `translate` is optional                                                                      | A customer's app signs in through Baasi and cannot reach Iveri's localization service, so without words in the package every label read as its key. `scripts/pull-catalogue.mjs` pulls the published `chat-kit` namespace into `src/i18n/default-catalogue.ts` before a release (CI cannot reach the service), dropping fallbacks as `pull-translations.mjs` does. Iveri's apps keep passing their own `t`, which is used untouched                                                                                                |
| **Assumed:** a customer words its own notices in the kit's `messages`, and `chat-api` stays key-only                        | A notice is a key and variables so every reader sees it in their own language; plain text on the server would be one language for everybody and a second shape to validate. `messages` already exists for overriding the kit's words, so it carries the app's keys too. Revisit if a customer has to post a notice no client of theirs will ever word                                                                                                                                                                              |
| Calls are their own entry points, `/web-call` and `/native-call`, with LiveKit's clients optional peers                     | Only an app that calls should install a WebRTC client. The root carries the rules and hooks, and a controller context (`useChatCallController`) the thread reads to draw its call buttons, so a thread outside a call layer draws none. Both layers draw what `useCallSession` decides. `verify-package.mjs` loads every other entry point with `livekit-client` unresolvable. The media hook takes the screen's element refs rather than returning refs, because the React Compiler reads anything returned beside a ref as a ref |
| The self-typing filter is in `useTypingPeople`, not the frame handler                                                       | Only the hook knows who "me" is now; storing everyone keeps the handler free of React state                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `useTyping` returns `start`, `stop`, `leave` and `resume`; a start goes with no body                                        | A stop goes out when the field empties, on send, on unmount or a conversation change, and 2 s after the window or app is left with text still in it (**Assumed** delay). Never two stops without a start between, and a stop resets the throttle so the next keystroke is announced at once. A start has no body because a `chat-api` older than stop frames refuses an unknown `isTyping`; a stop to such a server is a 400 nobody reads                                                                                          |
| The message toolbar sits beside the bubble, measured when it shows                                                          | Over the bubble's top edge it hid a one-word message and was cut off on the first one. Beside it (left of mine, right of theirs, bridged by padding so hover survives the gap), else above it, else below it. The picker and the menu are measured on opening (`popover-fit.ts`) and grow toward the bubble, and only one of them is open at a time                                                                                                                                                                                |

## Contract points to keep in step with chat-api

- `chat.system.*` keys and variables follow `chat-api`'s `src/feature/conversation/util/system-message-keys.ts`
  (`{actor}`, `{name}`, `{title}`, `{role}`). Change both together.
- `afterSeq` is assumed to answer the messages after that `seq`, **oldest first**, up to `limit`; the window keeps
  asking from the last one returned while pages come back full.
- The voice note `waveform` field is sent as a JSON array of up to 64 whole levels (`encodeWaveformField`).

## Tests

`pnpm test` runs two Vitest projects: `dom` (jsdom: client, hooks over a stubbed `fetch`, web components) and
`native` (the native components rendered through `react-native-web`, because React Native's own entry is Flow). The
bundled catalogue is checked in CI against every key the source writes, so a key added without pulling fails there.
The namespace check in `src/i18n/catalog.spec.ts` runs only where `iveri-infra` is checked out beside this repository or
`IVERI_INFRA_DIR` points at one; CI skips it, and each app's catalogue spec asserts the same against what it pulled.

`scripts/verify-package.mjs` loads every entry point in a separate Node process with the peers it must not need made
unresolvable. A check that cannot fail proves nothing: blocking `react-dom` does make `/web` fail, which was tried.

## Headings wrap; previews are cut (2026-11-20)

The thread header's name and status line, a dialog's title and the details panel's heading wrap between words (at most
two lines for the name, which carries the full text in `title`). They were cut with an ellipsis, so a Georgian surname
and "was active 19 min ago" in Georgian ended mid-word, and a Georgian word cut short reads as a different word. A row's
message preview, a file's name over its picture and a person's name in a picker list stay on one line: a preview is a
fragment by nature, and those rows are scanned rather than read.

## A thread never scrolls sideways (2026-11-20)

The message list is `overflow-x-hidden`. A message's toolbar is laid out beside its bubble even while it is invisible,
so beside a wide bubble (a long Georgian line on a phone) it reached past the thread and the thread scrolled sideways,
with a scrollbar under the last message, for as long as that message was on screen. `placeToolbar` already moves the
toolbar above the bubble when there is no room beside it, so clipping the thread loses nothing.

**0.8.2 was not enough inside an Iveri app.** `@iveri/react-kit`'s theme sets `main section > div { overflow-x: auto }` so
a wide table scrolls inside its panel, and each day's group of messages is exactly that shape. The day group therefore
scrolled sideways inside a thread that no longer did. It carries `overflow-x-visible` (0.8.3), which beats the theme's
base layer, so the overflow reaches the thread and is clipped there. The gallery could not show it: it has no `main`.

## Group calls (2026-11-20)

`iveri-infra/docs/baasi-calls-plan.md` phase 2; the rules are chat-api's (its `CLAUDE.md`, "Group calls"), and the kit only
draws them.

- **One layer, two screens.** `ChatCallLayer` and `ChatNativeCallLayer` read the active call and draw the screen its
  `isGroup` needs; the 1:1 screens are unchanged. Each group screen has its own media hook (`useGroupCallMedia`,
  `useNativeGroupCallMedia`), because a room of many plays one `<audio>` per person on the web and hands back a camera
  track per person; the 1:1 hooks would have grown a branch in every handler.
- **A group call is live for me once I am connected**, not once somebody else is, so a caller alone sees "Waiting for
  others to join" rather than "Connecting". `callPhase` reads my own ringing state before the call's status, because a
  group call somebody else answered is under way and still rings for me; `useCallSession` shows such a ring too.
- **Tiles: video first, then whoever spoke last, ties in the room's order** (`orderCallTiles`), at most
  `CHAT_CALL_VIDEO_TILES` = 8 (Roma's number; the room takes up to 32), the rest as "+N more". Ordering by "speaking now"
  alone made tiles jump on every breath; last-spoke keeps a speaker on screen and still order.
- **Leaving closes the screen at once** rather than waiting for the call to end, because a group call goes on without me;
  the media hook is given no join after that, which leaves the room.
- **The banner over a group's thread** (`CallBanner`, web and native) reads `useCurrentCall`, which chat-api answers to any
  member of a group, and joins through the controller's `joinCall`. It is drawn only inside a call layer, like the call
  buttons, and never for the call already on screen.
- **`useIncomingCalls` is off while `currentUserId` is null.** hr-app and chat-app mount the call layer while signed out
  (so signing in does not remount the navigator), and the poll otherwise drew a 401 every four seconds.
- **Not proven in a real room on a phone**: the native grid is checked in `react-native-web` only, and no group call's
  audio or video has been heard (the browser pane blocks the microphone and camera).

## Screen sharing and the speaker's stage (2026-11-21, 0.10.0)

The calls plan's last two phase 2 pieces, on the web. `chat-api` needed nothing: its LiveKit token already lets a
person publish any source.

- **Anybody may share, and the screen shared last is the one drawn large.** LiveKit lets every participant publish a
  screen at once; refusing a second sharer would need a server-side rule (a client-side check races), so nothing is
  refused. `arrangeCallStage` puts the newest share on the stage; when it stops, the one before it comes back.
- **The stage counts as one of the eight videos.** With a speaker on the stage the row holds at most seven others; with
  a screen on the stage, the sharer also keeps a small tile (their face is not their screen) and the row is still seven.
- **The stage is whoever spoke last**, never me, and before anybody speaks the first tile `orderCallTiles` would draw.
  LiveKit's active-speaker event already debounces, so the stage moves with the conversation rather than every breath.
- **Whether I am sharing is read from the room's events**, never set by the toggle: the browser's own "Stop sharing" bar
  ends the track, LiveKit unpublishes it (`handleTrackEnded`), and the screen hears `LocalTrackUnpublished`. Closing the
  browser's picker without choosing rejects, which is swallowed.
- **My own screen is not drawn back to me**, only a line saying it is shared, with Stop sharing beside it: a screen
  showing itself recurses.
- **No sound from the shared screen** (`audio: false`): a shared tab playing the call back echoes, and the 1:1 screen has
  one `<audio>` for the other person.
- **A shared screen is `object-contain`**, never cropped: its words are what was shared. In a 1:1 call it replaces the
  other person's camera, in either kind of call.
- **The control is hidden where `navigator.mediaDevices.getDisplayMedia` is missing**, which is every phone browser;
  the plan does not share from a phone. The native screens draw a screen shared from a browser (1:1: in place of the
  camera; group: above the grid, which keeps one video fewer) and never share one. The native group grid keeps its
  grid and does not take the speaker's stage.
- **A shared screen counts only from the `TrackSubscribed` that brought it until its `TrackUnsubscribed`** (0.10.1).
  LiveKit announces the unsubscribe while the publication still holds the track and drops the publication only
  afterwards (`TrackUnpublished`), so reading the publication alone kept a stopped screen on the stage, black, for
  as long as the call lasted. Found in the browser, not by the specs, which had removed the track first.
- **A camera preview attaches only the camera**: `LocalTrackPublished` fires for the screen too, and attaching that to
  my own camera tile showed my screen there.
- **Not proven in a real room**: the browser pane cannot capture a screen, so the share path is proven in specs with a
  stood-in room (published, stopped by the browser, drawn for others, staged in a group).

## A notice's `date` is written out by the kit (2026-11-21, 0.11.0)

Gym's personal-session notices (`chat.system.gym-personal-booked`, `-cancelled`, `-reassigned`) carry `{date}` as a
calendar date (`YYYY-MM-DD`) and `{time}` as the gym's own 24-hour clock. The product's server does not know the reader's
language, so `systemNoticeText` writes any `date` variable out before translating, through `calendarDateWords`:
"Thursday, 26 November", "четверг, 26 ноября", "ხუთშაბათი, 26 ნოემბერი", from the namespace's own weekday and month
keys rather than `Intl`, so a reduced-ICU browser reads it in Georgian too. It applies no time zone: the product already
said which day it means. Anything that is not a real date is shown as written, and an older kit shows the ISO date.

## Restaurant order notices (2026-11-21, 0.11.1)

`restaurant-api` opens a conversation between a signed-in diner and the restaurant's staff for a takeaway or delivery
order, labelled `chat.label.guest` and `chat.label.restaurant` under `chat.title.order`. Its notices are
`chat.system.restaurant-order-*` (accepted, ready to collect, on its way, collected, delivered, cancelled), with no
variables. Only the step the order has just reached is told, so the kit never draws "ready to collect" after
"collected".

## Mentions, pinned messages, group settings, phone details and call history (2026-11-21, 0.12.0)

`@iveri/contracts` 0.108.0 (peer floor raised to it) and chat-api #20.

- **A mention is `@Name` in the text plus the person in `mentions`.** The composers open a picker on an `@` at the
  start of the text or after a space (never inside an email address), only in a conversation drawn as a group, and
  `mentionsInText` sends only the people whose `@Name` is still in the text, so deleting the name drops the mention.
  `messageParts` draws each listed `@Name`, longest first, before linkifying the rest; my own mention is tinted.
- **Pinned messages are a bar over the thread**, one at a time, latest pin first; pressing it goes to the message
  (web) and moves to the next. Pin and unpin sit in the message menu where `canPinMessages` allows.
- **Group details**: the web panel gained the description and "only admins can send"; the phone has
  `ChatConversationDetailsScreen` (members and roles, add people, invitation link, description, admins-only, mute, pin,
  archive, leave, delete), opened from `ChatThreadScreen`'s `onOpenDetails`. A member of an admins-only group still
  reacts (`messagePermissions.canReact`).
- **"Read by" names**: the read state of my group message carries `readers` and `waiting`; the web mark opens them,
  the phone shows them at the top of the message sheet.
- **Call history**: `useCallHistory`, `ChatCallHistory` (web) and `ChatCallHistoryScreen` (native), with a Missed
  folder; `callHistoryOutcome` decides the words from my side, trusting the server's `isMissed`.
- **Not seen**: the phone screens on a phone (specs and react-native-web only).

## A call notice is worded from the reader's side (2026-11-21, 0.12.1)

`chat-api` writes one notice per call for everybody in the conversation, worded for whoever was rung, so Nino's inbox
read "Missed video call from Nino" about her own call. Every call notice now carries `{callerId}` (chat-api #21), and
`systemNoticeText` takes `{ myUserId }`: the caller reads `call-missed` and `call-declined` as the Calls list does,
"Video call, not answered" (`chat.calls.line.not-answered`), and the other person reads them unchanged. The inbox row,
the web thread and the phone thread pass `currentUserId`; a notice from before carries no id and reads as it did.
`call-busy` and `call-failed` already read truthfully from either side. **A call's length shows only for a completed
call** (`callHistoryDuration`): one answered and never connected ended `failed` and drew "· 0:00".

## Choosing the microphone, camera and speaker (2026-11-27, 0.13.0)

The calls plan's "switch device", the last unbuilt piece of its web side.

- **One control, one panel.** A devices control sits among the call's controls once connected and opens a panel over
  them with a select per device kind: microphone always, camera in a video call, speaker only where
  `supportsAudioOutputSelection()` (Safari on iOS cannot route a call's sound, so the row is absent rather than refused).
  The panel is placed against the controls' row, not the button, so it stays on a 375px screen.
- **Lists are read without asking again** (`Room.getLocalDevices(kind, false)`): the call already asked for the
  microphone, and a second prompt over a call reads as a fault. They are read again on `MediaDevicesChanged`,
  `ActiveDeviceChanged` (LiveKit switches by itself when the device in use is unplugged) and `LocalTrackPublished`
  (names appear once the microphone is granted).
- **What is in use is what LiveKit reports**; before any switch it reports nothing and the browser's default is in use,
  which Chrome lists as `default` and Safari and Firefox do not list, so the first entry stands for it
  (`callDeviceChoice`). An entry with no id (a browser not yet allowed the microphone) cannot be chosen and is left
  out; one with no name is "Device 2".
- **A refused switch reads back what is in use**, so the select never shows a device the call is not using.
- **A speaker switch reaches every remote `<audio>`**: LiveKit sets the sink on each attached element of each remote
  participant and on any subscribed later, so the 1:1 `<audio>` and a group's one-per-person elements all follow.
- **Choosing leaves the panel open**, so a person can try one microphone after another while talking; Escape, the
  control again or a press outside closes it.
- **Not on the phone screens**: a phone has one microphone and switches its speaker and camera its own way.

## A member who deleted their account reads "Deleted account" (2026-12-02, 0.14.0)

`chat-api` erases a Baasi member who deletes their account and keeps no name for them, so every shape that names them
carries `displayName: ''` and a flag: `isErased` on a person card, a participant and a message's sender,
`senderIsErased` on an inbox preview and a reply's quote (contracts 0.142.0).

- **One rule, in the root**: `personName(person, t)` and `senderNameOf(preview, t)` say `chat.person.deleted-account`
  for an erased person and the conversation's name otherwise. Every place a name is drawn goes through them: the
  heading (`conversationHeading`, so the inbox row, the thread header and the details panel), a group's author lines,
  a reply's quote, the composer's "replying to", the details panel's members, a call in the history
  (`callHistoryTitle`) and the preview line under an inbox row.
- **The flag, never an empty name.** An empty `displayName` also comes from a server older than the flag and from an
  outside app's user its app erased; the second may come back under the same id, and `chat-api` does not mark them.
- **The flags are read as optional** (`isErased === true`), so the peer floor stays `>=0.108.0`: an app on older
  contracts, or a `chat-api` from before the flag, draws exactly what it drew before.
- **No block, report or contact controls for an erased person**: there is nobody left to block or report, and
  `chat-api` already removed their contacts and blocks.
- The avatar of an erased person is drawn from the words "Deleted account" (its initials), since there is no photo.

## A notice names people as they are now (2026-12-02)

`chat-api` writes `actorId`, `nameId` and `callerId` beside `{actor}`, `{name}` and `{caller}` and sends each
person's current name when a notice is read; for a member who deleted their account it sends an empty name and
`<variable>IsErased: 'true'`. `systemNoticeText` (so the web and phone threads and the inbox row's line) words that
person as `chat.person.deleted-account` ("Tamta created the group" → "Deleted account created the group"). **The flag,
never an empty name**, as for `isErased`. A notice from an older `chat-api` carries no flag and reads as before. No
new strings; the Georgian and Russian notices put the words where the name was, which a translator should look at
(`{actor}-მ` after "წაშლილი ანგარიში").

## Polls in groups and forwarding (2026-12-05)

The rules are chat-api's (its `CLAUDE.md`, "Polls in groups and forwarding"); the kit draws them on both platforms.

- **Polls are off unless an app passes `allowPolls`** (`ChatThread`, `ChatComposer`, `ChatThreadScreen`), and then only in
  a `group` conversation: `chat-api` takes polls only in Baasi's own groups, so a product or an outside app would offer a
  button the server refuses. chat-web and chat-app turn it on.
- **A vote is optimistic** (`applyMyVote`) and put back on a refusal; choosing my answer again takes it back
  (`nextVote`). **The bars wait for my own vote**, so nobody is steered by the crowd before choosing; a closed poll, or a
  reader who cannot vote, sees them at once. Voters are fetched only when asked, and only offered on a poll that is not
  anonymous.
- **Forwarding is offered for something somebody wrote in a direct or group conversation** (`canForward`), never a
  notice, a poll or a product's conversation. Targets are my inbox's direct and group conversations that take a message
  now, at most `CHAT_FORWARD_TARGETS`. Each target keeps one client id for the life of `useForwardMessage`, so a retry
  forwards nothing twice; a refused target is named with its reason and stays chosen while the rest went.
- **A poll and a forward never carry the original author**: the bubble says "Forwarded" and nothing more.
- The peer floor is `@iveri/contracts` 0.155.0, where `ChatMessage.poll` and `isForwarded` became required.

## A run mixing scripts is set piece by piece on a phone (2026-12-05)

Walking chat-app's export in Russian found every notice naming a Georgian person half in a serif: "ნინო ბერიძე
закрепил(а) сообщение" is one run, React Native names one face per run, and the app's rule picks Noto Sans Georgian
for any run holding Georgian, which has no Cyrillic. The same happened in read receipts and inbox previews. In a
Georgian product with a Russian interface this is every second notice, not a rare name.

- `scriptRuns` (exported) cuts a string where its writing system changes; spaces, digits, punctuation and emoji stay
  with the run before them, so nothing is cut inside a word and the pieces join back to the input.
- `ChatText` asks the app's `resolveFontFamily` for a face per piece, joins neighbours that share one, and nests a
  `Text` per piece only when more than one face is left. A run in one script draws exactly as before.
- Only plain text is cut; a run holding elements is set whole, because each element is a `ChatText` of its own.
- The web components need none of this: a browser falls back glyph by glyph through the CSS stack.

## Search in a conversation, and a jump on the phone (2026-12-06)

`chat-api` #29 narrows `GET /search/messages` to one conversation (`conversationId`, newest first, 404 for one the
reader cannot read). The kit draws it on both platforms.

- **A search control in the thread header** opens a bar under it: the match on screen as "1 of 5" counted from the
  newest, steps up the thread (earlier) and down it (later), and a close. Enter (the phone's return key) goes to the
  earlier match; Shift+Enter to the later one on the web; Escape closes from the field. It needs the header, so a ride
  screen that draws its own (`showHeader={false}`) has none.
- **The rule is headless** (`conversationSearchPosition`, `stepConversationSearch`): a new query starts at the newest
  match, where the reader already is, and stepping stops at either end rather than wrapping, because jumping from the
  oldest match back to the newest moves the whole thread under the reader without saying so.
- **The phone thread can jump to a message now.** `ChatThreadScreen` had `onJumpTo={() => undefined}`, so a reply's
  quote went nowhere on a phone. `jumpTo` loads older pages until the message is held (at most 12), scrolls the
  inverted list to its row with `scrollToIndex` (a row never measured lands near it first, through
  `onScrollToIndexFailed`) and tints it for 1.8 s, as the web thread does. A reply's quote and the pinned bar use it.
- **Walked in chat-web and chat-app's export, Russian and Georgian, 375 and desktop (2026-12-06)**, which found three
  things fixed in the next release: a long status ("დამთხვევა ვერ მოიძებნა.") squeezed the field until the query was
  hidden (it now wraps inside at most 45% of the bar, the field keeping at least 6rem); the browser's own clear button
  sat beside the bar's close, two crosses side by side (hidden); and on the phone the match's row was tinted
  `accentSoft`, which is my own bubble's colour, so my own messages showed no highlight (the bubble now takes a
  two-point accent border, `MessageBubble`'s `isHighlighted`).
- Strings `chat.thread.search.*` (`chat-kit@v13`). **Not seen on a phone**; the web thread and the phone screen are
  proven in specs, and in the browser once a release is taken.

## Marking a conversation unread (2026-12-06)

Needs `@iveri/contracts` 0.164.0 (`isMarkedUnread`) and a `chat-api` that stores it; an older `chat-api` sends no
field, which reads as unmarked. `isConversationUnread` (a count or a mark) decides the bold row and the accent time;
`isOnlyMarkedUnread` draws a dot where a count would be, since a mark has no number. The web row's menu offers
"Mark as unread" or "Mark as read" (`ConversationMenu offerReadToggle`, only in a list: inside an open thread a mark
would be taken away at once), never on a request. A phone row opens a sheet on a long press with read/unread, pin
and archive. "Mark as read" reports the newest `seq`, which takes the count and the mark away together.
`useClearUnreadMarkOnOpen`, in both thread screens, takes a mark with nothing unread behind it away once per opening
by reporting the position already read; with unread messages behind it, reading them does it.

## Drafts (2026-12-08)

Needs `@iveri/contracts` 0.167.0 (`draft`) and a `chat-api` that keeps it. `useConversationDraft`, in both composers,
starts the field with the kept text when the composer opens (never later: a refetch must not overwrite somebody typing),
saves `DRAFT_SAVE_DELAY_MS` after typing pauses and once more when the composer closes, and on sending text forgets what
it had pending, since `chat-api` uses the draft up in the send's own transaction. **An older `chat-api` sends no `draft`
field, and then nothing is saved**, because it would refuse the field with a 400. An edit of a sent message is never
saved as a draft, and ending the edit puts back what was being written before it. A failed save is not shown: the text
is still in the field, and the next change sends it again. `inboxDraftText` names a draft on an inbox row, on one line,
in place of the last message ("Draft:" in the critical colour), except on a request and on the row open beside the
inbox.

## Cookie mode, for a browser behind its BFF (2026-12-11)

`createChatClient({ transport: 'cookie', baseUrl, onSessionEnded })`, for chat-web behind `chat-web-bff` and every web
BFF after it. The options are a union (`ChatBearerClientOptions | ChatCookieClientOptions`); bearer stays the default,
so the other apps needed no change, and a spec pins that bearer requests are byte for byte what they were.

- **No token, the BFF's cookie and `X-Iveri-Csrf: 1` on every request** (`CHAT_BFF_CSRF_HEADER`, the value
  `@iveri/nest-sdk/bff` requires). `credentials: 'include'` is set only in cookie mode: a bearer client must not start
  sending whatever cookies `chat-api`'s site holds.
- **A 401 is the end of the session, never retried.** The BFF refreshes before it answers, so retrying would only ask it
  twice. `refreshAccessToken()` answers `true` in cookie mode: the realtime connection calls it on `TOKEN_EXPIRED`, and
  the next ticket request through the BFF is what refreshes.
- **The socket presents a ticket whenever `client.transport === 'cookie'`** (`ChatClient.transport`, optional so a
  stand-in client needs none). `chat-realtime` admits each ticket once and within a minute (chat-api #32,
  chat-realtime #3), which a ticket per attempt already satisfies.
- **`SERVICE_UNAVAILABLE` on the socket is retried** like a ticket that did not arrive: it is the gateway's Redis being
  away, not a verdict on the person.

## Stars and who reacted (2026-12-14)

`@iveri/contracts` 0.183.0 (peer floor raised to it) and chat-api #33. The rules are chat-api's; the kit draws them.

- **Both are `ChatProvider` options, off by default** (`allowStars`, `showWhoReacted`), rather than props on each
  component like `allowPolls`: the inbox and the thread both read stars, and a product app taking a newer kit must not
  offer a control its BFF answers with 404. chat-web and chat-app turn both on.
- **A star is optimistic** (`useStarMessage`), put back on a refusal, and the starred list is fetched again either way.
  `canStar` is anything somebody wrote that is not deleted, whatever the conversation lets me send: a star is mine.
- **The starred list replaces the inbox's body** behind a star beside the search on the web and a link above the
  folders on a phone, not a fourth folder tab: four tabs do not fit a Georgian phone at 375. Each row says who wrote it
  (`starredExcerpt`), since the list mixes conversations, and carries its own unstar.
- **Who reacted is fetched only when asked** (`useMessageReactors`), and a reaction of mine invalidates it. The list
  names me "You" and a deleted account in its own words.
- `ChatThreadScreen` gained `focusSeq`, as `ChatThread` has, so a starred message opens its conversation at it.

## Stars per product, named like the inbox; menus and labels that fit a phone (2026-12-19)

`@iveri/contracts` 0.209.0 for the kit's own build and chat-api #34. **The peer floor stays `>=0.183.0`**: the kit
reads `ChatStarredMessage.conversation` as optional and only sends `product` as a query value, so an app on older
contracts, or an older chat-api, draws exactly what it drew before.

- **The starred list asks for the product its inbox shows.** `ChatInbox` and `ChatInboxScreen` pass their `product` to
  `StarredList` / `StarredListScreen`, and `useStarredMessages({ product })` sends `?product=`, so somebody who is staff
  in two products sees each product's stars in its own app. The cache key carries the product; a star or unstar
  invalidates every product's list (`chatQueryKeys.starredAll()`).
- **An entry is named by the inbox's own rule** (`starredHeading` → `conversationHeading`, whose source type is now the
  narrower `ChatHeadingSource`): the other person of a product's two-person conversation with the product's title
  beneath, a group by its title. A `chat-api` that sends no `conversation` falls back to `conversationTitle`.
- **A popover is held inside what clips it** (`placePopover`): after choosing a side, a menu taller than the room there
  scrolls inside itself (`maxHeight`), and one wider than the room beside its trigger moves sideways (`shiftX`, applied
  with the `translate` property because the opening animation owns `transform`), keeping its start in view when it is
  wider than the thread. The message menu and the reaction picker use it. On a phone the message sheet is at most 85%
  of the screen and its actions scroll above Cancel.
- **A product's label gives way before the name** (`LABEL_BADGE`, `NAME_BESIDE_LABEL`): the name keeps the whole row or
  7.5rem, whichever is less; the label shrinks a hundred times faster, is cut with an ellipsis, never takes more than
  about half the row, and the row clips whatever is left of it, so where the name needs the whole row the label goes.
  It keeps the whole label in `title`, and the details panel shows it. The thread header, the inbox row and the starred
  row use it on the web; the phone's header, inbox row and starred row give their label the same flex rule. Measured in
  chat-web at 375: the header's row is about 95px beside the search, call and menu buttons, and a long Georgian job
  title left the name 0px wide (hr-web's report); the name now takes the 95px.
- **An open menu closes when the window changes size, and when the thread scrolls its trigger out of sight**; any other
  scroll places it again. Found walking chat-web: shrinking the window left a menu pointing at a message gone behind
  the composer.

## Read-only conversations, a tap on a phone, and labels that fit (2026-12-20)

Three defects seen in rounds 14 and 15; chat-api #35 alongside.

- **A read-only conversation offers nothing that changes the record** (`isReadOnlyConversation`): once its product
  closed it, its window passed, I left it or my account is suspended (`refusal` `closed`, `not-writable`,
  `not-a-participant`, `suspended`), my own message has no Edit and no "Delete for everyone", on the web menu and the
  phone sheet alike. Copy, Star, Forward (where the conversation is forwardable), Report and Delete for me stay. A block,
  a request still waiting or an admins-only group only pause sending: Delete for everyone stays there, as chat-api
  allows. **Edit now also needs `canSend`**, because chat-api's edit asks exactly that; before, a blocked or admins-only
  member was offered an Edit the server refused. A `chat-api` that sends no `refusal` reads as not read-only.
- **A tap shows a message's toolbar where nothing can hover** (`MessageBubble`): a press from a finger or a pen, or any
  pointer where `(hover: none)` matches (never the user agent), that neither moved past 4px nor became the long press
  toggles the toolbar; a press anywhere outside the message hides it, so only the message last tapped shows one. A tap
  on a link, a photo, a vote, a quote or the toolbar itself does what it does. A mouse still hovers, and focus still
  shows it, unchanged. The browser pane's touch emulation sends `mouse` pointer events with `(hover: none)`, which is
  why the media query is part of the rule.
- **A label is drawn readable or not at all.** `LABEL_ROW` (`@container`) holds the name and the badge only; the badge
  (`LABEL_BADGE`) never shrinks below 3.5rem and is hidden by a container query where the row is under 11.5rem (the
  name's 7.5rem, the gap and the 3.5rem). Shrunk to nothing, a pill was its own padding, a 16px coloured sliver
  (measured in chat-web's header at 375: the row is 175px, so the badge is now not drawn and the name keeps its
  width). Inbox and starred rows wrap the name and badge in `LABEL_ROW` and keep the time outside it, or the
  container would count the time. The phone screens draw the pair through `NameWithLabel`, which measures its row
  (`labelFitsBeside`, the same numbers in px) and draws no label until the row is measured.

## Shared media, scheduled messages and a group's invitation (2026-12-21)

`@iveri/contracts` 0.219.0 (peer floor raised to it: the scheduled enums are read at run time) and chat-api #38. The rules
are chat-api's; the kit draws them.

- **Both are `ChatProvider` options, off by default** (`allowSharedMedia`, `allowScheduledMessages`), for the reason the
  stars are: a product app taking a newer kit must not offer a control its BFF answers with 404. The group's wording
  is not a feature and reaches every app.
- **Shared media lives in the details**, which the app places, so it also needs the app's `onOpenMessage`; without it
  nothing is offered. A photograph's press goes to its message rather than to the lightbox: the message is what the
  list is for, and the photograph is one press further there. A voice note plays and a file downloads in the list,
  with "Show in conversation" beneath.
- **`focusKey`** (both threads) makes the same `focusSeq` a new request. **A jump loads up to 40 older pages** (2,000
  messages, was 12), because a shared photograph can be far back; past that it goes nowhere, as before. Loading a window
  around a message instead would need a window with a gap in it.
- **Scheduling is offered for words alone**: no attachment, reply or edit in the composer. The text leaves the field as a
  send does (`draft.sent()`), since chat-api uses the draft up in the same step. One `clientMessageId` per open dialog, so
  a retry after a lost answer schedules once.
- **Times are the kit's `timeZone`, else the device's** (`wallClockOf`, `instantOf`), never `Date`'s local getters, so
  what the chooser shows, what it sends and what the list says agree. A web app uses the browser's `datetime-local`; a
  phone gets steps for day, hour and five minutes, since the kit asks no app for a native date picker.
- **The day of a scheduled time is always in the namespace's words** (`formatScheduledTime`), whatever `Intl` knows.
- **A failure comes first**: over the composer and on the inbox row, "was not sent" replaces the count that waits, the
  draft and the last message, because it is the one that needs something. The bar stands over a closed composer too, and
  there only Delete is offered.
- **The list is fetched while it is open**; the bar reads `scheduled` on the conversation, which frames and the poll
  already keep. `inbox.updated` naming a conversation also refreshes its scheduled list, which is what chat-api sends the
  author's own devices when one is refused.
- **A group somebody was added to reads as an invitation** (`requestBanner`, `cannotSendText(refusal, { isGroup })`): "You
  have been invited to …", what accepting does and how to turn it down, where it had said the group "would like to talk
  to you". The phone thread had no banner at all and now draws the same one.
- **Not seen on a phone**: the native screens are proven in specs and in an app's browser export only.

## Notes to myself, and approving who joins a group (2026-12-22)

`@iveri/contracts` 0.222.0 to build. **The peer floor stays 0.219.0**: the new fields are types only and every one is read
as possibly absent, so an app on an older contracts, or an older chat-api, keeps working (the whole suite passes with
0.219.0 installed). An app that offers either feature takes 0.222.0, or its types say `conversationId` is never null.

- **`isSelf` decides everything about the notes**, never "a direct conversation with no `other`": an erased person's
  conversation can look like that too. The heading (`conversationHeading`), the empty thread, a search hit and the inbox
  line without "You:" all read it, and the words are the kit's (`chat.self.*`), since the server has no name to give.
  It is not behind an option: nothing makes such a conversation unless the app offers `useOpenNotes`.
- **`allowJoinApproval` is an option, off by default**, for the reason the stars are. The setting, the waiting list and
  the bar over the thread are drawn only with it, and the list is only asked for by somebody who `manages` the group.
- **The waiting list is read again after every answer, a refused one included**: two admins answer the same person, and
  the slower one must not keep a row that can no longer be answered. A conversation frame refreshes it as well.

## Choosing several messages, and my own name for a contact (2026-12-22)

`@iveri/contracts` 0.227.0 (peer floor raised to it: `CHAT_SELECTED_MESSAGES` and `CHAT_CONTACT_NAME_MAX_LENGTH` are read
at run time) and chat-api #42. The rules are chat-api's; the kit draws them.

- **Both are `ChatProvider` options, off by default** (`allowSelection`, `allowContactNames`), for the reason the stars are:
  a product app taking a newer kit must not offer a control its BFF answers with 404.
- **What is chosen is always read back from the thread** (`selectedMessages`), so a message deleted meanwhile leaves the
  choice, and everything is copied and forwarded in the order it was said, not the order it was pressed. A notice and a
  deleted message cannot be chosen (`isSelectable`).
- **An action one of them does not allow is drawn disabled, not hidden** (`selectionPermissions`): the bar keeps its shape
  while choosing, and "for everyone" is offered only when every one of them may go.
- **The composer is hidden, never unmounted**, so a half-written message and its attachments are there afterwards.
- **While choosing, a cover over each message takes the press** (`SelectTarget`), so a link, a photo or a vote under the
  finger chooses the message instead of opening. It is the checkbox a screen reader reads.
- **Forwarding several is one request per conversation**, each all or nothing on the server. Client ids are kept per
  message and conversation (`useForwardClientIds`), so sending again to the one that refused repeats nothing. One message
  still goes by the older route, so an app without `allowSelection` calls nothing new.
- **`displayName` is my name for a contact when I gave one, and `profileName` is then their own**, set only in that case.
  Everything that draws a name needed no change. **What is written into a message uses `publicName`**: a mention is text
  everybody reads, so my name for somebody must not reach it. The picker finds a person by either name.
- **Naming somebody rewrites the names already held** (`renameSender`) and reads the inbox, people and contacts again; my
  other devices do so on an `inbox.updated` naming no conversation.
- **Found walking it in chat-web and chat-app (Georgian and Russian, 375 and 1280)**: the phone bar's actions wrap onto a
  second row instead of cutting a Georgian label; a menu focuses its first entry with `preventScroll`, because the entry is
  not yet where the menu fits and scrolling to it carried the trigger away and closed the menu; a menu is never wider than
  the window and its words wrap ("Report {name}" is as long as the name); and the web thread keeps its newest message in
  view whenever its own height changes (a `ResizeObserver`), for a reader who was at the end.
- **Not seen on a phone**: the native screens are proven in specs and in an app's browser export only.

## Folders of my own (2026-12-22)

`@iveri/contracts` 0.235.0 (peer floor raised to it: the limits and `ChatFolderRefusal` are read at run time) and
chat-api's `/me/folders`. What a folder holds and counts is chat-api's; the kit draws it.

- **`allowFolders` is a `ChatProvider` option, off by default**, for the reason the stars are. With it off nothing is asked
  for. An inbox narrowed to a `product` has no folders either, since a folder's count is over the whole inbox.
- **The row never scrolls sideways** (Roma's rule for menus). Every entry is measured once out of sight and `fitFolders`
  decides which are drawn; the rest are behind "More", which carries a dot when something in there is unread. "All" and the
  open folder are always drawn, and only the open one is ever cut, when its name alone is longer than the row.
  The web bar measures again when any name, count or place changes, not only when the measured copy changes size: two
  folders that swap places leave it exactly as wide, and "All" was once squeezed to nothing by that.
- **Both platforms draw the same two hooks**: `useConversationFolders` (one conversation's folders) and `useFoldersEditor`
  (arranging them, as steps of one dialog or sheet).
- **A choice is applied on Save, not on every tick.** Taking a conversation out of the folder being looked at removes its
  row, and a dialog mounted by that row would go with it half way through. Additions go first, since only they can be
  refused; saving again repeats nothing.
- **One dialog with steps, never one over another**: Escape and the focus trap belong to one of them. On a phone it is also
  the only thing that works, as iOS opens no `Modal` while another is closing.
- **`invalidateInboxes` is how an inbox is read again**, everywhere: whatever moves a conversation or its unread count moves
  its folders'. `invalidateQueries(inboxes())` alone would leave the counts behind.
- **An open folder that is gone** (deleted here or on another device) shows everything. Until the list has loaded the
  wanted id is taken on trust, so an address naming a folder does not flash the whole inbox first.
- **Up and down are `aria-disabled`, not disabled, at the ends** on the web, so the key that moved a folder to the end does
  not lose its place.
- **Not built**: search on a phone's inbox, which has none at all, so none inside a folder.

## Events in a group, and a status line that ends by itself (2026-12-23)

`@iveri/contracts` 0.241.0 (peer floor raised to it: the limits and refusals are read at run time) and chat-api #45. The
rules are chat-api's; the kit draws them.

- **`allowEvents` and `allowStatusLine` are `ChatProvider` options, off by default**, for the reason the stars are. Off
  means nothing is offered and nothing is asked for, but **an event already in a thread is always drawn**: it is a message,
  and an empty bubble would be worse than a card.
- **An event's title is the message's `body`**, so quotes, previews and search read it with no rule of their own.
- **An edit sends only what changed** (`eventChangesOf`), and never a start nobody touched: the field shows minutes, so an
  event made elsewhere with seconds would otherwise "move" and tell everybody.
- **An answer is optimistic** (`applyMyAnswer`) and put back on a refusal. Whether it still takes answers is read from the
  clock (`eventState`), not only from `canAnswer`, which was true when the thread was loaded.
- **A notice about an event carries `startsAt` as an instant**, written out by the reader's clock before translating
  (`systemNoticeText`), and quotes the event, so the thread draws its present title as a button that goes to it
  (`quotedEvent`).
- **A notice marks the group unread without adding to the count**, so an open thread reports it read by its `seq`, and
  `useMarkRead` clears the mark at once.
- **A status line is over by the reader's own clock** (`activeStatusLine`): the server sends no frame when one ends.
  "Today" and "this week" end at midnight and on Sunday night where the reader is.
- **`isNetwork` decides whether mine can be set**: an outside app's user has no status line, and the button draws nothing.
- **A card keeps its width with a zero-height line, not `min-width`** (`CARD_WIDTH`, `ROW_TEXT_WIDTH`): `min-w-56` made a
  file card 13 px wider than a received bubble in a group at 375. The line asks for the width and gives way to the bubble.
- **Not seen on a phone**: the native screens are proven in specs and in an app's browser export only.

## A list kept together, and "Remind me" (2026-12-23)

`@iveri/contracts` 0.251.0 (peer floor raised to it) and chat-api #48. `allowChecklists` and `allowReminders` are off by
default, for the reason events are, and a list already in a thread is always drawn.

- **A list's name is the message's `body`**, like an event's title. A list is not copied from the menu: its body is only
  its name.
- **A tick is optimistic and by itself** (`applyMyTick`): a refusal puts back that one thing, never the whole message, so
  ticking three quickly and losing one keeps the other two.
- **Something added carries an id made here** (`itemToAdd`), kept while the same words are tried again, so a lost answer
  never adds it twice. A refusal keeps the words in the field.
- **`canChange` and `canRemove` are chat-api's**; the kit works out neither.
- **A reminder is due by the server's word or the reader's own clock** (`isReminderDue`), whichever is first. Opening the
  message ends nothing: "Done" does.
- **An inbox narrowed to one `product` asks for no reminders**: they are kept over all my conversations.
- **On a phone polls, events and lists fold under one button when more than one is on**: at 375 the row had no room for
  a third beside the microphone. One alone keeps its own button.
- **React Native Web drops `accessibilityState.checked`**: a tick box says `aria-checked`.
- **Not seen on a phone**: specs and an app's browser export only.

## A person passed on, and voice notes with a speed (2026-12-23)

`@iveri/contracts` 0.259.0 (peer floor raised to it) and `chat-api`'s `feat/contacts-and-voice`. `allowContacts` and
`allowVoiceExtras` are off by default, for the reason events are, and a person already in a thread is always drawn.

- **A contact's name is the message's `body`**, and `contact.person` is null for a reader who may not see them. The name is
  the person's own (`publicName`), never mine for them; on the card in a thread `displayName` is mine, with theirs beside
  the handle.
- **From the composer somebody is chosen first and sent after**, so a slip of the finger passes nobody on.
- **`useSendContact` never fails as a whole**: each conversation is its own message with its own outcome, and keeps its
  client id while the sender is open, so trying again repeats nothing that went.
- **`PersonDialog` shows one dialog at a time**: naming, sending, blocking and reporting replace the card rather than open
  over it, and closing them comes back to it. It hands the focus back itself, since what opened it outlives the steps.
- **`ConversationPickerDialog` / `ConversationPickerSheet`** are forwarding's list, shared with sending a contact.
- **Voice rules live in `useVoicePlayback`**: a player keeps only its sound. The next note starts only if I have not heard
  it and only voice notes stand between; hearing is told once, optimistically, and a refusal puts the dot back in silence.
- **The list of shared media tells nobody**: it holds no message, so a note played there keeps its dot.
- **One note plays at a time on a phone too** now, which was only so on the web.
- **Every sheet's Cancel is `SheetAction`.** Four sheets drew their own, two points wider.
- **Not seen on a phone**: specs and an app's browser export only.

## A group's invitation as a code, and the phone inbox's links

- **The kit draws no QR code.** `renderInviteCode(link, label)` on `GroupInfo` and `ChatConversationDetailsScreen` is the
  app's own drawing, since an app that shows codes already carries a maker, and one that does not would carry it for
  nothing. Without the prop no code is offered. The kit gives the white square, the words and Show or Hide.
- **It is hidden until asked for**, so the members stay near the top.
- **The phone's words say Baasi must be on the other phone** (`invite-code-hint-app`), because its link opens the app; the
  website's do not.
- **A group's links are a list, not one link with a switch** (`InviteLinks`, web and phone, 2026-12-25). It needs no option on
  `ChatProvider`: it takes the place of the single link, so an app upgrades after its `chat-api` and BFF have the routes.
  Their query sits under the conversation's key, so whatever has the group read again has its links read again too.
- **A text this kit no longer shows stays in the `chat-kit` namespace** while any app is on a version that does: apps pull the whole namespace,
  whatever kit they are on. `iveri-infra` has a test for it, and `pull-catalogue.mjs` leaves such texts out of this package.
- **A link's actions are short words in one row**, named in full by the link they stand under. As buttons they stacked, one link took
  280 pixels of a phone, and ten of them buried the members.
- **A link that ended or is full can only be closed**, since copying or showing it would send somebody to a closed door. Its
  end is judged by this device's clock as well, so it is said without asking the server again.
- **The form offers a few ends and numbers** rather than a calendar and a field: both are optional, and the server takes any.
- **The phone inbox's links stand on one line that never scrolls sideways** (`InboxLinks`, 2026-12-25, Roma's rule for menus):
  one or two with their whole names, three as tiles with short names, and from four on the first two and "More", whose
  sheet has the whole names. A reminder whose time has come marks its link, or "More" while it is behind it, and the
  button says so aloud. A list opened from them carries its whole name beside Back. "More" and the folders share one modal.

## Messages that wait for a connection, and an app's own first day (2026-12-24)

- **`allowOfflineSending` is a `ChatProvider` option, off by default**: an app's catalogue may not have the words.
- **`ChatSendQueue` sends, one message at a time per conversation**, so what was written on a bad line keeps its order. It
  belongs to the provider, so leaving the thread strands nothing.
- **Nothing is posted while Baasi is known to be away.** The polls, or a `GET /me` after 5, 10, 30 and then every 60 s,
  find out when it answers. So a waiting message is not half way out, and "Remove" is true.
- **Waiting is only for "could not be reached"** (`isUnreachable`: no answer, or a gateway's 502, 503, 504 with no refusal).
  Anything else is "not sent" with its reason, and the messages behind it go on.
- **A send unanswered for 20 s counts as not through** and goes again with its `clientMessageId`; a late answer settles it.
- **`ChatReachability` is fed by the client's own requests**, not the device's "online", which a phone on a train still says.
- **What waits is in memory only.** Writing it to the device would leave somebody's words on a shared computer.
- **Somebody else signing in forgets what waits**, or their account would send it.
- **What a message carries waits with it** (2026-12-24, later): see the next section.
- **A refresh that does not get through no longer clears the screen**: the web thread and inbox kept nothing before. A
  refusal still closes the thread.
- **`emptyInbox`** on `ChatInbox` and `ChatInboxScreen` is the app's own first steps: only it knows where people are found.
  The web's "New chat" button steps aside for them, so the empty screen has one main button.

## Photos, files and voice notes wait too, and a phone's search and photographs (2026-12-24)

- **A pending message may hold the files themselves** (`ChatPendingMessage.uploads`). The send queue uploads what is not
  there, then sends, so a voice note is on screen the moment it ends. Before, one recorded without a connection was thrown
  away.
- **An upload is given up when nothing has moved for 30 s** (`uploadOrStall`), not after a fixed time: a slow one that moves
  is left alone.
- **A file is tried three times** (`UPLOAD_ATTEMPTS`), counted only while Baasi answers other things. Its storage can be
  away by itself, and sending 25 MB again after every poll would use up somebody's data. After that it needs the person.
- **`chat-api` sweeps an upload no message names after a day**, so one that waited 20 hours goes up again.
- **Words never go without the photo they are about**: a failed one holds Send back until it is tried again or taken off,
  with or without `allowOfflineSending`. Before, Send left it out and said nothing.
- **A voice note that reaches the longest length is kept**, to send or throw away. The web recorder used to drop it.
- **A search of the inbox reads the whole list** (`useInboxSearch`, up to 500), not the page on screen, once and without
  polling. It says "nothing" only when everything was looked through, and never when the search itself failed.
- **On a phone a search covers all my conversations**, whichever folder of mine was open, and the field steps aside for
  `emptyInbox`.
- **`PhotoViewer`** pages through a message's photographs. No pinch to zoom: Android needs a gesture library, which the kit
  does not ask an app for.

## Where I was mentioned, and the way to it (2026-12-24)

`@iveri/contracts` 0.282.0 (peer floor raised to it) and a chat-api with `GET /me/mentions`. `allowMentions` is off by
default, for the reason stars are.

- **The list** (`MentionedList`, `MentionedListScreen`) is refreshed with the inbox, whose frames also move what is unread.
- **In an open group an `@` goes to the messages naming me I have not looked at**, the oldest first. "Looked at" is having
  been on screen, not the read position: a phone marks a whole conversation read as it opens, so `isUnread` would be false
  for all of them at once.
- **`useUnseenMentions` counts from the messages held** and asks the server only when what I had not read reaches further
  back. Where both know a message, what is held decides: it may have been edited or deleted since.
- **A phone has the way down to the newest message too** (`ThreadJumps`), which only the web had.
- **A row of the phone's inbox has the web's `@`** when the conversation names me unread, in the accent even when muted, and
  a screen reader hears it.
- **Pale text is readable** (2026-12-25): `@iveri/tokens` 0.2.2 has a darker `faint`, and a brand's `faint` is its `colorMuted`
  as it is. Mixed at 72 % it came to 3:1, and message times are the smallest text in a thread.

## Without a mouse, without sight, and Georgian numbers (2026-12-27)

- **A conversation is one stop for Tab** (`useMessageFocus`): the newest message, then the arrows, Home and End. Enter opens a message's menu.
  A message's own buttons are stops only in the message Tab stops at. A link, a photo, a vote or a quote inside a message stays a stop of its
  own, and passing one does not choose its message, or every such message would cost four presses more.
- **The list is a `log` with `aria-live="off"`, and `useArrivingMessages` says what arrives**, once: who and what, others' messages only, three
  at most after a time without a connection. As a live region the list was read again for an older page, a reaction, a message's buttons and my
  own message twice. Seen in Chrome with two people. iOS has no live regions, so the phone thread announces there.
- **Focus never goes with what held it**: `useMessageFocus` and `useKeptFocus` (rows that go), `usePanelFocus` (the details and shared media: to
  their heading, and back on closing), `useReturnFocus` (a name being changed). Only for somebody at a keyboard where a click would otherwise
  hold a toolbar open. Escape closes the details, but first a name being changed.
- **A button's label stands in place of its words**, so on a phone it says them: the thread's header read "Details" and never whose conversation it was.
  What pressing it does is the hint.
- **`ChatCallHistory` takes the page's own `heading`**, and All and Missed are pressed buttons: they filter one list and are no tabs.
- **Georgian never asks the browser** (`formatNumber`, `isGeorgian`, `time-label.ts`): Chrome says it can and writes "December 27" and "2.1 MB".
  Never call `Intl` or `toLocaleString` with the reader's language here.
- **Left**: an inbox row is two stops (the conversation and its menu). The page checker's "visible text in the name" on a person, a call and the
  thread's heading: the name is what is seen first, and the rest is their description. On iOS, whether a control inside a message can be reached
  is not known; its actions are, by a double tap. **No screen reader has been used.**
