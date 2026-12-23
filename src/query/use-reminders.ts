import type { UUID } from '@iveri/contracts';
import type { ChatMessage, ChatReminderList } from '@iveri/contracts/chat';
import {
    useMutation,
    useQuery,
    useQueryClient,
    type UseMutationResult,
    type UseQueryResult,
} from '@tanstack/react-query';

import type { ChatApiError } from '../client/index.js';
import { useChatContext, useChatRealtimeStatus } from '../provider/index.js';
import { conversationPollInterval } from '../realtime/index.js';
import { upsertMessage } from '../util/index.js';

import { updateWindow } from './cache.js';
import { chatQueryKeys } from './query-keys.js';

export interface SetChatReminderInput {
    messageId: UUID;
    /** When to remind me; null takes the reminder away, which is also how one whose time has come is done with. */
    remindAt: Date | null;
}

/** Sets, moves or ends my reminder on a message. Nobody else learns of it. */
export function useSetReminder(): UseMutationResult<ChatMessage, ChatApiError, SetChatReminderInput> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatMessage, ChatApiError, SetChatReminderInput>({
        mutationFn: ({ messageId, remindAt }) =>
            remindAt === null
                ? client.removeReminder(messageId)
                : client.setReminder(messageId, { remindAt: remindAt.toISOString() }),
        onSuccess: (message) => {
            updateWindow(queryClient, message.conversationId, (window) => upsertMessage(window, message));
        },
        // Either way: a refused one may be on a message that is gone, and its row goes with it.
        onSettled: () => queryClient.invalidateQueries({ queryKey: chatQueryKeys.reminders() }),
    });
}

/** My reminders: those whose time has come first, then the soonest. */
export function useReminders({ enabled = true }: { enabled?: boolean } = {}): UseQueryResult<
    ChatReminderList,
    ChatApiError
> {
    const { client, allowReminders } = useChatContext();
    const status = useChatRealtimeStatus();

    return useQuery<ChatReminderList, ChatApiError>({
        queryKey: chatQueryKeys.reminders(),
        queryFn: ({ signal }) => client.listReminders({ signal }),
        enabled: enabled && allowReminders,
        refetchInterval: conversationPollInterval(status),
    });
}
