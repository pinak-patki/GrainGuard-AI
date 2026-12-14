import type { UserProfile } from "@/types/auth";
import { createClient } from "@/lib/supabase/client";
import {
  buildCacheKey,
  getInflightRequest,
  invalidateQueryCache,
  readCachedQuery,
  setInflightRequest,
  writeCachedQuery,
} from "@/lib/data-cache";
import type {
  AlertCounts,
  AlertRecord,
  AlertStatus,
  AnalyticsOverview,
  AssistantChatResponse,
  BatchHistory,
  DashboardSummary,
  GrainBatch,
  GrainBatchCreatePayload,
  GrainBatchUpdatePayload,
  ManualReadingPayload,
  ReadingSource,
  RecommendationRecord,
  RiskAssessment,
  RiskLevel,
  SensorReading,
  SimulationScenario,
  SimulationSession,
  SimulationStartPayload,
  StorageUnit,
  StorageUnitCreatePayload,
  StorageUnitUpdatePayload,
} from "@/types/domain";

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  environment: string;
  timestamp_utc: string;
  supabase: {
    url_configured: boolean;
    public_key_configured: boolean;
    service_role_configured: boolean;
  };
}

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ||
  "http://localhost:8000";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const SOFT_FRESH_MS = 15_000;

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  accessToken?: string
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const isGet = method === "GET";
  const bypassCache = options.cache === "reload";
  const cacheKey = isGet ? buildCacheKey(path, accessToken) : "";

  if (isGet && !bypassCache) {
    const fresh = readCachedQuery<T>(path, accessToken, SOFT_FRESH_MS);
    if (fresh !== null) {
      return fresh;
    }
    const inflight = getInflightRequest<T>(cacheKey);
    if (inflight) {
      return inflight;
    }
  }

  const requestPromise = (async () => {
    const performFetch = async (token?: string) => {
      const headers = new Headers(options.headers);
      if (!headers.has("Content-Type") && options.body) {
        headers.set("Content-Type", "application/json");
      }
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
      return fetch(`${API_BASE_URL}${path}`, {
        ...options,
        headers,
        cache: "no-store",
      });
    };

    let activeToken = accessToken;
    let response = await performFetch(activeToken);

    if (response.status === 401 && accessToken && typeof window !== "undefined") {
      try {
        const supabase = createClient();
        const { data } = await supabase.auth.refreshSession();
        const freshToken = data.session?.access_token;
        if (freshToken && freshToken !== accessToken) {
          activeToken = freshToken;
          response = await performFetch(activeToken);
        }
      } catch {
        // Fall through to normal ApiError handling
      }
    }

    if (!response.ok) {
      const rawText = await response.text();
      let message = rawText || `Request failed (${response.status})`;
      try {
        const parsed = JSON.parse(rawText) as {
          detail?: string | Array<{ msg?: string }>;
          message?: string;
        };
        if (typeof parsed.detail === "string" && parsed.detail.trim()) {
          message = parsed.detail;
        } else if (Array.isArray(parsed.detail) && parsed.detail[0]?.msg) {
          message = parsed.detail.map((d) => d.msg).filter(Boolean).join("; ");
        } else if (typeof parsed.message === "string" && parsed.message.trim()) {
          message = parsed.message;
        }
      } catch {
        // Keep raw text when error body is not JSON
      }
      throw new ApiError(message, response.status);
    }

    const data = (await response.json()) as T;
    if (isGet) {
      writeCachedQuery(path, data, activeToken);
    } else {
      invalidateQueryCache();
    }
    return data;
  })();

  if (isGet) {
    setInflightRequest(cacheKey, requestPromise);
  }
  return requestPromise;
}

export { readCachedQuery, invalidateQueryCache };

export function fetchBackendHealth(): Promise<HealthResponse> {
  return apiFetch<HealthResponse>("/api/v1/health");
}

export function registerAccount(payload: {
  full_name: string;
  email: string;
  password: string;
  role: "farmer" | "warehouse_admin";
  organization_name?: string;
}): Promise<{ id: string; email: string; role: string; message: string }> {
  return apiFetch("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchMyProfile(accessToken: string): Promise<UserProfile> {
  return apiFetch<UserProfile>("/api/v1/auth/me", {}, accessToken);
}

export function updateMyProfile(
  accessToken: string,
  payload: { full_name?: string; phone?: string }
): Promise<UserProfile> {
  return apiFetch<UserProfile>(
    "/api/v1/auth/me",
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
    accessToken
  );
}

export function fetchDashboardSummary(accessToken: string): Promise<DashboardSummary> {
  return apiFetch<DashboardSummary>("/api/v1/dashboard/summary", {}, accessToken);
}

export function fetchStorageUnits(
  accessToken: string,
  includeArchived = true
): Promise<{ items: StorageUnit[]; total: number }> {
  return apiFetch<{ items: StorageUnit[]; total: number }>(
    `/api/v1/storage-units?include_archived=${includeArchived}`,
    {},
    accessToken
  );
}

export function fetchStorageUnit(
  accessToken: string,
  unitId: string
): Promise<StorageUnit> {
  return apiFetch<StorageUnit>(`/api/v1/storage-units/${unitId}`, {}, accessToken);
}

export function createStorageUnit(
  accessToken: string,
  payload: StorageUnitCreatePayload
): Promise<StorageUnit> {
  return apiFetch<StorageUnit>(
    "/api/v1/storage-units",
    { method: "POST", body: JSON.stringify(payload) },
    accessToken
  );
}

export function updateStorageUnit(
  accessToken: string,
  unitId: string,
  payload: StorageUnitUpdatePayload
): Promise<StorageUnit> {
  return apiFetch<StorageUnit>(
    `/api/v1/storage-units/${unitId}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    accessToken
  );
}

export function archiveStorageUnit(
  accessToken: string,
  unitId: string
): Promise<StorageUnit> {
  return apiFetch<StorageUnit>(
    `/api/v1/storage-units/${unitId}/archive`,
    { method: "POST" },
    accessToken
  );
}

export function fetchGrainBatches(
  accessToken: string,
  storageUnitId?: string
): Promise<{ items: GrainBatch[]; total: number }> {
  const qs = storageUnitId ? `?storage_unit_id=${encodeURIComponent(storageUnitId)}` : "";
  return apiFetch<{ items: GrainBatch[]; total: number }>(
    `/api/v1/grain-batches${qs}`,
    {},
    accessToken
  );
}

export function createGrainBatch(
  accessToken: string,
  payload: GrainBatchCreatePayload
): Promise<GrainBatch> {
  return apiFetch<GrainBatch>(
    "/api/v1/grain-batches",
    { method: "POST", body: JSON.stringify(payload) },
    accessToken
  );
}

export function updateGrainBatch(
  accessToken: string,
  batchId: string,
  payload: GrainBatchUpdatePayload
): Promise<GrainBatch> {
  return apiFetch<GrainBatch>(
    `/api/v1/grain-batches/${batchId}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    accessToken
  );
}

export function fetchBatchHistory(
  accessToken: string,
  batchId: string
): Promise<BatchHistory> {
  return apiFetch<BatchHistory>(
    `/api/v1/grain-batches/${batchId}/history`,
    {},
    accessToken
  );
}

export function fetchReadings(
  accessToken: string,
  params: {
    storageUnitId?: string;
    batchId?: string;
    source?: ReadingSource;
    limit?: number;
  } = {}
): Promise<{ items: SensorReading[]; total: number }> {
  const query = new URLSearchParams();
  if (params.storageUnitId) query.set("storage_unit_id", params.storageUnitId);
  if (params.batchId) query.set("batch_id", params.batchId);
  if (params.source) query.set("source", params.source);
  if (params.limit) query.set("limit", String(params.limit));
  const qs = query.toString();
  return apiFetch<{ items: SensorReading[]; total: number }>(
    `/api/v1/readings${qs ? `?${qs}` : ""}`,
    {},
    accessToken
  );
}

export function submitManualReading(
  accessToken: string,
  payload: ManualReadingPayload
): Promise<SensorReading> {
  return apiFetch<SensorReading>(
    "/api/v1/readings/manual",
    { method: "POST", body: JSON.stringify(payload) },
    accessToken
  );
}

export function fetchSimulatorScenarios(
  accessToken: string
): Promise<SimulationScenario[]> {
  return apiFetch<SimulationScenario[]>(
    "/api/v1/simulator/scenarios",
    {},
    accessToken
  );
}

export function fetchSimulationSessions(
  accessToken: string
): Promise<SimulationSession[]> {
  return apiFetch<SimulationSession[]>(
    "/api/v1/simulator/sessions",
    {},
    accessToken
  );
}

export function startSimulation(
  accessToken: string,
  payload: SimulationStartPayload
): Promise<{ session: SimulationSession; reading: SensorReading }> {
  return apiFetch<{ session: SimulationSession; reading: SensorReading }>(
    "/api/v1/simulator/sessions/start",
    { method: "POST", body: JSON.stringify(payload) },
    accessToken
  );
}

export function stopSimulation(
  accessToken: string,
  sessionId: string
): Promise<SimulationSession> {
  return apiFetch<SimulationSession>(
    `/api/v1/simulator/sessions/${sessionId}/stop`,
    { method: "POST" },
    accessToken
  );
}

export function stepSimulation(
  accessToken: string,
  sessionId: string
): Promise<{ session: SimulationSession; reading: SensorReading }> {
  return apiFetch<{ session: SimulationSession; reading: SensorReading }>(
    `/api/v1/simulator/sessions/${sessionId}/step`,
    { method: "POST" },
    accessToken
  );
}

export function fetchRiskAssessments(
  accessToken: string,
  params: { storageUnitId?: string; batchId?: string; limit?: number } = {}
): Promise<RiskAssessment[]> {
  const query = new URLSearchParams();
  if (params.storageUnitId) query.set("storage_unit_id", params.storageUnitId);
  if (params.batchId) query.set("batch_id", params.batchId);
  if (params.limit) query.set("limit", String(params.limit));
  const qs = query.toString();
  return apiFetch<RiskAssessment[]>(
    `/api/v1/risk-assessments${qs ? `?${qs}` : ""}`,
    {},
    accessToken
  );
}

export function evaluateBatchLatest(
  accessToken: string,
  batchId: string
): Promise<RiskAssessment> {
  return apiFetch<RiskAssessment>(
    `/api/v1/risk-assessments/batches/${batchId}/evaluate-latest`,
    { method: "POST" },
    accessToken
  );
}

export function fetchDeployedModelsReport(
  accessToken: string
): Promise<{ trained_at_utc?: string; models?: Record<string, unknown>[] }> {
  return apiFetch<{ trained_at_utc?: string; models?: Record<string, unknown>[] }>(
    "/api/v1/risk-assessments/models",
    {},
    accessToken
  );
}

export function fetchAlerts(
  accessToken: string,
  params: {
    status?: AlertStatus;
    severity?: RiskLevel;
    source?: ReadingSource;
    limit?: number;
  } = {}
): Promise<AlertRecord[]> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.severity) query.set("severity", params.severity);
  if (params.source) query.set("source", params.source);
  if (params.limit) query.set("limit", String(params.limit));
  const qs = query.toString();
  return apiFetch<AlertRecord[]>(`/api/v1/alerts${qs ? `?${qs}` : ""}`, {}, accessToken);
}

export function fetchAlertCounts(accessToken: string): Promise<AlertCounts> {
  return apiFetch<AlertCounts>("/api/v1/alerts/counts", {}, accessToken);
}

export function transitionAlert(
  accessToken: string,
  alertId: string,
  action: "read" | "acknowledge" | "resolve"
): Promise<AlertRecord> {
  return apiFetch<AlertRecord>(
    `/api/v1/alerts/${alertId}/${action}`,
    { method: "POST" },
    accessToken
  );
}

export function fetchRecommendations(
  accessToken: string,
  limit = 30
): Promise<RecommendationRecord[]> {
  return apiFetch<RecommendationRecord[]>(
    `/api/v1/recommendations?limit=${limit}`,
    {},
    accessToken
  );
}

export function fetchAnalyticsOverview(
  accessToken: string,
  params: {
    storageUnitId?: string;
    batchId?: string;
    source?: ReadingSource;
    startDate?: string;
    endDate?: string;
  } = {}
): Promise<AnalyticsOverview> {
  const query = new URLSearchParams();
  if (params.storageUnitId) query.set("storage_unit_id", params.storageUnitId);
  if (params.batchId) query.set("batch_id", params.batchId);
  if (params.source) query.set("source", params.source);
  if (params.startDate) query.set("start_date", params.startDate);
  if (params.endDate) query.set("end_date", params.endDate);
  const qs = query.toString();
  return apiFetch<AnalyticsOverview>(
    `/api/v1/analytics/overview${qs ? `?${qs}` : ""}`,
    {},
    accessToken
  );
}

export async function downloadAnalyticsReport(
  accessToken: string,
  format: "csv" | "pdf",
  params: {
    storageUnitId?: string;
    batchId?: string;
    source?: ReadingSource;
    startDate?: string;
    endDate?: string;
  } = {}
): Promise<void> {
  const query = new URLSearchParams();
  if (params.storageUnitId) query.set("storage_unit_id", params.storageUnitId);
  if (params.batchId) query.set("batch_id", params.batchId);
  if (params.source) query.set("source", params.source);
  if (params.startDate) query.set("start_date", params.startDate);
  if (params.endDate) query.set("end_date", params.endDate);
  const qs = query.toString();

  const res = await fetch(
    `${API_BASE_URL}/api/v1/analytics/export/${format}${qs ? `?${qs}` : ""}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );
  if (!res.ok) {
    throw new ApiError(`Failed to export ${format.toUpperCase()} report`, res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `grainguard_report.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function sendAssistantMessage(
  accessToken: string,
  payload: {
    question: string;
    storage_unit_id?: string;
    batch_id?: string;
    history: { role: "user" | "assistant"; content: string }[];
  }
): Promise<AssistantChatResponse> {
  return apiFetch<AssistantChatResponse>(
    "/api/v1/assistant/chat",
    { method: "POST", body: JSON.stringify(payload) },
    accessToken
  );
}

// --- Organization Management APIs (Warehouse Admin & Platform Admin) ---

export function fetchOrgUsers(
  accessToken: string,
  params: {
    organizationId?: string;
    search?: string;
    role?: string;
    isActive?: boolean;
  } = {}
): Promise<{
  organization: Record<string, unknown>;
  users: Record<string, unknown>[];
  total: number;
}> {
  const q = new URLSearchParams();
  if (params.organizationId) q.set("organization_id", params.organizationId);
  if (params.search) q.set("search", params.search);
  if (params.role) q.set("role", params.role);
  if (params.isActive !== undefined) q.set("is_active", String(params.isActive));
  const qs = q.toString();
  return apiFetch(`/api/v1/org/users${qs ? `?${qs}` : ""}`, {}, accessToken);
}

export function createOrgMember(
  accessToken: string,
  payload: {
    full_name: string;
    email: string;
    password: string;
    organization_id?: string;
  }
): Promise<Record<string, unknown>> {
  return apiFetch(
    "/api/v1/org/users",
    { method: "POST", body: JSON.stringify(payload) },
    accessToken
  );
}

export function updateOrgMember(
  accessToken: string,
  userId: string,
  payload: { role?: string; is_active?: boolean }
): Promise<Record<string, unknown>> {
  return apiFetch(
    `/api/v1/org/users/${userId}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    accessToken
  );
}

// --- Platform Admin APIs ---

export function fetchAdminOverview(
  accessToken: string
): Promise<Record<string, unknown>> {
  return apiFetch("/api/v1/admin/overview", {}, accessToken);
}

export function fetchAdminOrganizations(
  accessToken: string,
  params: { search?: string; isActive?: boolean } = {}
): Promise<Record<string, unknown>[]> {
  const q = new URLSearchParams();
  if (params.search) q.set("search", params.search);
  if (params.isActive !== undefined) q.set("is_active", String(params.isActive));
  const qs = q.toString();
  return apiFetch(`/api/v1/admin/organizations${qs ? `?${qs}` : ""}`, {}, accessToken);
}

export function createAdminOrganization(
  accessToken: string,
  payload: { name: string; region?: string; contact_email: string }
): Promise<Record<string, unknown>> {
  return apiFetch(
    "/api/v1/admin/organizations",
    { method: "POST", body: JSON.stringify(payload) },
    accessToken
  );
}

export function updateAdminOrganization(
  accessToken: string,
  organizationId: string,
  payload: { name?: string; region?: string; contact_email?: string; is_active?: boolean }
): Promise<Record<string, unknown>> {
  return apiFetch(
    `/api/v1/admin/organizations/${organizationId}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    accessToken
  );
}

export function fetchAdminOrganizationDetail(
  accessToken: string,
  organizationId: string
): Promise<{
  organization: Record<string, unknown>;
  users: Record<string, unknown>[];
  storage_units: Record<string, unknown>[];
  grain_batches: Record<string, unknown>[];
  recent_alerts: Record<string, unknown>[];
  recent_activity: Record<string, unknown>[];
}> {
  return apiFetch(`/api/v1/admin/organizations/${organizationId}`, {}, accessToken);
}

export function fetchAdminUsers(
  accessToken: string,
  searchOrParams?:
    | string
    | { search?: string; role?: string; isActive?: boolean; organizationId?: string }
): Promise<Record<string, unknown>[]> {
  const q = new URLSearchParams();
  if (typeof searchOrParams === "string") {
    if (searchOrParams) q.set("search", searchOrParams);
  } else if (searchOrParams) {
    if (searchOrParams.search) q.set("search", searchOrParams.search);
    if (searchOrParams.role) q.set("role", searchOrParams.role);
    if (searchOrParams.isActive !== undefined) q.set("is_active", String(searchOrParams.isActive));
    if (searchOrParams.organizationId) q.set("organization_id", searchOrParams.organizationId);
  }
  const qs = q.toString();
  return apiFetch(`/api/v1/admin/users${qs ? `?${qs}` : ""}`, {}, accessToken);
}

export function updateAdminUser(
  accessToken: string,
  userId: string,
  payload: { role?: string; is_active?: boolean; organization_id?: string }
): Promise<Record<string, unknown>> {
  return apiFetch(
    `/api/v1/admin/users/${userId}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    accessToken
  );
}

export function fetchAdminStorage(
  accessToken: string,
  params: {
    organizationId?: string;
    storageType?: string;
    status?: string;
    riskLevel?: string;
    limit?: number;
    offset?: number;
  } = {}
): Promise<Record<string, unknown>[]> {
  const q = new URLSearchParams();
  if (params.organizationId) q.set("organization_id", params.organizationId);
  if (params.storageType) q.set("storage_type", params.storageType);
  if (params.status) q.set("status", params.status);
  if (params.riskLevel) q.set("risk_level", params.riskLevel);
  if (params.limit !== undefined) q.set("limit", String(params.limit));
  if (params.offset !== undefined) q.set("offset", String(params.offset));
  const qs = q.toString();
  return apiFetch(`/api/v1/admin/storage-units${qs ? `?${qs}` : ""}`, {}, accessToken);
}

export function fetchAdminSimulator(
  accessToken: string
): Promise<{ configs: Record<string, unknown>[]; sessions: Record<string, unknown>[] }> {
  return apiFetch("/api/v1/admin/simulator", {}, accessToken);
}

export function toggleAdminSimConfig(
  accessToken: string,
  configId: string,
  payload: { is_enabled?: boolean; default_interval_sec?: number }
): Promise<Record<string, unknown>> {
  return apiFetch(
    `/api/v1/admin/simulator/configs/${configId}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    accessToken
  );
}

export function stopAdminSimSession(
  accessToken: string,
  sessionId: string
): Promise<Record<string, unknown>> {
  return apiFetch(
    `/api/v1/admin/simulator/sessions/${sessionId}/stop`,
    { method: "POST" },
    accessToken
  );
}

export function fetchAdminAlerts(
  accessToken: string,
  params: {
    organizationId?: string;
    severity?: string;
    status?: string;
    startDate?: string;
    endDate?: string;
    limit?: number;
    offset?: number;
  } = {}
): Promise<Record<string, unknown>[]> {
  const q = new URLSearchParams();
  if (params.organizationId) q.set("organization_id", params.organizationId);
  if (params.severity) q.set("severity", params.severity);
  if (params.status) q.set("status", params.status);
  if (params.startDate) q.set("start_date", params.startDate);
  if (params.endDate) q.set("end_date", params.endDate);
  if (params.limit !== undefined) q.set("limit", String(params.limit));
  if (params.offset !== undefined) q.set("offset", String(params.offset));
  const qs = q.toString();
  return apiFetch(`/api/v1/admin/alerts${qs ? `?${qs}` : ""}`, {}, accessToken);
}

export function fetchAdminModels(
  accessToken: string
): Promise<Record<string, unknown>[]> {
  return apiFetch("/api/v1/admin/models", {}, accessToken);
}

export function adminModelAction(
  accessToken: string,
  modelId: string,
  action: "validate" | "approve-deploy"
): Promise<Record<string, unknown>> {
  return apiFetch(`/api/v1/admin/models/${modelId}/${action}`, { method: "POST" }, accessToken);
}

export function fetchAdminRiskConfigs(
  accessToken: string
): Promise<Record<string, unknown>[]> {
  return apiFetch("/api/v1/admin/risk-configs", {}, accessToken);
}

export function updateAdminRiskConfig(
  accessToken: string,
  settingKey: string,
  valueJson: Record<string, unknown>,
  description?: string
): Promise<Record<string, unknown>> {
  return apiFetch(
    `/api/v1/admin/risk-configs/${settingKey}`,
    { method: "PATCH", body: JSON.stringify({ value_json: valueJson, description }) },
    accessToken
  );
}

export function fetchAdminDatasets(
  accessToken: string
): Promise<Record<string, unknown>[]> {
  return apiFetch("/api/v1/admin/datasets", {}, accessToken);
}

export function registerAdminDataset(
  accessToken: string,
  payload: {
    name: string;
    version: string;
    source_name: string;
    source_url?: string;
    description?: string;
    record_count?: number;
    features_json: string[];
  }
): Promise<Record<string, unknown>> {
  return apiFetch(
    "/api/v1/admin/datasets",
    { method: "POST", body: JSON.stringify(payload) },
    accessToken
  );
}

export function validateAdminDataset(
  accessToken: string,
  datasetId: string,
  status: "validated" | "rejected",
  validationNotes?: string
): Promise<Record<string, unknown>> {
  return apiFetch(
    `/api/v1/admin/datasets/${datasetId}/validate`,
    {
      method: "POST",
      body: JSON.stringify({ validation_status: status, validation_notes: validationNotes }),
    },
    accessToken
  );
}

export function fetchAdminAuditLogs(
  accessToken: string,
  params: {
    search?: string;
    action?: string;
    actorId?: string;
    startDate?: string;
    endDate?: string;
    limit?: number;
    offset?: number;
  } = {}
): Promise<Record<string, unknown>[]> {
  const q = new URLSearchParams();
  if (params.search) q.set("search", params.search);
  if (params.action) q.set("action", params.action);
  if (params.actorId) q.set("actor_id", params.actorId);
  if (params.startDate) q.set("start_date", params.startDate);
  if (params.endDate) q.set("end_date", params.endDate);
  if (params.limit !== undefined) q.set("limit", String(params.limit));
  if (params.offset !== undefined) q.set("offset", String(params.offset));
  const qs = q.toString();
  return apiFetch(`/api/v1/admin/audit-logs${qs ? `?${qs}` : ""}`, {}, accessToken);
}
