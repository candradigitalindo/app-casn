import { apiClient } from '../api-client';
import type { CostCategory } from '@/types/enums';
export const projectLabels: Record<string, string> = {
  DRAFT: 'Draft',
  PENYUSUNAN_PENAWARAN: 'Penyusunan penawaran',
  DIAJUKAN: 'Diajukan',
  MENANG: 'Menang',
  KALAH: 'Kalah',
  OPERASIONAL: 'Operasional',
  SELESAI: 'Selesai',
  DIBATALKAN: 'Dibatalkan',
};
export const money = (value: string | number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 2,
  }).format(Number(value));
export interface Allocation {
  id: string;
  vendorId: string;
  vendorItemId?: string;
  qty: number;
  unitPrice: string;
  priceUnit: string;
  subtotal: string;
  notes?: string;
  vendor: { id: string; name: string };
}
export interface Requirement {
  id: string;
  name: string;
  unit: string;
  qty: number;
  allocatedQty: number;
  missingQty: number;
  marginPct?: string;
  effectiveMarginPct: string;
  costTotal: string;
  sellTotal: string;
  allocations: Allocation[];
  masterItem: { no: number; category: string; isActive: boolean };
}
export interface CostLine {
  id: string;
  category: CostCategory;
  personnelRole?: string | null;
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  priceUnit: string;
  notes?: string | null;
  perEventPrice: string;
  subtotal: string;
}
export interface PlanLocation {
  id: string;
  name: string;
  provinceId: string;
  regencyId?: string;
  city: string;
  capacity: number;
  days: number;
  address?: string;
  latitude?: string;
  longitude?: string;
  locationId?: string;
  province: { name: string };
  requirements: Requirement[];
  costLines: CostLine[];
  costTotal: string;
  sellTotal: string;
  extraTotal: string;
  rabTotal: string;
  netProfit: string;
}
export interface Proposal {
  version: number;
  documentNumber: string;
  costTotal: string;
  sellTotal: string;
  createdAt: string;
  snapshot: Project;
  revisionReason?: string;
  revisedAt?: string;
  revisedBy?: { id: string; name: string };
}
export interface Project {
  id: string;
  code: string;
  name: string;
  agencyName: string;
  fiscalYear: number;
  description?: string;
  status: string;
  hpsAmount?: string;
  defaultMarginPct: string;
  startDate?: string;
  endDate?: string;
  submissionDeadline?: string;
  locations: PlanLocation[];
  proposals: Proposal[];
  summary: {
    costTotal: string;
    sellTotal: string;
    profit: string;
    extraTotal: string;
    rabTotal: string;
    netProfit: string;
    missingLines: number;
    inactiveLines: number;
    inactiveItems: string[];
    overHps: boolean;
  };
  _count?: { locations: number; proposals: number };
}
export interface Offer {
  id: string;
  vendorId: string;
  vendor: { name: string };
  qty: number;
  availableQty: number;
  unitPrice: string;
  priceUnit: string;
  effectivePerEvent: string;
}
export interface RabLine {
  description: string;
  detail: string;
  qty: number;
  unit: string;
  basis: string;
  perEventPrice: string;
  subtotal: string;
  missing: boolean;
}
export interface Rab {
  project: {
    id: string;
    code: string;
    name: string;
    agencyName: string;
    fiscalYear: number;
    status: string;
    hpsAmount?: number | null;
  };
  locations: {
    id: string;
    name: string;
    city: string;
    province: string;
    capacity: number;
    days: number;
    locationId?: string | null;
    sections: { key: string; title: string; lines: RabLine[]; total: string }[];
    rabTotal: string;
    sellTotal: string;
    netProfit: string;
  }[];
  summary: {
    sarprasTotal: string;
    personnelTotal: string;
    operationalTotal: string;
    rabTotal: string;
    sellTotal: string;
    netProfit: string;
    marginPct: string | null;
    missingLines: number;
  };
}
export interface RealizationRow {
  category: CostCategory;
  label: string;
  budget: string;
  actual: string;
  variance: string;
}
export interface Realization {
  activated: boolean;
  locations: {
    projectLocationId: string;
    name: string;
    locationId?: string | null;
    categories: RealizationRow[];
    budgetTotal: string;
    actualTotal: string;
    variance: string;
  }[];
  categories: RealizationRow[];
  budgetTotal: string;
  actualTotal: string;
  variance: string;
}
export const projectApi = {
  list: (params: { page: number; search?: string; status?: string }) =>
    apiClient.get<Project[]>('/api/v1/projects', {
      params: { limit: 20, ...params },
    }),
  get: (id: string) => apiClient.get<Project>(`/api/v1/projects/${id}`),
  create: (data: object) => apiClient.post<Project>('/api/v1/projects', data),
  update: (id: string, data: object) =>
    apiClient.patch<Project>(`/api/v1/projects/${id}`, data),
  action: (id: string, path: string, data?: object) =>
    apiClient.post<Project>(`/api/v1/projects/${id}/${path}`, data),
  rab: (id: string) => apiClient.get<Rab>(`/api/v1/projects/${id}/rab`),
  realization: (id: string) =>
    apiClient.get<Realization>(`/api/v1/projects/${id}/realization`),
  exportRab: (id: string, code: string) =>
    apiClient.download(`/api/v1/projects/${id}/rab/export`, `RAB-${code}.xlsx`),
};
