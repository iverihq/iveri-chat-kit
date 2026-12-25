import type { UUID } from '@iveri/contracts';
import type { ChatInviteLink, CreateChatInviteLinkRequest } from '@iveri/contracts/chat';
import {
    useMutation,
    useQuery,
    useQueryClient,
    type UseMutationResult,
    type UseQueryResult,
} from '@tanstack/react-query';

import type { ChatApiError } from '../client/index.js';
import { useChatContext } from '../provider/index.js';

import { chatQueryKeys } from './query-keys.js';

/** A group's invitation links, oldest first. Only its owners and admins may ask, so it is off until told. */
export function useInviteLinks(
    conversationId: UUID,
    { enabled }: { enabled: boolean },
): UseQueryResult<ChatInviteLink[], ChatApiError> {
    const { client } = useChatContext();

    return useQuery<ChatInviteLink[], ChatApiError>({
        queryKey: chatQueryKeys.inviteLinks(conversationId),
        queryFn: ({ signal }) => client.listInviteLinks(conversationId, { signal }),
        enabled,
    });
}

export interface CreateInviteLinkInput extends CreateChatInviteLinkRequest {
    conversationId: UUID;
}

/** Makes another link beside the ones there are. Refused with `invite-link-limit` once the group has all it can. */
export function useCreateInviteLink(): UseMutationResult<ChatInviteLink, ChatApiError, CreateInviteLinkInput> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<ChatInviteLink, ChatApiError, CreateInviteLinkInput>({
        mutationFn: ({ conversationId, ...body }) => client.createInviteLink(conversationId, body),
        // The conversation's own query is above the links', so this reads both again: another admin may have changed them.
        onSettled: (_link, _error, { conversationId }) =>
            queryClient.invalidateQueries({ queryKey: chatQueryKeys.conversation(conversationId) }),
    });
}

export interface CloseInviteLinkInput {
    conversationId: UUID;
    linkId: UUID;
}

/** Closes a link for everybody at once. One another admin closed first counts as closed. */
export function useCloseInviteLink(): UseMutationResult<void, ChatApiError, CloseInviteLinkInput> {
    const { client } = useChatContext();
    const queryClient = useQueryClient();

    return useMutation<void, ChatApiError, CloseInviteLinkInput>({
        mutationFn: ({ conversationId, linkId }) => client.closeInviteLink(conversationId, linkId),
        onSettled: (_data, _error, { conversationId }) =>
            queryClient.invalidateQueries({ queryKey: chatQueryKeys.conversation(conversationId) }),
    });
}
