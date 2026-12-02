import { apiClient } from "@/api/client";

export const AuditLogService = {
  list: (sort = "-created_date", limit, skip) => apiClient.entities.AuditLog.list(sort, limit, skip),
  filter: (query = {}, sort = "-created_date", limit, skip) => apiClient.entities.AuditLog.filter(query, sort, limit, skip),
  // The server now writes the audit trail itself (users cannot forge it), so the browser no longer posts entries.
  create: async () => null,
  subscribe: (handler) => apiClient.entities.AuditLog.subscribe(handler),
};