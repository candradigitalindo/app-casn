import { apiClient, ApiResponse } from '../api-client';
import type { CostCategory } from '@/types/enums';

export interface Expense {
  id: string;
  locationId: string;
  category: CostCategory;
  description: string;
  amount: number;
  expenseDate: string;
  vendorId?: string | null;
  receiptUrl?: string | null;
  notes?: string | null;
  location: { id: string; code: string; name: string };
  vendor?: { id: string; code: string; name: string } | null;
  createdBy: { id: string; name: string };
  createdAt: string;
}

export interface ExpenseFilters {
  locationId?: string;
  category?: string;
  from?: string;
  to?: string;
  search?: string;
}

export interface ExpensePayload {
  locationId: string;
  category: CostCategory;
  description: string;
  amount: number;
  expenseDate: string;
  vendorId?: string | null;
  receiptUrl?: string | null;
  notes?: string | null;
}

export interface ExpenseSummary {
  location: { id: string; code: string; name: string };
  actual: Record<CostCategory, number>;
  actualTotal: number;
  // Hanya untuk Super Admin/Logistik; koordinator menerima null.
  budget: {
    projectId: string;
    projectCode: string;
    projectName: string;
    byCategory: Record<CostCategory, number>;
    total: number;
  } | null;
}

export type ExpenseList = ApiResponse<Expense[]> & {
  summary?: { amount: number; byCategory: Partial<Record<CostCategory, number>> };
};

const params = (filters: ExpenseFilters) =>
  Object.fromEntries(Object.entries(filters).filter(([, value]) => value));

export const expensesApi = {
  list: (filters: ExpenseFilters, page: number) =>
    apiClient.get<Expense[]>('/api/v1/expenses', {
      params: { ...params(filters), page, limit: 20 },
    }) as Promise<ExpenseList>,
  summary: (locationId: string) =>
    apiClient.get<ExpenseSummary>('/api/v1/expenses/summary', { params: { locationId } }),
  create: (data: ExpensePayload) => apiClient.post<Expense>('/api/v1/expenses', data),
  update: (id: string, data: Partial<ExpensePayload>) =>
    apiClient.patch<Expense>(`/api/v1/expenses/${id}`, data),
  remove: (id: string) => apiClient.delete<null>(`/api/v1/expenses/${id}`),
  // Bukti dicatat ke lokasi yang sama agar koordinator lokasi dapat membukanya.
  uploadReceipt: (file: File, locationId: string) =>
    apiClient.uploadFile<{ url: string }>('/api/v1/uploads', file, { params: { locationId } }),
  export: (filters: ExpenseFilters) =>
    apiClient.download(
      '/api/v1/expenses/export',
      `Pengeluaran-${new Date().toISOString().slice(0, 10)}.xlsx`,
      params(filters),
    ),
};
