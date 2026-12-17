import { apiClient } from '../api-client';
import type { Location, LocationOption, DashboardStats, LocationItem } from '@/types/models';
import { LocationStatus } from '@/types/enums';

// Types
export interface LocationQuery {
  province?: string;
  city?: string;
  status?: LocationStatus;
  search?: string;
  source?: 'PROJECT' | 'MANUAL';
  page?: number;
  limit?: number;
}

// API Service
export const locationsApi = {
  // Get all locations with filtering
  getLocations: (query: LocationQuery = {}) =>
    query.page ? apiClient.get<Location[]>('/api/v1/locations', { params: query }) : apiClient.getAll<Location>('/api/v1/locations', { ...query }),

  // Lightweight location options for dropdowns & filters (no joins/pagination)
  getLocationOptions: () =>
    apiClient.get<LocationOption[]>('/api/v1/locations/options'),

  // Get location detail
  getLocation: (id: string) =>
    apiClient.get<Location>(`/api/v1/locations/${id}`),

  // Get dashboard stats (scoped to locationId when provided)
  getNationalStats: (locationId?: string | null) =>
    apiClient.get<DashboardStats>('/api/v1/locations/stats/summary', {
      params: locationId ? { locationId } : undefined,
    }),

  // Create location (admin only)
  createLocation: (data: Partial<Location>) =>
    apiClient.post<Location>('/api/v1/locations', data),

  // Update location
  updateLocation: (id: string, data: Partial<Location>) =>
    apiClient.patch<Location>(`/api/v1/locations/${id}`, data),

  // Update capacity & auto-scale items
  updateCapacity: (id: string, capacity: number) =>
    apiClient.patch<{ location: Location; updatedItems: LocationItem[] }>(`/api/v1/locations/${id}/capacity`, { capacity }),

  // Delete location (admin only)
  deleteLocation: (id: string) =>
    apiClient.delete<void>(`/api/v1/locations/${id}`),
};
