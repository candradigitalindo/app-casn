import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { locationsApi, LocationQuery } from '@/lib/api/locations';
import { handleQueryError } from '@/lib/api-client';
import type { Location, DashboardStats } from '@/types/models';
import { useAuthStore } from '@/lib/stores/auth';

// Query Keys
export const locationKeys = {
  all: ['locations'] as const,
  lists: () => [...locationKeys.all, 'list'] as const,
  options: () => [...locationKeys.all, 'options'] as const,
  details: () => [...locationKeys.all, 'detail'] as const,
  detail: (id: string) => [...locationKeys.details(), id] as const,
  stats: () => [...locationKeys.all, 'stats'] as const,
};

// Hooks
// Pengguna yang terikat ke satu titik lokasi (user.locationId terisi)
// hanya melihat data lokasinya sendiri di seluruh aplikasi.
export function useLocations(query: LocationQuery = {}, enabled = true) {
  const scopedLocationId = useAuthStore((s) => s.user?.locationId);
  return useQuery({
    queryKey: [...locationKeys.lists(), query],
    queryFn: () => locationsApi.getLocations(query),
    enabled,
    select: scopedLocationId
      ? (res) => ({ ...res, data: (res.data ?? []).filter((l) => l.id === scopedLocationId) })
      : undefined,
  });
}

// Daftar ringkas lokasi (tanpa join berat) untuk dropdown, filter, dan banner scope
export function useLocationOptions(enabled = true) {
  const scopedLocationId = useAuthStore((s) => s.user?.locationId ?? null);
  return useQuery({
    queryKey: [...locationKeys.options(), scopedLocationId],
    queryFn: () => locationsApi.getLocationOptions(),
    enabled,
    staleTime: 60 * 1000,
    select: scopedLocationId
      ? (res) => ({ ...res, data: (res.data ?? []).filter((l) => l.id === scopedLocationId) })
      : undefined,
  });
}

// Status scope lokasi user: terikat ke lokasi? lokasinya masih ada?
export function useLocationScope() {
  const scopedLocationId = useAuthStore((s) => s.user?.locationId);
  // Hanya query jika user benar-benar terikat ke satu lokasi
  const { data, isLoading } = useLocationOptions(!!scopedLocationId);
  return {
    scopedLocationId: scopedLocationId ?? null,
    // true = user terikat lokasi tapi lokasinya tidak ditemukan (mis. sudah dihapus)
    missing: !!scopedLocationId && !isLoading && (data?.data ?? []).length === 0,
  };
}

export function useLocation(id: string) {
  return useQuery({
    queryKey: locationKeys.detail(id),
    queryFn: () => locationsApi.getLocation(id),
    enabled: !!id,
  });
}

export function useLocationStats() {
  const scopedLocationId = useAuthStore((s) => s.user?.locationId ?? null);
  const role = useAuthStore((s) => s.user?.role ?? null);
  return useQuery({
    queryKey: [...locationKeys.stats(), scopedLocationId, role],
    queryFn: () => locationsApi.getNationalStats(scopedLocationId),
    // Refetch stats every 30 seconds for real-time feel
    refetchInterval: 30 * 1000,
  });
}

// Mutations
export function useCreateLocation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: locationsApi.createLocation,
    onSuccess: () => {
      // Invalidate locations list & options
      queryClient.invalidateQueries({ queryKey: locationKeys.lists() });
      queryClient.invalidateQueries({ queryKey: locationKeys.options() });
    },
    onError: handleQueryError,
  });
}

export function useUpdateLocation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<Location> }) =>
      locationsApi.updateLocation(id, data),
    onSuccess: (data, variables) => {
      // Invalidate and refetch location details
      queryClient.invalidateQueries({ queryKey: locationKeys.detail(variables.id) });
      // Invalidate locations list & options
      queryClient.invalidateQueries({ queryKey: locationKeys.lists() });
      queryClient.invalidateQueries({ queryKey: locationKeys.options() });
    },
    onError: handleQueryError,
  });
}

export function useDeleteLocation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => locationsApi.deleteLocation(id),
    onSuccess: () => {
      // Hapus lokasi men-cascade ke personnel, stages, items, dokumen,
      // tiket, dll. — invalidate seluruh cache agar tidak ada data basi.
      queryClient.invalidateQueries();
    },
    onError: handleQueryError,
  });
}

export function useUpdateCapacity() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, capacity }: { id: string; capacity: number }) =>
      locationsApi.updateCapacity(id, capacity),
    onSuccess: (_data, variables) => {
      // Invalidate location detail
      queryClient.invalidateQueries({ queryKey: locationKeys.detail(variables.id) });
      // Invalidate seluruh cache item (kuantitas di-scale ulang, termasuk
      // daftar gabungan ['location-items','all'] milik halaman Instalasi)
      queryClient.invalidateQueries({ queryKey: ['location-items'] });
      // Invalidate locations list & options
      queryClient.invalidateQueries({ queryKey: locationKeys.lists() });
      queryClient.invalidateQueries({ queryKey: locationKeys.options() });
    },
    onError: handleQueryError,
  });
}

// Helper hook for dashboard stats
export function useDashboardStats(): DashboardStats | undefined {
  const { data } = useLocationStats();
  return data?.data;
}
