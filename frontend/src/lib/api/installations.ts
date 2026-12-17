import { apiClient, ApiResponse } from '../api-client';
import type { LocationStatus } from '@/types/enums';

export interface InstallationSummary {
  locationId: string;
  locationName: string;
  province: string;
  status: LocationStatus;
  completedMilestones: number;
  totalMilestones: number;
  averagePercentage: number;
}

// API Service
export const installationsApi = {
  // Get installation summary by province
  getInstallationSummary: (locationId?: string | null): Promise<ApiResponse<InstallationSummary[]>> =>
    apiClient.get('/api/v1/installations/summary', {
      params: locationId ? { locationId } : undefined,
    }),
};
