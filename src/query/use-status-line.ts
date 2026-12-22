import type { ChatProfile, SetChatStatusLineRequest } from '@iveri/contracts/chat';
import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';

import type { ChatApiError } from '../client/index.js';
import { useChatContext } from '../provider/index.js';

import { chatQueryKeys } from './query-keys.js';

/** Sets my status line, or takes it away with null. The groups I am in list me too, so they are read again. */
export function useSetStatusLine(): UseMutationResult<ChatProfile, ChatApiError, SetChatStatusLineRequest | null> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatProfile, ChatApiError, SetChatStatusLineRequest | null>({
        mutationFn: (line) => (line === null ? client.clearStatusLine() : client.setStatusLine(line)),
        onSuccess: (profile) => {
            queryClient.setQueryData(chatQueryKeys.profile(), profile);
            void queryClient.invalidateQueries({ queryKey: chatQueryKeys.conversations() });
        },
    });
}
