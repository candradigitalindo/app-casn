import { useAuthStore } from '@/lib/stores/auth';
import { useQuery } from '@tanstack/react-query';
import { installationsApi } from '@/lib/api/installations';

export const installationKeys = {
  all: ['installations'] as const,
  summary: () => [...installationKeys.all, 'summary'] as const,
};

export function useInstallationSummary() {
  const scopedLocationId = useAuthStore((s) => s.user?.locationId ?? null);
  return useQuery({
    queryKey: [...installationKeys.summary(), scopedLocationId],
    queryFn: () => installationsApi.getInstallationSummary(scopedLocationId),
    refetchInterval: 5 * 60 * 1000,
  });
}
