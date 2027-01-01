import { useMutation, useQuery } from "@tanstack/react-query";
import { aiServiceClient, instanceServiceClient } from "@/connect";
import useCurrentUser from "@/hooks/useCurrentUser";

export const aiKeys = {
  all: ["ai"] as const,
  providerTypes: () => [...aiKeys.all, "provider-types"] as const,
  providerModels: (providerId: string) => [...aiKeys.all, "provider-models", providerId] as const,
  features: (username: string) => [...aiKeys.all, "features", username] as const,
};

export function useAIProviderTypes() {
  return useQuery({
    queryKey: aiKeys.providerTypes(),
    queryFn: () => aiServiceClient.listAIProviderTypes({}),
    staleTime: 60 * 60 * 1000,
  });
}

export function useAIProviderModels(providerId: string, enabled = true) {
  return useQuery({
    queryKey: aiKeys.providerModels(providerId),
    queryFn: () => aiServiceClient.listAIProviderModels({ providerId }),
    enabled: enabled && providerId.length > 0,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

export function useSuggestTags() {
  return useMutation({
    mutationFn: (request: { content: string; candidateTags?: string[] }) => aiServiceClient.suggestTags(request),
  });
}

export function useAIFeatures() {
  const currentUser = useCurrentUser();
  return useQuery({
    queryKey: aiKeys.features(currentUser?.name || "anonymous"),
    queryFn: async () => {
      const profile = await instanceServiceClient.getInstanceProfile({});
      return profile.aiFeatures || { transcription: false, tagSuggestions: false };
    },
    enabled: Boolean(currentUser?.name),
    staleTime: 60 * 1000,
  });
}
