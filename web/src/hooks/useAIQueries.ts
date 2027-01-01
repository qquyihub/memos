import { useMutation, useQuery } from "@tanstack/react-query";
import { aiServiceClient } from "@/connect";

export const aiKeys = {
  all: ["ai"] as const,
  providerTypes: () => [...aiKeys.all, "provider-types"] as const,
  providerModels: (providerId: string) => [...aiKeys.all, "provider-models", providerId] as const,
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
