import { apiClient, type ApiResponse } from "../api-client";
import type { LocationStatus, ShipmentStatus, TicketSeverity, TicketStatus, BeritaAcaraType } from "@/types/enums";

export interface ExecutiveReportData {
  kpi: {
    totalLocations: number;
    readyLocations: number;
    readinessRate: number;
    totalTickets: number;
    openTickets: number;
    totalShipments: number;
    receivedShipments: number;
    logisticsRate: number;
    totalPersonnel: number;
  };
  locationsByStatus: Array<{ status: LocationStatus; count: number }>;
  locationsByProvince: Array<{ province: string; count: number }>;
}

export interface LocationReportRow {
  id: string;
  code: string;
  name: string;
  province: string;
  city: string;
  status: LocationStatus;
  capacity: number;
  startDate?: string | null;
  endDate?: string | null;
  coordinator?: { name: string } | null;
  openTickets: number;
  criticalTickets: number;
  installationAvgPct: number;
}

export interface LogisticsReportData {
  summary: {
    total: number;
    packing: number;
    inTransit: number;
    arrived: number;
    received: number;
  };
  shipments: Array<{
    id: string;
    shipmentNumber: string;
    originWarehouseId: string;
    trackingNotes?: string | null;
    status: ShipmentStatus;
    shippedAt?: string | null;
    arrivedAt?: string | null;
    receivedAt?: string | null;
    receivedBy?: string | null;
    createdAt: string;
    destination?: { name: string; province: string } | null;
    createdBy?: { name: string } | null;
  }>;
}

export interface InstallationReportRow {
  locationId: string;
  locationName: string;
  province: string;
  status: LocationStatus;
  completedMilestones: number;
  totalMilestones: number;
  averagePercentage: number;
}

export interface IncidentsReportData {
  summary: {
    total: number;
    open: number;
    inProgress: number;
    resolved: number;
    overdueSLA: number;
    avgResolutionMinutes: number;
  };
  tickets: Array<{
    id: string;
    code: string;
    title: string;
    category: string;
    severity: TicketSeverity;
    status: TicketStatus;
    slaExpiresAt: string;
    resolvedAt?: string | null;
    createdAt: string;
    location?: { name: string; province: string } | null;
    assignee?: { name: string } | null;
  }>;
}

export interface BeritaAcaraReportRow {
  locationId: string;
  locationName: string;
  province: string;
  city: string;
  totalBA: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  byType: Record<string, { count: number; latestStatus: string | null }>;
  items: Array<{
    id: string;
    type: BeritaAcaraType;
    status: string;
    title: string;
    date: string;
    createdAt: string;
    approvedAt?: string | null;
    approvedBy?: { name: string } | null;
  }>;
}

export interface AuditLogRow {
  id: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  ipAddress?: string | null;
  createdAt: string;
  user?: { name: string; role: string } | null;
}

export interface AuditLogReportData {
  data: AuditLogRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export const reportsApi = {
  getExecutive: (locationId?: string): Promise<ApiResponse<ExecutiveReportData>> =>
    apiClient.get("/api/v1/reports/executive", { params: locationId ? { locationId } : undefined }),

  getLocations: (locationId?: string): Promise<ApiResponse<LocationReportRow[]>> =>
    apiClient.get("/api/v1/reports/locations", { params: locationId ? { locationId } : undefined }),

  getLogistics: (locationId?: string): Promise<ApiResponse<LogisticsReportData>> =>
    apiClient.get("/api/v1/reports/logistics", { params: locationId ? { locationId } : undefined }),

  getInstallations: (locationId?: string): Promise<ApiResponse<InstallationReportRow[]>> =>
    apiClient.get("/api/v1/reports/installations", { params: locationId ? { locationId } : undefined }),

  getIncidents: (locationId?: string): Promise<ApiResponse<IncidentsReportData>> =>
    apiClient.get("/api/v1/reports/incidents", { params: locationId ? { locationId } : undefined }),

  getBeritaAcara: (locationId?: string): Promise<ApiResponse<BeritaAcaraReportRow[]>> =>
    apiClient.get("/api/v1/reports/berita-acara", { params: locationId ? { locationId } : undefined }),

  getAuditLog: (params: { entityType?: string; page?: number; limit?: number }): Promise<ApiResponse<AuditLogReportData>> =>
    apiClient.get("/api/v1/reports/audit-log", { params }),
};
