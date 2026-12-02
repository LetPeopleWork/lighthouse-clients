import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { getNormalizedLighthouseUrl } from "./lighthouseUrl";
import { PROCESS_BEHAVIOR_CHART_ROUTES } from "./processBehaviorChartTypes";
import {
  readUsageDataState,
  type UsageDataBatch,
  type UsageDataState,
} from "./usageData";

export type ClientCapability =
  | "versioned-api-contracts"
  | "shared-domain-operations"
  | "connectivity-and-discovery-contracts"
  | "automation-auth-contracts";

export type ClientPackageContract = {
  readonly name: "@letpeoplework/lighthouse-client";
  readonly capabilities: readonly ClientCapability[];
};

export const getClientPackageContract = (): ClientPackageContract => ({
  name: "@letpeoplework/lighthouse-client",
  capabilities: [
    "versioned-api-contracts",
    "shared-domain-operations",
    "connectivity-and-discovery-contracts",
    "automation-auth-contracts",
  ],
});

export type ConnectivityCategory =
  | "success"
  | "unreachable"
  | "misconfigured"
  | "unauthorized"
  | "dependency-failure"
  | "concurrency-conflict"
  | "unexpected";

export type StandaloneDiscoveryContract = {
  readonly contractVersion: 1;
  readonly lighthouseUrl: string;
  readonly detectedAtUtc: string;
};

export type StandaloneDiscoveryContractParseResult =
  | {
      readonly isValid: true;
      readonly contract: StandaloneDiscoveryContract;
    }
  | {
      readonly isValid: false;
      readonly reason: string;
    };

export type LighthouseConnectionConfiguration =
  | {
      readonly kind: "explicit";
      readonly lighthouseUrl: string;
    }
  | {
      readonly kind: "standalone";
      readonly getDiscoveryContract: () => Promise<StandaloneDiscoveryContract | null>;
    };

export type ConnectivityFetchResponse = {
  readonly ok: boolean;
  readonly status: number;
  readonly text: () => Promise<string>;
  readonly json?: () => Promise<unknown>;
};

export type ConnectivityDependencies = {
  readonly fetch: (
    url: string,
    init?: RequestInit,
  ) => Promise<ConnectivityFetchResponse>;
};

export type ResolvedLighthouseEndpoint = {
  readonly mode: "explicit" | "standalone";
  readonly lighthouseUrl: string;
  readonly apiBaseUrl: string;
  readonly healthCheckUrl: string;
};

export type ConnectivityValidationResult =
  | {
      readonly category: "success";
      readonly endpoint: ResolvedLighthouseEndpoint;
      readonly serverVersion: string;
    }
  | {
      readonly category: Exclude<ConnectivityCategory, "success">;
      readonly reason: string;
      readonly statusCode?: number;
      readonly endpoint?: ResolvedLighthouseEndpoint;
    };

type ConnectivityFailure = Exclude<
  ConnectivityValidationResult,
  { readonly category: "success" }
>;

const SUPPORTED_DISCOVERY_CONTRACT_VERSION = 1;
const STANDALONE_DISCOVERY_LOCKFILE_NAME = "standalone.lock.json";

const isObjectRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === "object" && value !== null && !Array.isArray(value);
};

const getErrorMessageWithCause = (error: unknown, fallback: string): string => {
  if (!(error instanceof Error)) {
    return fallback;
  }

  const cause = error.cause;
  if (cause instanceof Error && cause.message.trim().length > 0) {
    if (cause.message === error.message) {
      return error.message;
    }

    return `${error.message} (${cause.message})`;
  }

  if (typeof cause === "string" && cause.trim().length > 0) {
    if (cause === error.message) {
      return error.message;
    }

    return `${error.message} (${cause})`;
  }

  return error.message;
};

const getApiBaseUrl = (lighthouseUrl: string): string => {
  if (lighthouseUrl.endsWith("/api")) {
    return lighthouseUrl;
  }

  return `${lighthouseUrl}/api`;
};

const validateDiscoveryTimestamp = (detectedAtUtc: string): boolean => {
  return !Number.isNaN(Date.parse(detectedAtUtc));
};

const getInvalidContractResult = (
  reason: string,
): StandaloneDiscoveryContractParseResult => ({
  isValid: false,
  reason,
});

const validateStandaloneDiscoveryContract = (
  contract: StandaloneDiscoveryContract,
): StandaloneDiscoveryContractParseResult => {
  if (contract.contractVersion !== SUPPORTED_DISCOVERY_CONTRACT_VERSION) {
    return getInvalidContractResult(
      "Discovery contractVersion is not supported.",
    );
  }

  const normalizedUrl = getNormalizedLighthouseUrl(contract.lighthouseUrl);
  if (normalizedUrl === null) {
    return getInvalidContractResult("Discovery lighthouseUrl is invalid.");
  }

  if (!validateDiscoveryTimestamp(contract.detectedAtUtc)) {
    return getInvalidContractResult("Discovery detectedAtUtc is invalid.");
  }

  return {
    isValid: true,
    contract: {
      contractVersion: SUPPORTED_DISCOVERY_CONTRACT_VERSION,
      lighthouseUrl: normalizedUrl,
      detectedAtUtc: contract.detectedAtUtc,
    },
  };
};

export const parseStandaloneDiscoveryContract = (
  serializedContract: string,
): StandaloneDiscoveryContractParseResult => {
  let parsed: unknown;

  try {
    parsed = JSON.parse(serializedContract);
  } catch {
    return getInvalidContractResult(
      "Discovery contract payload is not valid JSON.",
    );
  }

  if (!isObjectRecord(parsed)) {
    return getInvalidContractResult(
      "Discovery contract payload must be an object.",
    );
  }

  const contractVersion = parsed.contractVersion;
  if (typeof contractVersion !== "number") {
    return getInvalidContractResult(
      "Discovery contractVersion must be a number.",
    );
  }

  const lighthouseUrl = parsed.lighthouseUrl;
  if (typeof lighthouseUrl !== "string") {
    return getInvalidContractResult(
      "Discovery lighthouseUrl must be a string.",
    );
  }

  const detectedAtUtc = parsed.detectedAtUtc;
  if (typeof detectedAtUtc !== "string") {
    return getInvalidContractResult(
      "Discovery detectedAtUtc must be a string.",
    );
  }

  return validateStandaloneDiscoveryContract({
    contractVersion: contractVersion as 1,
    lighthouseUrl,
    detectedAtUtc,
  });
};

export const getStandaloneDiscoveryLockfilePath = (): string => {
  if (process.env.LIGHTHOUSE_STANDALONE_LOCKFILE_PATH !== undefined) {
    return process.env.LIGHTHOUSE_STANDALONE_LOCKFILE_PATH;
  }

  if (process.platform === "darwin") {
    return join(
      homedir(),
      "Library",
      "Application Support",
      "Lighthouse",
      STANDALONE_DISCOVERY_LOCKFILE_NAME,
    );
  }

  if (process.platform === "win32") {
    return join(
      process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"),
      "Lighthouse",
      STANDALONE_DISCOVERY_LOCKFILE_NAME,
    );
  }

  return join(
    process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"),
    "Lighthouse",
    STANDALONE_DISCOVERY_LOCKFILE_NAME,
  );
};

export const loadStandaloneDiscoveryContract =
  async (): Promise<StandaloneDiscoveryContract | null> => {
    try {
      const serializedContract = await readFile(
        getStandaloneDiscoveryLockfilePath(),
        "utf8",
      );
      const parsedContract =
        parseStandaloneDiscoveryContract(serializedContract);

      if (!parsedContract.isValid) {
        return null;
      }

      return parsedContract.contract;
    } catch {
      return null;
    }
  };

const getResolvedEndpoint = (
  mode: "explicit" | "standalone",
  lighthouseUrl: string,
): ResolvedLighthouseEndpoint => {
  const apiBaseUrl = getApiBaseUrl(lighthouseUrl);

  return {
    mode,
    lighthouseUrl,
    apiBaseUrl,
    healthCheckUrl: `${apiBaseUrl}/v1/version/current`,
  };
};

const getMisconfiguredResult = (reason: string): ConnectivityFailure => ({
  category: "misconfigured",
  reason,
});

const resolveConnectionEndpoint = async (
  configuration: LighthouseConnectionConfiguration,
): Promise<
  | {
      readonly isValid: true;
      readonly endpoint: ResolvedLighthouseEndpoint;
    }
  | {
      readonly isValid: false;
      readonly result: ConnectivityFailure;
    }
> => {
  if (configuration.kind === "explicit") {
    const normalizedUrl = getNormalizedLighthouseUrl(
      configuration.lighthouseUrl,
    );
    if (normalizedUrl === null) {
      return {
        isValid: false,
        result: getMisconfiguredResult("Explicit Lighthouse URL is invalid."),
      };
    }

    return {
      isValid: true,
      endpoint: getResolvedEndpoint("explicit", normalizedUrl),
    };
  }

  const discoveryContract = await configuration.getDiscoveryContract();
  if (discoveryContract === null) {
    return {
      isValid: false,
      result: getMisconfiguredResult(
        "Standalone discovery contract is not available.",
      ),
    };
  }

  const parsedContract = validateStandaloneDiscoveryContract(discoveryContract);
  if (!parsedContract.isValid) {
    return {
      isValid: false,
      result: getMisconfiguredResult(parsedContract.reason),
    };
  }

  return {
    isValid: true,
    endpoint: getResolvedEndpoint(
      "standalone",
      parsedContract.contract.lighthouseUrl,
    ),
  };
};

const getFailureCategoryForStatus = (
  statusCode: number,
): Exclude<ConnectivityCategory, "success" | "unreachable"> => {
  if (statusCode === 401 || statusCode === 403) {
    return "unauthorized";
  }

  if (statusCode === 404) {
    return "misconfigured";
  }

  if (statusCode >= 500 && statusCode <= 599) {
    return "dependency-failure";
  }

  return "unexpected";
};

export const validateLighthouseConnectivity = async (
  configuration: LighthouseConnectionConfiguration,
  dependencies: ConnectivityDependencies,
  requestInit?: RequestInit,
): Promise<ConnectivityValidationResult> => {
  const resolvedEndpoint = await resolveConnectionEndpoint(configuration);
  if (!resolvedEndpoint.isValid) {
    return resolvedEndpoint.result;
  }

  const endpoint = resolvedEndpoint.endpoint;

  try {
    const response = await dependencies.fetch(
      endpoint.healthCheckUrl,
      requestInit,
    );
    if (response.ok) {
      const serverVersion = (await response.text()).trim();

      return {
        category: "success",
        endpoint,
        serverVersion,
      };
    }

    return {
      category: getFailureCategoryForStatus(response.status),
      reason: `Connectivity check failed with status ${response.status}.`,
      statusCode: response.status,
      endpoint,
    };
  } catch (error: unknown) {
    const message = getErrorMessageWithCause(
      error,
      "Connectivity request failed.",
    );

    return {
      category: "unreachable",
      reason: message,
      endpoint,
    };
  }
};

export type LighthouseClientAuth =
  | {
      readonly kind: "none";
    }
  | {
      readonly kind: "api-key";
      readonly value: string;
      readonly headerName?: string;
    }
  | {
      readonly kind: "bearer-token";
      readonly token: string;
    };

export type StoredLighthouseAuth = Exclude<
  LighthouseClientAuth,
  { kind: "none" }
>;

export type LighthouseAuthOverrides = {
  readonly apiKey?: string;
  readonly bearerToken?: string;
  readonly apiKeyHeaderName?: string;
};

export type LighthouseAuthStatus = {
  readonly isAuthenticated: boolean;
  readonly kind: LighthouseClientAuth["kind"];
  readonly source: "none" | "stored" | "override";
};

export type LighthouseAuthStore = {
  readonly load: () => Promise<StoredLighthouseAuth | null>;
  readonly save: (auth: StoredLighthouseAuth) => Promise<void>;
  readonly clear: () => Promise<void>;
};

export type LighthouseAuthContext = {
  readonly resolveAuth: (
    overrides?: LighthouseAuthOverrides,
  ) => Promise<LighthouseClientAuth>;
  readonly login: (overrides: LighthouseAuthOverrides) => Promise<void>;
  readonly logout: () => Promise<void>;
  readonly getStatus: (
    overrides?: LighthouseAuthOverrides,
  ) => Promise<LighthouseAuthStatus>;
};

const getTrimmedValue = (value: string | undefined): string | undefined => {
  if (value === undefined) {
    return undefined;
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return undefined;
  }

  return trimmed;
};

const getAuthFromOverrides = (
  overrides: LighthouseAuthOverrides | undefined,
): StoredLighthouseAuth | null => {
  const apiKey = getTrimmedValue(overrides?.apiKey);
  const bearerToken = getTrimmedValue(overrides?.bearerToken);
  if (apiKey !== undefined && bearerToken !== undefined) {
    throw new Error("Specify either --api-key or --bearer-token, not both.");
  }

  if (apiKey !== undefined) {
    return {
      kind: "api-key",
      value: apiKey,
      headerName: getTrimmedValue(overrides?.apiKeyHeaderName),
    };
  }

  if (bearerToken !== undefined) {
    return {
      kind: "bearer-token",
      token: bearerToken,
    };
  }

  return null;
};

const getStatusFromAuth = (
  auth: LighthouseClientAuth,
  source: LighthouseAuthStatus["source"],
): LighthouseAuthStatus => {
  if (auth.kind === "none") {
    return {
      isAuthenticated: false,
      kind: "none",
      source: "none",
    };
  }

  return {
    isAuthenticated: true,
    kind: auth.kind,
    source,
  };
};

export const createLighthouseAuthContext = (
  store: LighthouseAuthStore,
): LighthouseAuthContext => ({
  resolveAuth: async (overrides?: LighthouseAuthOverrides) => {
    const overrideAuth = getAuthFromOverrides(overrides);
    if (overrideAuth !== null) {
      return overrideAuth;
    }

    const storedAuth = await store.load();
    if (storedAuth !== null) {
      return storedAuth;
    }

    return {
      kind: "none",
    };
  },
  login: async (overrides: LighthouseAuthOverrides) => {
    const auth = getAuthFromOverrides(overrides);
    if (auth === null) {
      throw new Error("Provide --api-key or --bearer-token for auth login.");
    }

    await store.save(auth);
  },
  logout: async () => {
    await store.clear();
  },
  getStatus: async (overrides?: LighthouseAuthOverrides) => {
    const overrideAuth = getAuthFromOverrides(overrides);
    if (overrideAuth !== null) {
      return getStatusFromAuth(overrideAuth, "override");
    }

    const storedAuth = await store.load();
    if (storedAuth !== null) {
      return getStatusFromAuth(storedAuth, "stored");
    }

    return getStatusFromAuth({ kind: "none" }, "none");
  },
});

// ── CLI connection types ──────────────────────────────────────────────────────

export type CliServerAuthMode =
  | "disabled"
  | "required"
  | "blocked"
  | "misconfigured";

export type ServerAuthModeResult = {
  readonly mode: CliServerAuthMode;
  readonly misconfigurationMessage?: string;
};

export type CliAuthSessionStartResult = {
  readonly status: "started";
  readonly sessionId: string;
  readonly verificationUrl: string;
  readonly expiresAt: string;
};

export type CliAuthSessionStartError = {
  readonly status: "error";
  readonly category: Exclude<ConnectivityCategory, "success">;
  readonly reason: string;
  readonly statusCode?: number;
};

export type CliAuthSessionStartOutcome =
  | CliAuthSessionStartResult
  | CliAuthSessionStartError;

export type CliAuthSessionPollResult =
  | { readonly status: "pending" }
  | {
      readonly status: "approved";
      readonly token: string;
      readonly userName: string;
    }
  | { readonly status: "expired" }
  | { readonly status: "denied" }
  | { readonly status: "not-found" };

export type CliServerConnection = {
  readonly mode: "server";
  readonly endpointUrl: string;
  readonly authMode: "disabled" | "required";
  readonly insecure?: boolean;
  readonly auth?: StoredLighthouseAuth;
};

export type CliStandaloneConnection = {
  readonly mode: "standalone";
  readonly authMode: "disabled";
};

export type CliConnection = CliServerConnection | CliStandaloneConnection;

type AuthModeApiResponse = {
  readonly mode: string;
  readonly misconfigurationMessage?: string;
};

type CliSessionApiResponse = {
  readonly sessionId: string;
  readonly verificationUrl: string;
  readonly expiresAt: string;
};

type CliPollApiResponse = {
  readonly status: string;
  readonly token?: string;
  readonly userName?: string;
};

type CliAuthDependencies = {
  readonly fetch: typeof globalThis.fetch;
};

const mapAuthMode = (serverMode: string): CliServerAuthMode => {
  switch (serverMode.toLowerCase()) {
    case "enabled":
      return "required";
    case "disabled":
      return "disabled";
    case "blocked":
      return "blocked";
    default:
      return "misconfigured";
  }
};

const getErrorReasonFromResponse = async (
  response: ConnectivityFetchResponse,
  fallback: string,
): Promise<string> => {
  try {
    const body = (await response.text()).trim();
    if (body.length > 0) {
      return body;
    }
  } catch {
    // Ignore body parsing failures and return the fallback message.
  }

  return fallback;
};

export const queryServerAuthMode = async (
  endpointUrl: string,
  dependencies: CliAuthDependencies,
): Promise<ServerAuthModeResult> => {
  const normalizedEndpointUrl = getNormalizedLighthouseUrl(endpointUrl);
  if (normalizedEndpointUrl === null) {
    return {
      mode: "misconfigured",
      misconfigurationMessage: "Server URL is invalid.",
    };
  }

  const apiBase = getApiBaseUrl(normalizedEndpointUrl);
  try {
    const response = await dependencies.fetch(`${apiBase}/v1/auth/mode`);
    if (!response.ok) {
      return {
        mode: "misconfigured",
        misconfigurationMessage: await getErrorReasonFromResponse(
          response,
          `HTTP ${response.status}`,
        ),
      };
    }
    const json = (await response.json()) as AuthModeApiResponse;
    return {
      mode: mapAuthMode(json.mode),
      misconfigurationMessage: json.misconfigurationMessage,
    };
  } catch (error: unknown) {
    return {
      mode: "misconfigured",
      misconfigurationMessage: getErrorMessageWithCause(
        error,
        "Could not reach auth mode endpoint.",
      ),
    };
  }
};

export const startCliAuthSession = async (
  endpointUrl: string,
  dependencies: CliAuthDependencies,
): Promise<CliAuthSessionStartOutcome> => {
  const normalizedEndpointUrl = getNormalizedLighthouseUrl(endpointUrl);
  if (normalizedEndpointUrl === null) {
    return {
      status: "error",
      category: "misconfigured",
      reason: "Server URL is invalid.",
    };
  }

  const apiBase = getApiBaseUrl(normalizedEndpointUrl);
  try {
    const response = await dependencies.fetch(
      `${apiBase}/v1/auth/cli/session`,
      {
        method: "POST",
      },
    );
    if (!response.ok) {
      return {
        status: "error",
        category: getFailureCategoryForStatus(response.status),
        reason: await getErrorReasonFromResponse(
          response,
          `HTTP ${response.status}`,
        ),
        statusCode: response.status,
      };
    }
    const json = (await response.json()) as CliSessionApiResponse;
    return {
      status: "started",
      sessionId: json.sessionId,
      verificationUrl: json.verificationUrl,
      expiresAt: json.expiresAt,
    };
  } catch (error: unknown) {
    return {
      status: "error",
      category: "unreachable",
      reason: getErrorMessageWithCause(
        error,
        "Could not reach auth session endpoint.",
      ),
    };
  }
};

export const pollCliAuthSession = async (
  endpointUrl: string,
  sessionId: string,
  dependencies: CliAuthDependencies,
): Promise<CliAuthSessionPollResult> => {
  const normalizedEndpointUrl = getNormalizedLighthouseUrl(endpointUrl);
  if (normalizedEndpointUrl === null) {
    return { status: "expired" };
  }

  const apiBase = getApiBaseUrl(normalizedEndpointUrl);
  try {
    const response = await dependencies.fetch(
      `${apiBase}/v1/auth/cli/poll/${encodeURIComponent(sessionId)}`,
    );
    if (response.status === 404) {
      return { status: "not-found" };
    }
    if (!response.ok) {
      return { status: "expired" };
    }
    const json = (await response.json()) as CliPollApiResponse;
    if (json.status === "approved" && json.token && json.userName) {
      return { status: "approved", token: json.token, userName: json.userName };
    }
    if (json.status === "expired") {
      return { status: "expired" };
    }
    if (json.status === "denied") {
      return { status: "denied" };
    }
    return { status: "pending" };
  } catch {
    return { status: "expired" };
  }
};

// ─────────────────────────────────────────────────────────────────────────────

export type LighthouseClientConfiguration = {
  readonly connection: LighthouseConnectionConfiguration;
  readonly auth?: LighthouseClientAuth;
};

export type LighthouseApiError = {
  readonly category: ConnectivityCategory;
  readonly reason: string;
  readonly statusCode?: number;
  /** The `code` a refusal names, so a surface can put it into its own words. */
  readonly problemCode?: string;
  /** The refusal's title as Lighthouse states it. */
  readonly problemTitle?: string;
};

export type LighthouseApiResult<TValue> =
  | {
      readonly ok: true;
      readonly value: TValue;
    }
  | {
      readonly ok: false;
      readonly error: LighthouseApiError;
    };

export type LighthouseWritePayload = Readonly<Record<string, unknown>>;

/** A Portfolio's Deliveries: the ones still running apart from the archived ones. */
export type PortfolioDeliveries = {
  readonly active: readonly unknown[];
  readonly archived: readonly unknown[];
};

// A Lighthouse older than v26.8.31.7 answers a bare list, which holds no archived Delivery.
const toPortfolioDeliveries = (value: unknown): PortfolioDeliveries | null => {
  if (Array.isArray(value)) {
    return { active: value, archived: [] };
  }
  return isObjectRecord(value) &&
    Array.isArray(value.active) &&
    Array.isArray(value.archived)
    ? { active: value.active, archived: value.archived }
    : null;
};

export type MetricsDateRange = {
  readonly startDate: string;
  readonly endDate: string;
};

export const getDefaultMetricsDateRange = (): MetricsDateRange => {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - 90);
  const toIsoDate = (d: Date): string => d.toISOString().split("T")[0];
  return {
    startDate: toIsoDate(start),
    endDate: toIsoDate(end),
  };
};

export type ManualForecastInput = {
  readonly remainingItems?: number;
  readonly targetDate?: string;
  /**
   * Override the team's forecast-filter setting for this forecast call:
   * - `true`  — apply the team's exclusion rule (filtered throughput).
   * - `false` — skip the team's exclusion rule (raw throughput).
   * - omit    — respect the team's current setting (default).
   *
   * Lighthouse v26.5.24.10+. Older servers ignore this field.
   */
  readonly applyFilterOverride?: boolean;
};

export type BacktestInput = {
  readonly startDate: string;
  readonly endDate: string;
  readonly historicalStartDate: string;
  readonly historicalEndDate: string;
  /**
   * Override the team's forecast-filter setting for this backtest call:
   * - `true`  — apply the team's exclusion rule (filtered throughput).
   * - `false` — skip the team's exclusion rule (raw throughput).
   * - omit    — respect the team's current setting (default).
   *
   * Lighthouse v26.5.24.10+. Older servers ignore this field.
   */
  readonly applyFilterOverride?: boolean;
};

/**
 * Forecast-filter view for team-level throughput / PBC / predictability metrics.
 * Lighthouse v26.5.24.10+ ignores unknown values and falls back to raw.
 * - `"filtered"` — apply the team's exclusion rule.
 * - `"raw"` / omit — return unfiltered data (default).
 */
export type ThroughputFilterView = "raw" | "filtered";

export type WorkItemAgeEntry = {
  readonly id: number;
  readonly name: string;
  readonly referenceId: string;
  readonly age: number;
};

export type DailyWorkItemAge = {
  readonly date: string;
  readonly items: readonly WorkItemAgeEntry[];
};

export type DailyTotalWorkItemAge = {
  readonly date: string;
  readonly totalAge: number;
  readonly itemCount: number;
};

export type WorkItemAgeOverTimeResult = {
  readonly startDate: string;
  readonly endDate: string;
  readonly daily: readonly DailyWorkItemAge[];
};

export type TotalWorkItemAgeOverTimeResult = {
  readonly startDate: string;
  readonly endDate: string;
  readonly daily: readonly DailyTotalWorkItemAge[];
};

/**
 * One captured point on the blocked-items-over-time trend: how many items were
 * blocked on {@link recordedAt}. Returned by the team/portfolio
 * `blockedCountHistory` metric. `recordedAt` is an ISO date string.
 *
 * The complementary "what is blocked right now, and for how long" view rides on
 * the existing WIP snapshot (`getTeamWip` / `getPortfolioWip`): from Lighthouse
 * newer than v26.7.3.1 each WIP work item carries `isBlocked` and, when blocked,
 * a `blockedSince` timestamp.
 */
export type BlockedCountSnapshot = {
  readonly recordedAt: string;
  readonly blockedCount: number;
};

/**
 * One epic as it stood on the day a delivery snapshot was taken.
 *
 * `likelihood` is null when the epic cannot be forecast (ADR-112). `totalItems` and
 * `isUsingDefaultSize` are absent from every snapshot recorded before Lighthouse began writing
 * sizes, so both are optional and a missing value means "not recorded", never zero.
 */
export type DeliveryFeatureMetric = {
  readonly referenceId: string;
  readonly name: string;
  readonly completion: number;
  readonly likelihood: number | null;
  readonly totalItems?: number | null;
  readonly isUsingDefaultSize?: boolean | null;
};

/** One point on a delivery's forecast distribution: the chance of finishing by a date. */
export type DeliveryWhenDistributionPoint = {
  readonly probability: number;
  readonly expectedDate: string;
  /** True when too few simulated runs reached this chance: `expectedDate` is then only a stand-in. Absent on an older Lighthouse. */
  readonly beyondHorizon?: boolean;
  /** The simulation horizon, in years, this chance was forecast with. Absent on an older Lighthouse and on days recorded before it. */
  readonly horizonYears?: number | null;
};

/** A delivery as it stood on one recorded day. Dates are ISO strings. */
export type DeliveryMetricsHistoryPoint = {
  readonly date: string;
  readonly targetDateAtSnapshot: string | null;
  readonly totalWork: number;
  readonly doneWork: number;
  readonly remainingWork: number;
  readonly estimatedItemCount: number | null;
  readonly forecastHowMany: number | null;
  readonly likelihoodPercentage: number | null;
  readonly whenDistribution: readonly DeliveryWhenDistributionPoint[] | null;
  readonly featureBreakdown: readonly DeliveryFeatureMetric[];
};

/** The whole recorded trend for one delivery. Forward-only: it starts at the first snapshot. */
export type DeliveryMetricsHistory = {
  readonly deliveryDate: string;
  readonly firstSnapshotDate: string | null;
  readonly points: readonly DeliveryMetricsHistoryPoint[];
};

/**
 * One day of a delivery, without the per-epic breakdown or the forecast distribution.
 *
 * A ninety-day window over fifteen epics is well over a thousand breakdown objects plus a
 * distribution per day — more than an assistant should be handed by default (ADR-121), and more
 * than a terminal can show. {@link summariseDeliveryMetricsHistory} projects to this.
 */
export type DeliveryMetricsHistorySummaryRow = {
  readonly date: string;
  readonly totalWork: number;
  readonly doneWork: number;
  readonly remainingWork: number;
  readonly epicCount: number;
  readonly estimatedItemCount: number | null;
  readonly likelihoodPercentage: number | null;
};

/**
 * Projects a delivery history to one row per recorded day. Pure.
 *
 * The client itself returns the payload whole: dropping data is the caller's choice, so the CLI and
 * the MCP tool apply this by default and step around it when asked for per-epic detail.
 */
export const summariseDeliveryMetricsHistory = (
  history: DeliveryMetricsHistory,
): readonly DeliveryMetricsHistorySummaryRow[] =>
  history.points.map((point) => ({
    date: point.date,
    totalWork: point.totalWork,
    doneWork: point.doneWork,
    remainingWork: point.remainingWork,
    epicCount: point.featureBreakdown.length,
    estimatedItemCount: point.estimatedItemCount,
    likelihoodPercentage: point.likelihoodPercentage,
  }));

/**
 * Percentile family recorded by the percentiles-over-time pipeline. Sent as the
 * `metricType` query parameter, and echoed back on every returned row.
 */
export type PercentilesOverTimeMetricType = "CycleTime" | "WorkItemAge";

/**
 * One captured day on the percentiles-over-time trend: the percentile quartet
 * recorded for {@link recordedAt} (an ISO date string, one row per calendar day,
 * ascending).
 *
 * Lighthouse records a day when it refreshes. By default it never fills in a day
 * it did not record, so a freshly upgraded server legitimately returns an empty
 * array until the first refresh. A System Admin can switch on filling in past
 * days (a Preview, off by default); then a read that finds missing days starts
 * working them out in the background, and a later read may return more rows.
 *
 * `CycleTime` is recorded per horizon (30/60/90 days); `WorkItemAge` is always
 * "as of today" and therefore has no horizon dimension, so a horizon sent
 * alongside it is ignored in favour of the horizon-less series.
 *
 * SHARP EDGE: a `CycleTime` request that omits `horizon` is not filtered to one
 * horizon — it returns every recorded horizon interleaved, and because this row
 * shape carries no horizon field they cannot be told apart. Pass an explicit
 * horizon whenever you ask for `CycleTime`.
 */
export type PercentilesOverTimeSnapshot = {
  readonly recordedAt: string;
  readonly metricType: PercentilesOverTimeMetricType;
  readonly p50: number;
  readonly p70: number;
  readonly p85: number;
  readonly p95: number;
};

/**
 * Process-behaviour family recorded by the natural-process-limits over-time
 * pipeline. Sent as the `type` query parameter.
 *
 * `FeatureSize` is PORTFOLIO-ONLY: it has no team-level equivalent, so a team
 * never records it. The server answers a team asking for it with an empty
 * series rather than an error.
 */
export type ProcessBehaviorMetricType =
  | "Throughput"
  | "WorkItemAge"
  | "Wip"
  | "CycleTime"
  | "Arrivals"
  | "FeatureSize";

/**
 * One captured day on the process-behaviour-over-time trend: the natural process
 * limit triple recorded for {@link recordedAt} (an ISO date string, one row per
 * calendar day, ascending). The family is carried by the request's `type`
 * parameter, not repeated per row.
 *
 * Days are recorded on refresh, and — where a System Admin has switched on
 * filling in past days — worked out in the background after a read that found
 * them missing. Either way a day is only present when the underlying
 * chart had a usable baseline — days where it did not are absent from the
 * series rather than present as a zeroed triple, so an empty array means
 * "nothing recorded yet", never "a process pinned at zero".
 */
export type ProcessBehaviorSnapshot = {
  readonly recordedAt: string;
  readonly unpl: number;
  readonly average: number;
  readonly lnpl: number;
};

/** The chart types a Team has a Process Behaviour Chart for; Feature Size is charted for Portfolios only. */
export type TeamProcessBehaviorMetricType = Exclude<
  ProcessBehaviorMetricType,
  "FeatureSize"
>;

/** One day on a Process Behaviour Chart, with the signals Lighthouse found on it by name. */
export type ProcessBehaviorChartDataPoint = {
  readonly xValue: string;
  readonly yValue: number;
  readonly specialCauses: readonly string[];
  readonly workItemIds: readonly number[];
  readonly isBlackout?: boolean;
};

/**
 * A Process Behaviour Chart as Lighthouse computes it: its limits, why it could not be computed when its
 * status is not Ready, and every day with the signals found on it. An older Lighthouse leaves out the
 * baseline flag and the blackout days.
 */
export type ProcessBehaviorChart = {
  readonly status: string;
  readonly statusReason: string;
  readonly xAxisKind: string;
  readonly average: number;
  readonly upperNaturalProcessLimit: number;
  readonly lowerNaturalProcessLimit: number;
  readonly baselineConfigured?: boolean;
  readonly dataPoints: readonly ProcessBehaviorChartDataPoint[];
};

/**
 * One Work Item in progress and the chance it misses its Team's SLE, in percent. The miss count is
 * null when the Work Item is already past the SLE: that settles it without looking at any history.
 */
export type SleRiskEntry = {
  readonly referenceId: string;
  readonly risk: number;
  readonly finishedItemsStillOpenAtThisAge: number;
  readonly finishedItemsThatWentOnToMiss: number | null;
};

export type CumulativeStateTimeStateRow = {
  readonly state: string;
  readonly workflowOrder: number;
  readonly totalDays: number;
  readonly completedContributionDays: number;
  readonly ongoingContributionDays: number;
  readonly itemCount: number;
  readonly completedItemCount: number;
  readonly ongoingItemCount: number;
  readonly meanDays: number;
  readonly medianDays: number | null;
};

export type CumulativeStateTimeResult = {
  readonly states: readonly CumulativeStateTimeStateRow[];
};

export type CumulativeStateTimeItemRow = {
  readonly workItemId: number;
  readonly referenceId: string;
  readonly title: string;
  readonly type: string;
  readonly state: string;
  readonly stateCategory: string;
  readonly url: string | null;
  readonly daysContributed: number;
};

export type CumulativeStateTimeItemsResult = {
  readonly state: string;
  readonly items: readonly CumulativeStateTimeItemRow[];
};

export type CumulativeStateTimeCandidateRow = {
  readonly workItemId: number;
  readonly referenceId: string;
  readonly title: string;
  readonly workItemType: string;
};

export type CumulativeStateTimeCandidatesResult = {
  readonly items: readonly CumulativeStateTimeCandidateRow[];
};

export type DayOfWeek =
  | "Sunday"
  | "Monday"
  | "Tuesday"
  | "Wednesday"
  | "Thursday"
  | "Friday"
  | "Saturday";

export type RecurringBlackoutRule = {
  readonly id: number;
  readonly weekdays: readonly DayOfWeek[];
  readonly intervalWeeks: number;
  readonly start: string;
  readonly end: string | null;
  readonly description: string;
  readonly summary: string;
};

export type RecurringBlackoutRuleInput = {
  readonly weekdays: readonly DayOfWeek[];
  readonly intervalWeeks: number;
  readonly start: string;
  readonly end: string | null;
  readonly description: string;
};

export type RefinementVerdict = "Below" | "In" | "Above";

export type NeedUnavailableReason =
  | "NoCadence"
  | "InsufficientData"
  | "NoRefinementStates";

export type RefinementNeed = {
  readonly verdict: RefinementVerdict | null;
  readonly unavailableReason: NeedUnavailableReason | null;
  readonly low: number | null;
  readonly high: number | null;
  readonly lowPercentile: number | null;
  readonly highPercentile: number | null;
  readonly horizonWorkingDays: number | null;
  readonly cycleStart: string | null;
  readonly cycleEnd: string | null;
};

export type RefinementRow = {
  readonly referenceId: string;
  readonly name: string;
  readonly url: string | null;
  readonly state: string;
  readonly parentReferenceId: string;
  readonly voteCount: number;
  readonly myVote: RefinementAnswer | null;
  readonly split: {
    readonly yes: number;
    readonly yesBut: number;
    readonly no: number;
  };
  readonly readiness:
    | "Ready"
    | "MoreYesNeeded"
    | "MoreVotersNeeded"
    | "NeedsDiscussion";
  readonly missingVotes: number | null;
  readonly stage: "Waiting" | "BeingRefined" | "Ready" | null;
  readonly signalsDisagree: boolean;
  readonly hasComments: boolean;
  readonly hasOpenQuestion: boolean;
};

/** The answers a vote can give, in the order the web's buttons show them. */
export const REFINEMENT_ANSWERS = ["Yes", "YesBut", "No"] as const;

export type RefinementAnswer = (typeof REFINEMENT_ANSWERS)[number];

export const isRefinementAnswer = (value: unknown): value is RefinementAnswer =>
  REFINEMENT_ANSWERS.some((answer) => answer === value);

/** Where a vote, comment or take-back was sent from. */
export type RefinementChannel = "Cli" | "Assistant";

/** A Work Item in refinement as a vote, comment or take-back left it. */
export type VotedRow = RefinementRow & {
  readonly madeReady: boolean;
};

export type RefinementReadOptions = {
  readonly voterKey?: string;
};

export type RefinementVoteInput = {
  readonly answer: RefinementAnswer;
  readonly channel: RefinementChannel;
  readonly comment?: string;
  readonly voterName?: string;
  readonly voterKey?: string;
};

export type RefinementCommentInput = {
  readonly comment: string;
  readonly channel: RefinementChannel;
  readonly voterName?: string;
  readonly voterKey?: string;
};

export type RefinementTakeBackInput = {
  readonly channel: RefinementChannel;
  readonly voterKey?: string;
  /** The answer the caller saw as theirs, so a vote changed since in another session is left standing. */
  readonly answer?: RefinementAnswer;
};

/** One line of a Work Item's sizing log, oldest first; `isMine` marks the reader's own. */
export type SizingLogEntry = {
  readonly kind: "Vote" | "Comment" | "Revocation";
  readonly answer: RefinementAnswer | null;
  readonly comment: string | null;
  readonly voterName: string;
  readonly channel: string;
  readonly recordedAt: string;
  readonly isMine: boolean;
  readonly isOpenQuestion: boolean;
};

export type SizingLog = {
  readonly entries: readonly SizingLogEntry[];
  readonly voters: {
    readonly yes: readonly string[];
    readonly yesBut: readonly string[];
    readonly no: readonly string[];
  };
};

export type TeamRefinement = {
  readonly refinementConfigured: boolean;
  readonly workItems: readonly RefinementRow[];
  readonly yardstick: {
    readonly source: "Sle" | "CycleTimeFallback" | "Unavailable";
    readonly days: number | null;
    readonly probability: number | null;
  };
  readonly voterIdentity: "Account" | "SelfDeclared";
  readonly readyByVotesCount: number;
  readonly stagesConfigured: boolean;
  readonly readyCount: number;
  readonly readySource: "Votes" | "Stages";
  readonly nextRefinementDate: string | null;
  readonly isRefinementDay: boolean;
  readonly daysUntilNextRefinement: number | null;
  readonly need: RefinementNeed;
};

export type TerminologyEntry = {
  readonly id: number;
  readonly key: string;
  readonly description: string;
  readonly defaultValue: string;
  readonly value: string;
};

export type LighthouseClient = {
  readonly checkConnectivity: () => Promise<ConnectivityValidationResult>;
  readonly getVersion: () => Promise<LighthouseApiResult<string>>;

  readonly listWorkTrackingConnections: () => Promise<
    LighthouseApiResult<readonly unknown[]>
  >;
  readonly getWorkTrackingConnection: (
    connectionId: number,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly createWorkTrackingConnection: (
    payload: LighthouseWritePayload,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly updateWorkTrackingConnection: (
    connectionId: number,
    payload: LighthouseWritePayload,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly deleteWorkTrackingConnection: (
    connectionId: number,
  ) => Promise<LighthouseApiResult<void>>;

  readonly listTeams: () => Promise<LighthouseApiResult<readonly unknown[]>>;
  readonly getTeam: (teamId: number) => Promise<LighthouseApiResult<unknown>>;
  readonly getTeamSettings: (
    teamId: number,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly createTeam: (
    payload: LighthouseWritePayload,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly updateTeam: (
    teamId: number,
    payload: LighthouseWritePayload,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly deleteTeam: (teamId: number) => Promise<LighthouseApiResult<void>>;
  readonly refreshTeam: (teamId: number) => Promise<LighthouseApiResult<void>>;
  readonly getTeamRefinement: (
    teamId: number,
    options?: RefinementReadOptions,
  ) => Promise<LighthouseApiResult<TeamRefinement>>;
  readonly castRefinementVote: (
    teamId: number,
    workItem: string,
    vote: RefinementVoteInput,
  ) => Promise<LighthouseApiResult<VotedRow>>;
  readonly addRefinementComment: (
    teamId: number,
    workItem: string,
    comment: RefinementCommentInput,
  ) => Promise<LighthouseApiResult<VotedRow>>;
  readonly takeBackRefinementVote: (
    teamId: number,
    workItem: string,
    takeBack: RefinementTakeBackInput,
  ) => Promise<LighthouseApiResult<VotedRow>>;
  readonly getRefinementLog: (
    teamId: number,
    workItem: string,
    options?: RefinementReadOptions,
  ) => Promise<LighthouseApiResult<SizingLog>>;
  /** A report list or a report exactly as Lighthouse answers it, so nothing on the way rounds or judges a value. */
  readonly getTeamReports: (
    teamId: number,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly getTeamReport: (
    teamId: number,
    reportId: number,
  ) => Promise<LighthouseApiResult<unknown>>;
  /** Every report the caller may read, on every Team and Portfolio, exactly as Lighthouse answers it. */
  readonly getAllReports: () => Promise<LighthouseApiResult<unknown>>;
  readonly getPortfolioReports: (
    portfolioId: number,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly getPortfolioReport: (
    portfolioId: number,
    reportId: number,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly getTerminology: () => Promise<
    LighthouseApiResult<readonly TerminologyEntry[]>
  >;

  readonly listPortfolios: () => Promise<
    LighthouseApiResult<readonly unknown[]>
  >;
  readonly getPortfolio: (
    portfolioId: number,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly createPortfolio: (
    payload: LighthouseWritePayload,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly updatePortfolio: (
    portfolioId: number,
    payload: LighthouseWritePayload,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly deletePortfolio: (
    portfolioId: number,
  ) => Promise<LighthouseApiResult<void>>;
  readonly refreshPortfolio: (
    portfolioId: number,
  ) => Promise<LighthouseApiResult<void>>;

  // Metrics
  readonly getTeamThroughput: (
    teamId: number,
    range?: MetricsDateRange,
    view?: ThroughputFilterView,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly getTeamArrivals: (
    teamId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly getTeamWipOverTime: (
    teamId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly getTeamWip: (
    teamId: number,
    asOfDate: string,
  ) => Promise<LighthouseApiResult<readonly unknown[]>>;
  readonly getTeamCycleTimePercentiles: (
    teamId: number,
    range?: MetricsDateRange,
    definitionId?: number,
  ) => Promise<LighthouseApiResult<readonly unknown[]>>;
  readonly getTeamWorkItemAgePercentiles: (
    teamId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<readonly unknown[]>>;
  readonly getTeamCycleTimeData: (
    teamId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<readonly unknown[]>>;
  readonly getTeamPredictabilityScore: (
    teamId: number,
    range?: MetricsDateRange,
    view?: ThroughputFilterView,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly getTeamTotalWorkItemAge: (
    teamId: number,
    asOfDate: string,
  ) => Promise<LighthouseApiResult<number>>;
  readonly getTeamTotalWorkItemAgeInfo: (
    teamId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly getPortfolioThroughput: (
    portfolioId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly getPortfolioCycleTimePercentiles: (
    portfolioId: number,
    range?: MetricsDateRange,
    definitionId?: number,
  ) => Promise<LighthouseApiResult<readonly unknown[]>>;
  readonly getPortfolioWorkItemAgePercentiles: (
    portfolioId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<readonly unknown[]>>;
  readonly getPortfolioArrivals: (
    portfolioId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly getPortfolioWipOverTime: (
    portfolioId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly getPortfolioWip: (
    portfolioId: number,
    asOfDate: string,
  ) => Promise<LighthouseApiResult<readonly unknown[]>>;
  readonly getPortfolioCycleTimeData: (
    portfolioId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<readonly unknown[]>>;
  readonly getPortfolioPredictabilityScore: (
    portfolioId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly getTeamWorkItemAgeOverTime: (
    teamId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<WorkItemAgeOverTimeResult>>;
  readonly getTeamTotalWorkItemAgeOverTime: (
    teamId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<TotalWorkItemAgeOverTimeResult>>;
  readonly getPortfolioTotalWorkItemAge: (
    portfolioId: number,
    asOfDate: string,
  ) => Promise<LighthouseApiResult<number>>;
  readonly getPortfolioTotalWorkItemAgeInfo: (
    portfolioId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly getPortfolioWorkItemAgeOverTime: (
    portfolioId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<WorkItemAgeOverTimeResult>>;
  readonly getPortfolioTotalWorkItemAgeOverTime: (
    portfolioId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<TotalWorkItemAgeOverTimeResult>>;
  readonly getTeamBlockedCountHistory: (
    teamId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<readonly BlockedCountSnapshot[]>>;
  readonly getPortfolioBlockedCountHistory: (
    portfolioId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<readonly BlockedCountSnapshot[]>>;
  readonly getTeamPercentilesOverTime: (
    teamId: number,
    range?: MetricsDateRange,
    metricType?: PercentilesOverTimeMetricType,
    horizon?: number,
  ) => Promise<LighthouseApiResult<readonly PercentilesOverTimeSnapshot[]>>;
  readonly getPortfolioPercentilesOverTime: (
    portfolioId: number,
    range?: MetricsDateRange,
    metricType?: PercentilesOverTimeMetricType,
    horizon?: number,
  ) => Promise<LighthouseApiResult<readonly PercentilesOverTimeSnapshot[]>>;
  readonly getTeamProcessBehaviorOverTime: (
    teamId: number,
    range?: MetricsDateRange,
    metricType?: ProcessBehaviorMetricType,
  ) => Promise<LighthouseApiResult<readonly ProcessBehaviorSnapshot[]>>;
  readonly getPortfolioProcessBehaviorOverTime: (
    portfolioId: number,
    range?: MetricsDateRange,
    metricType?: ProcessBehaviorMetricType,
  ) => Promise<LighthouseApiResult<readonly ProcessBehaviorSnapshot[]>>;
  readonly getTeamProcessBehaviorChart: (
    teamId: number,
    range: MetricsDateRange | undefined,
    metricType: TeamProcessBehaviorMetricType,
  ) => Promise<LighthouseApiResult<ProcessBehaviorChart>>;
  readonly getPortfolioProcessBehaviorChart: (
    portfolioId: number,
    range: MetricsDateRange | undefined,
    metricType: ProcessBehaviorMetricType,
  ) => Promise<LighthouseApiResult<ProcessBehaviorChart>>;
  readonly getTeamSleRisk: (
    teamId: number,
  ) => Promise<LighthouseApiResult<readonly SleRiskEntry[]>>;
  readonly getTeamCumulativeStateTime: (
    teamId: number,
    range?: MetricsDateRange,
    itemIds?: readonly number[],
  ) => Promise<LighthouseApiResult<CumulativeStateTimeResult>>;
  readonly getTeamCumulativeStateTimeItems: (
    teamId: number,
    state: string,
    range?: MetricsDateRange,
    itemIds?: readonly number[],
  ) => Promise<LighthouseApiResult<CumulativeStateTimeItemsResult>>;
  readonly getTeamCumulativeStateTimeCandidates: (
    teamId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<CumulativeStateTimeCandidatesResult>>;
  readonly getPortfolioCumulativeStateTime: (
    portfolioId: number,
    range?: MetricsDateRange,
    itemIds?: readonly number[],
  ) => Promise<LighthouseApiResult<CumulativeStateTimeResult>>;
  readonly getPortfolioCumulativeStateTimeItems: (
    portfolioId: number,
    state: string,
    range?: MetricsDateRange,
    itemIds?: readonly number[],
  ) => Promise<LighthouseApiResult<CumulativeStateTimeItemsResult>>;
  readonly getPortfolioCumulativeStateTimeCandidates: (
    portfolioId: number,
    range?: MetricsDateRange,
  ) => Promise<LighthouseApiResult<CumulativeStateTimeCandidatesResult>>;

  // Features
  readonly getFeaturesByIds: (
    ids: readonly number[],
  ) => Promise<LighthouseApiResult<readonly unknown[]>>;
  readonly getFeaturesByReferences: (
    refs: readonly string[],
  ) => Promise<LighthouseApiResult<readonly unknown[]>>;
  readonly getFeatureWorkItems: (
    featureId: number,
  ) => Promise<LighthouseApiResult<readonly unknown[]>>;

  // Deliveries
  readonly listDeliveries: (
    portfolioId: number,
  ) => Promise<LighthouseApiResult<PortfolioDeliveries>>;
  readonly createDelivery: (
    portfolioId: number,
    payload: LighthouseWritePayload,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly updateDelivery: (
    deliveryId: number,
    payload: LighthouseWritePayload,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly deleteDelivery: (
    deliveryId: number,
  ) => Promise<LighthouseApiResult<undefined>>;
  readonly getDeliveryMetricsHistory: (
    deliveryId: number,
  ) => Promise<LighthouseApiResult<DeliveryMetricsHistory>>;

  // Recurring Blackout Rules
  readonly getRecurringBlackoutRules: () => Promise<
    LighthouseApiResult<readonly RecurringBlackoutRule[]>
  >;
  readonly createRecurringBlackoutRule: (
    payload: LighthouseWritePayload,
  ) => Promise<LighthouseApiResult<RecurringBlackoutRule>>;
  readonly updateRecurringBlackoutRule: (
    id: number,
    payload: LighthouseWritePayload,
  ) => Promise<LighthouseApiResult<RecurringBlackoutRule>>;
  readonly deleteRecurringBlackoutRule: (
    id: number,
  ) => Promise<LighthouseApiResult<undefined>>;

  // Forecasts
  readonly runManualForecast: (
    teamId: number,
    payload: ManualForecastInput,
  ) => Promise<LighthouseApiResult<unknown>>;
  readonly runBacktest: (
    teamId: number,
    payload: BacktestInput,
  ) => Promise<LighthouseApiResult<unknown>>;

  // Usage data: anonymous calls, never carrying the API key or a bearer token
  readonly getUsageDataState: (
    options?: UsageDataCallOptions,
  ) => Promise<LighthouseApiResult<UsageDataState>>;
  /** Records a yes; the value is the consent token Lighthouse minted for it. */
  readonly grantUsageData: (
    options?: UsageDataCallOptions,
  ) => Promise<LighthouseApiResult<string>>;
  readonly revokeUsageData: (
    options: UsageDataCallOptions & { readonly token: string },
  ) => Promise<LighthouseApiResult<undefined>>;
  readonly handInUsageData: (
    batch: UsageDataBatch,
    options: UsageDataCallOptions & { readonly token: string },
  ) => Promise<LighthouseApiResult<undefined>>;
};

export type UsageDataCallOptions = {
  readonly token?: string;
  readonly signal?: AbortSignal;
};

export type LighthouseClientDependencies = {
  readonly fetch?: (
    url: string,
    init?: RequestInit,
  ) => Promise<ConnectivityFetchResponse>;
};

const getAuthHeaders = (
  auth: LighthouseClientAuth | undefined,
): Record<string, string> => {
  if (auth === undefined || auth.kind === "none") {
    return {};
  }

  if (auth.kind === "api-key") {
    return {
      [auth.headerName ?? "X-Api-Key"]: auth.value,
    };
  }

  return {
    Authorization: `Bearer ${auth.token}`,
  };
};

type RequestOptions = {
  readonly method?: "GET" | "POST" | "PUT" | "DELETE";
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
  readonly signal?: AbortSignal;
};

const getRequestInit = (
  auth: LighthouseClientAuth | undefined,
  requestOptions?: RequestOptions,
): RequestInit => {
  const authHeaders = {
    ...getAuthHeaders(auth),
    ...requestOptions?.headers,
  };
  const hasBody = requestOptions?.body !== undefined;
  const headers = hasBody
    ? {
        ...authHeaders,
        "content-type": "application/json",
      }
    : authHeaders;

  return {
    method: requestOptions?.method,
    headers,
    body: hasBody ? JSON.stringify(requestOptions.body) : undefined,
    signal: requestOptions?.signal,
  };
};

const getFetchDependency = (
  dependencies: LighthouseClientDependencies,
): ConnectivityDependencies["fetch"] => {
  if (dependencies.fetch !== undefined) {
    return dependencies.fetch;
  }

  return async (url: string, init?: RequestInit) => {
    const response = await fetch(url, init);
    return response;
  };
};

const getErrorResult = <TValue>(
  error: LighthouseApiError,
): LighthouseApiResult<TValue> => ({
  ok: false,
  error,
});

const getErrorFromConnectivityResult = (
  result: ConnectivityFailure,
): LighthouseApiError => ({
  category: result.category,
  reason: result.reason,
  statusCode: result.statusCode,
});

type ApiBaseUrlLookup = (
  configuration: LighthouseClientConfiguration,
  fetchDependency: NonNullable<LighthouseClientDependencies["fetch"]>,
  signal: AbortSignal | undefined,
) => Promise<
  | { readonly ok: true; readonly apiBaseUrl: string }
  | { readonly ok: false; readonly error: LighthouseApiError }
>;

const apiBaseUrlAfterAProbe: ApiBaseUrlLookup = async (
  configuration,
  fetchDependency,
  signal,
) => {
  const connectivityResult = await validateLighthouseConnectivity(
    configuration.connection,
    { fetch: fetchDependency },
    getRequestInit(configuration.auth, { method: "GET", signal }),
  );
  return connectivityResult.category === "success"
    ? { ok: true, apiBaseUrl: connectivityResult.endpoint.apiBaseUrl }
    : { ok: false, error: getErrorFromConnectivityResult(connectivityResult) };
};

// Usage data must not cost Lighthouse a single request beyond its own: the call itself tells whether
// Lighthouse is there, so the version probe every other call makes first is left out.
const apiBaseUrlWithoutAProbe: ApiBaseUrlLookup = async (configuration) => {
  const resolved = await resolveConnectionEndpoint(configuration.connection);
  return resolved.isValid
    ? { ok: true, apiBaseUrl: resolved.endpoint.apiBaseUrl }
    : { ok: false, error: getErrorFromConnectivityResult(resolved.result) };
};

const toApiError = (
  statusCode: number,
  reason: string,
): LighthouseApiError => ({
  category: getFailureCategoryForStatus(statusCode),
  reason,
  statusCode,
});

const CONCURRENCY_CONFLICT_STATUS = 409;

const CONCURRENCY_CONFLICT_GUIDANCE =
  "This edit conflicts because the item was changed by someone else. Re-fetch the current settings to obtain the latest concurrency token, then re-apply your change.";

const getProblemDetailsMessage = (body: unknown): string | undefined => {
  if (!isObjectRecord(body)) {
    return undefined;
  }

  for (const key of ["detail", "title", "message"]) {
    const value = body[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }

  return undefined;
};

const getResponseBody = async (
  response: ConnectivityFetchResponse,
): Promise<unknown> => {
  try {
    if (response.json !== undefined) {
      return await response.json();
    }

    return JSON.parse(await response.text());
  } catch {
    return undefined;
  }
};

const toConcurrencyConflictError = (
  serverMessage: string | undefined,
): LighthouseApiError => ({
  category: "concurrency-conflict",
  reason:
    serverMessage === undefined
      ? CONCURRENCY_CONFLICT_GUIDANCE
      : `${serverMessage} ${CONCURRENCY_CONFLICT_GUIDANCE}`,
  statusCode: CONCURRENCY_CONFLICT_STATUS,
});

const getProblemString = (body: unknown, key: string): string | undefined => {
  if (!isObjectRecord(body)) {
    return undefined;
  }
  const value = body[key];
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
};

const withProblem = (
  error: LighthouseApiError,
  body: unknown,
): LighthouseApiError => {
  const problemCode = getProblemString(body, "code");
  const problemTitle = getProblemString(body, "title");
  return {
    ...error,
    ...(problemCode === undefined ? {} : { problemCode }),
    ...(problemTitle === undefined ? {} : { problemTitle }),
  };
};

const getServerRefusalReason = (body: unknown): string | undefined =>
  getProblemString(body, "detail") ?? getProblemString(body, "title");

const toResponseError = async (
  response: ConnectivityFetchResponse,
): Promise<LighthouseApiError> => {
  const body = await getResponseBody(response);
  const problemCode = getProblemString(body, "code");
  const isRace =
    response.status === CONCURRENCY_CONFLICT_STATUS &&
    (problemCode === undefined || problemCode === "concurrency-conflict");
  if (isRace) {
    return withProblem(
      toConcurrencyConflictError(getProblemDetailsMessage(body)),
      body,
    );
  }

  return withProblem(
    toApiError(
      response.status,
      getServerRefusalReason(body) ??
        `Request failed with status ${response.status}.`,
    ),
    body,
  );
};

const requestText = async (
  configuration: LighthouseClientConfiguration,
  dependencies: LighthouseClientDependencies,
  route: string,
): Promise<LighthouseApiResult<string>> => {
  const fetchDependency = getFetchDependency(dependencies);
  const connectivityResult = await validateLighthouseConnectivity(
    configuration.connection,
    {
      fetch: fetchDependency,
    },
    getRequestInit(configuration.auth),
  );

  if (connectivityResult.category !== "success") {
    return getErrorResult(getErrorFromConnectivityResult(connectivityResult));
  }

  try {
    const response = await fetchDependency(
      `${connectivityResult.endpoint.apiBaseUrl}${route}`,
      getRequestInit(configuration.auth),
    );
    if (!response.ok) {
      return getErrorResult(await toResponseError(response));
    }

    return {
      ok: true,
      value: (await response.text()).trim(),
    };
  } catch (error: unknown) {
    const reason =
      error instanceof Error ? error.message : "Request execution failed.";

    return getErrorResult({
      category: "unreachable",
      reason,
    });
  }
};

const requestJson = async <TValue>(
  configuration: LighthouseClientConfiguration,
  dependencies: LighthouseClientDependencies,
  route: string,
  requestOptions?: RequestOptions,
  lookUpApiBaseUrl: ApiBaseUrlLookup = apiBaseUrlAfterAProbe,
): Promise<LighthouseApiResult<TValue>> => {
  const fetchDependency = getFetchDependency(dependencies);
  const apiBase = await lookUpApiBaseUrl(
    configuration,
    fetchDependency,
    requestOptions?.signal,
  );

  if (!apiBase.ok) {
    return getErrorResult(apiBase.error);
  }

  try {
    const response = await fetchDependency(
      `${apiBase.apiBaseUrl}${route}`,
      getRequestInit(configuration.auth, requestOptions),
    );
    if (!response.ok) {
      return getErrorResult(await toResponseError(response));
    }

    if (response.json === undefined) {
      return {
        ok: true,
        value: JSON.parse(await response.text()) as TValue,
      };
    }

    const value = (await response.json()) as TValue;

    return {
      ok: true,
      value,
    };
  } catch (error: unknown) {
    const reason =
      error instanceof Error ? error.message : "Request execution failed.";

    return getErrorResult({
      category: "unreachable",
      reason,
    });
  }
};

const requestNoContent = async (
  configuration: LighthouseClientConfiguration,
  dependencies: LighthouseClientDependencies,
  route: string,
  requestOptions: RequestOptions & {
    readonly method: "POST" | "DELETE";
  },
  lookUpApiBaseUrl: ApiBaseUrlLookup = apiBaseUrlAfterAProbe,
): Promise<LighthouseApiResult<undefined>> => {
  const fetchDependency = getFetchDependency(dependencies);
  const apiBase = await lookUpApiBaseUrl(
    configuration,
    fetchDependency,
    requestOptions.signal,
  );

  if (!apiBase.ok) {
    return getErrorResult(apiBase.error);
  }

  try {
    const response = await fetchDependency(
      `${apiBase.apiBaseUrl}${route}`,
      getRequestInit(configuration.auth, requestOptions),
    );
    if (!response.ok) {
      return getErrorResult(await toResponseError(response));
    }

    return {
      ok: true,
      value: undefined,
    };
  } catch (error: unknown) {
    const reason =
      error instanceof Error ? error.message : "Request execution failed.";

    return getErrorResult({
      category: "unreachable",
      reason,
    });
  }
};

const getResolvedMetricsDateRange = (
  range?: MetricsDateRange,
): MetricsDateRange => range ?? getDefaultMetricsDateRange();

const getMetricsDateRangeQuery = (range: MetricsDateRange): string =>
  `startDate=${encodeURIComponent(range.startDate)}&endDate=${encodeURIComponent(range.endDate)}`;

const getMetricsAsOfDateQuery = (asOfDate: string): string =>
  `asOfDate=${encodeURIComponent(asOfDate)}`;

const getItemIdsQuerySuffix = (itemIds?: readonly number[]): string =>
  itemIds && itemIds.length > 0
    ? itemIds.map((id) => `&itemIds=${encodeURIComponent(id)}`).join("")
    : "";

const getViewQuerySuffix = (view?: ThroughputFilterView): string =>
  view === "filtered" ? "&view=filtered" : "";

const getDefinitionIdQuerySuffix = (definitionId?: number): string =>
  definitionId !== undefined
    ? `&definitionId=${encodeURIComponent(definitionId)}`
    : "";

/**
 * `metricType` defaults server-side to CycleTime, and `horizon` only applies to
 * CycleTime — Work Item Age is always "as of today", so the server ignores a
 * horizon sent with it. Both are omitted rather than defaulted here, so an
 * unspecified call keeps the server's own default.
 */
const getPercentilesOverTimeQuerySuffix = (
  metricType?: PercentilesOverTimeMetricType,
  horizon?: number,
): string => {
  const metricTypePart =
    metricType === undefined
      ? ""
      : `&metricType=${encodeURIComponent(metricType)}`;
  const horizonPart =
    horizon === undefined ? "" : `&horizon=${encodeURIComponent(horizon)}`;
  return `${metricTypePart}${horizonPart}`;
};

/** Omitted rather than defaulted, so the server's own default (Throughput) stands. */
const getProcessBehaviorTypeQuerySuffix = (
  metricType?: ProcessBehaviorMetricType,
): string =>
  metricType === undefined ? "" : `&type=${encodeURIComponent(metricType)}`;

type WipItemDto = {
  readonly id: number;
  readonly name: string;
  readonly referenceId: string;
  readonly startedDate: string | null | undefined;
};

type WipRunChartData = {
  readonly workItemsPerUnitOfTime: Record<string, WipItemDto[]>;
};

const addUtcDays = (dateStr: string, days: number): string => {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split("T")[0];
};

const computeItemAge = (dayDate: string, startedDate: string): number => {
  const day = Date.parse(`${dayDate}T00:00:00Z`);
  const startedDateOnly = startedDate.substring(0, 10); // "YYYY-MM-DD" — normalise to midnight UTC, matching backend .Date
  const started = Date.parse(`${startedDateOnly}T00:00:00Z`);
  const diffDays = Math.floor((day - started) / 86400000);
  return Math.max(1, diffDays + 1);
};

const deriveWorkItemAgeOverTime = (
  startDate: string,
  endDate: string,
  wipData: WipRunChartData,
): WorkItemAgeOverTimeResult => {
  const daily: DailyWorkItemAge[] = Object.entries(
    wipData.workItemsPerUnitOfTime,
  ).map(([dayIndexStr, items]) => {
    const dayIndex = Number.parseInt(dayIndexStr, 10);
    const date = addUtcDays(startDate, dayIndex);
    const ageItems: WorkItemAgeEntry[] = items
      .filter(
        (item): item is WipItemDto & { readonly startedDate: string } =>
          item.startedDate != null && item.startedDate.length > 0,
      )
      .map((item) => ({
        id: item.id,
        name: item.name,
        referenceId: item.referenceId,
        age: computeItemAge(date, item.startedDate),
      }));
    return { date, items: ageItems };
  });
  daily.sort((a, b) => a.date.localeCompare(b.date));
  return { startDate, endDate, daily };
};

const deriveTotalWorkItemAgeOverTime = (
  startDate: string,
  endDate: string,
  wipData: WipRunChartData,
): TotalWorkItemAgeOverTimeResult => {
  const daily: DailyTotalWorkItemAge[] = Object.entries(
    wipData.workItemsPerUnitOfTime,
  ).map(([dayIndexStr, items]) => {
    const dayIndex = Number.parseInt(dayIndexStr, 10);
    const date = addUtcDays(startDate, dayIndex);
    const activeItems = items.filter(
      (item): item is WipItemDto & { readonly startedDate: string } =>
        item.startedDate != null && item.startedDate.length > 0,
    );
    const totalAge = activeItems.reduce(
      (sum, item) => sum + computeItemAge(date, item.startedDate),
      0,
    );
    return { date, totalAge, itemCount: activeItems.length };
  });
  daily.sort((a, b) => a.date.localeCompare(b.date));
  return { startDate, endDate, daily };
};

/**
 * Server-version gating for endpoints that did not exist in older Lighthouse
 * releases. At development time the NEXT release number is unknown, so each
 * feature records the LAST released version that did NOT have it; the server
 * must report a version STRICTLY NEWER than that baseline for the feature to be
 * callable. Update the baseline to the current latest release whenever a new
 * server-dependent feature is wrapped.
 */
export const FEATURE_REQUIRES_SERVER_NEWER_THAN = {
  cumulativeStateTime: "v26.5.24.10",
  recurringBlackoutRules: "v26.5.29.5",
  workItemAgePercentiles: "v26.6.7.1",
  mcpOAuthPassThrough: "v26.6.16.14",
  blockedCountHistory: "v26.7.3.1",
  percentilesOverTime: "v26.7.11.4",
  processBehaviorOverTime: "v26.7.11.4",
  // The endpoint landed in v26.6.7.1. The per-epic size fields came much later and are optional on
  // the wire, so a server between the two answers fine — it just reports no sizes.
  deliveryMetricsHistory: "v26.5.29.5",
  // That release already answers on the same route, without a date range, but leaves out how many of
  // the finished Work Items went on to miss, the number each risk is explained with.
  sleRisk: "v26.9.19.10",
  teamRefinement: "v26.10.3.6",
  refinementVotes: "v26.10.3.6",
  // Which Work Items are stale rides on the WIP read as two extra fields. Nothing refuses on this entry: an
  // older server answers the read without them, and the clients say it does not tell which are stale.
  staleness: "v26.10.16.6",
  reports: "v26.10.10.1",
} as const;

type GatedFeature = keyof typeof FEATURE_REQUIRES_SERVER_NEWER_THAN;

/**
 * Parses a Lighthouse version string ("v26.5.24.10", "26.5.24") into numeric
 * segments, or null when it is not plain dotted-numeric (e.g. "DEV"/local
 * builds) — in which case the caller must not block.
 */
const parseServerVersion = (raw: string): readonly number[] | null => {
  const trimmed = raw.trim().replace(/^v/iu, "");
  if (trimmed.length === 0) {
    return null;
  }
  const segments = trimmed.split(".");
  const parsed: number[] = [];
  for (const segment of segments) {
    if (!/^\d+$/u.test(segment)) {
      return null;
    }
    parsed.push(Number(segment));
  }
  return parsed.length > 0 ? parsed : null;
};

/**
 * Returns true when `candidate` is strictly newer than `baseline`, false when
 * it is equal-or-older, and null when either string is unparseable (treat as
 * "unknown — do not block").
 */
export const isServerVersionNewerThan = (
  candidate: string,
  baseline: string,
): boolean | null => {
  const left = parseServerVersion(candidate);
  const right = parseServerVersion(baseline);
  if (left === null || right === null) {
    return null;
  }
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const l = left[index] ?? 0;
    const r = right[index] ?? 0;
    if (l !== r) {
      return l > r;
    }
  }
  return false;
};

/** The header a client sends its voter key in, so Lighthouse can tell its votes from anyone else's. */
export const VOTER_KEY_HEADER = "X-Lighthouse-Voter-Key";

const voterKeyHeaders = (
  voterKey: string | undefined,
): Readonly<Record<string, string>> =>
  voterKey === undefined ? {} : { [VOTER_KEY_HEADER]: voterKey };

const refinementWorkItemRoute = (teamId: number, workItem: string): string =>
  `/v1/teams/${teamId}/refinement/work-items/${encodeURIComponent(workItem)}`;

export const createLighthouseClient = (
  configuration: LighthouseClientConfiguration,
  dependencies: LighthouseClientDependencies = {},
): LighthouseClient => {
  let cachedServerVersion: string | null | undefined;

  const getCachedServerVersion = async (): Promise<string | null> => {
    if (cachedServerVersion === undefined) {
      const result = await requestText(
        configuration,
        dependencies,
        "/v1/version/current",
      );
      cachedServerVersion = result.ok ? result.value : null;
    }
    return cachedServerVersion;
  };

  const ensureServerSupports = async (
    feature: GatedFeature,
  ): Promise<{
    readonly ok: false;
    readonly error: LighthouseApiError;
  } | null> => {
    const version = await getCachedServerVersion();
    if (version === null) {
      return null;
    }
    const baseline = FEATURE_REQUIRES_SERVER_NEWER_THAN[feature];
    const newer = isServerVersionNewerThan(version, baseline);
    if (newer === null || newer) {
      return null;
    }
    return {
      ok: false,
      error: {
        category: "misconfigured",
        reason: `This Lighthouse server (${version}) does not support "${feature}" — it requires a version newer than ${baseline}. Upgrade Lighthouse to use this client feature.`,
      },
    };
  };

  const readReports = async (
    route: string,
  ): Promise<LighthouseApiResult<unknown>> =>
    (await ensureServerSupports("reports")) ??
    requestJson<unknown>(configuration, dependencies, route, { method: "GET" });

  return {
    checkConnectivity: async () => {
      const fetchDependency = getFetchDependency(dependencies);

      return validateLighthouseConnectivity(
        configuration.connection,
        {
          fetch: fetchDependency,
        },
        getRequestInit(configuration.auth),
      );
    },
    getVersion: async () =>
      requestText(configuration, dependencies, "/v1/version/current"),
    listWorkTrackingConnections: async () =>
      requestJson<readonly unknown[]>(
        configuration,
        dependencies,
        "/v1/worktrackingsystemconnections",
        {
          method: "GET",
        },
      ),
    getWorkTrackingConnection: async (connectionId: number) =>
      requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/worktrackingsystemconnections/${connectionId}`,
        {
          method: "GET",
        },
      ),
    createWorkTrackingConnection: async (payload: LighthouseWritePayload) =>
      requestJson<unknown>(
        configuration,
        dependencies,
        "/v1/worktrackingsystemconnections",
        {
          method: "POST",
          body: payload,
        },
      ),
    updateWorkTrackingConnection: async (
      connectionId: number,
      payload: LighthouseWritePayload,
    ) =>
      requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/worktrackingsystemconnections/${connectionId}`,
        {
          method: "PUT",
          body: payload,
        },
      ),
    deleteWorkTrackingConnection: async (connectionId: number) =>
      requestNoContent(
        configuration,
        dependencies,
        `/v1/worktrackingsystemconnections/${connectionId}`,
        {
          method: "DELETE",
        },
      ),
    listTeams: async () =>
      requestJson<readonly unknown[]>(
        configuration,
        dependencies,
        "/v1/teams",
        {
          method: "GET",
        },
      ),
    getTeam: async (teamId: number) =>
      requestJson<unknown>(configuration, dependencies, `/v1/teams/${teamId}`, {
        method: "GET",
      }),
    getTeamSettings: async (teamId: number) =>
      requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/settings`,
        { method: "GET" },
      ),
    createTeam: async (payload: LighthouseWritePayload) =>
      requestJson<unknown>(configuration, dependencies, "/v1/teams", {
        method: "POST",
        body: payload,
      }),
    updateTeam: async (teamId: number, payload: LighthouseWritePayload) =>
      requestJson<unknown>(configuration, dependencies, `/v1/teams/${teamId}`, {
        method: "PUT",
        body: payload,
      }),
    deleteTeam: async (teamId: number) =>
      requestNoContent(configuration, dependencies, `/v1/teams/${teamId}`, {
        method: "DELETE",
      }),
    refreshTeam: async (teamId: number) =>
      requestNoContent(configuration, dependencies, `/v1/teams/${teamId}`, {
        method: "POST",
      }),
    getTeamRefinement: async (
      teamId: number,
      options?: RefinementReadOptions,
    ) => {
      const unsupported = await ensureServerSupports("teamRefinement");
      if (unsupported) {
        return unsupported;
      }
      return requestJson<TeamRefinement>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/refinement`,
        { method: "GET", headers: voterKeyHeaders(options?.voterKey) },
      );
    },
    castRefinementVote: async (
      teamId: number,
      workItem: string,
      { voterKey, ...vote }: RefinementVoteInput,
    ) => {
      const unsupported = await ensureServerSupports("refinementVotes");
      if (unsupported) {
        return unsupported;
      }
      return requestJson<VotedRow>(
        configuration,
        dependencies,
        `${refinementWorkItemRoute(teamId, workItem)}/votes`,
        { method: "POST", body: vote, headers: voterKeyHeaders(voterKey) },
      );
    },
    addRefinementComment: async (
      teamId: number,
      workItem: string,
      { voterKey, ...comment }: RefinementCommentInput,
    ) => {
      const unsupported = await ensureServerSupports("refinementVotes");
      if (unsupported) {
        return unsupported;
      }
      return requestJson<VotedRow>(
        configuration,
        dependencies,
        `${refinementWorkItemRoute(teamId, workItem)}/comments`,
        { method: "POST", body: comment, headers: voterKeyHeaders(voterKey) },
      );
    },
    takeBackRefinementVote: async (
      teamId: number,
      workItem: string,
      { channel, voterKey, answer }: RefinementTakeBackInput,
    ) => {
      const unsupported = await ensureServerSupports("refinementVotes");
      if (unsupported) {
        return unsupported;
      }
      const query = new URLSearchParams({
        channel,
        ...(answer === undefined ? {} : { answer }),
      });
      return requestJson<VotedRow>(
        configuration,
        dependencies,
        `${refinementWorkItemRoute(teamId, workItem)}/votes/mine?${query}`,
        { method: "DELETE", headers: voterKeyHeaders(voterKey) },
      );
    },
    getRefinementLog: async (
      teamId: number,
      workItem: string,
      options?: RefinementReadOptions,
    ) => {
      const unsupported = await ensureServerSupports("refinementVotes");
      if (unsupported) {
        return unsupported;
      }
      return requestJson<SizingLog>(
        configuration,
        dependencies,
        `${refinementWorkItemRoute(teamId, workItem)}/log`,
        { method: "GET", headers: voterKeyHeaders(options?.voterKey) },
      );
    },
    getTeamReports: async (teamId: number) =>
      readReports(`/v1/teams/${teamId}/reports`),
    getTeamReport: async (teamId: number, reportId: number) =>
      readReports(`/v1/teams/${teamId}/reports/${reportId}`),
    getAllReports: async () => readReports("/v1/reports"),
    getPortfolioReports: async (portfolioId: number) =>
      readReports(`/v1/portfolios/${portfolioId}/reports`),
    getPortfolioReport: async (portfolioId: number, reportId: number) =>
      readReports(`/v1/portfolios/${portfolioId}/reports/${reportId}`),
    getTerminology: async () =>
      requestJson<readonly TerminologyEntry[]>(
        configuration,
        dependencies,
        "/v1/terminology/all",
        { method: "GET" },
      ),
    listPortfolios: async () =>
      requestJson<readonly unknown[]>(
        configuration,
        dependencies,
        "/v1/portfolios",
        {
          method: "GET",
        },
      ),
    getPortfolio: async (portfolioId: number) =>
      requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}`,
        {
          method: "GET",
        },
      ),
    createPortfolio: async (payload: LighthouseWritePayload) =>
      requestJson<unknown>(configuration, dependencies, "/v1/portfolios", {
        method: "POST",
        body: payload,
      }),
    updatePortfolio: async (
      portfolioId: number,
      payload: LighthouseWritePayload,
    ) =>
      requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}`,
        {
          method: "PUT",
          body: payload,
        },
      ),
    deletePortfolio: async (portfolioId: number) =>
      requestNoContent(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}`,
        {
          method: "DELETE",
        },
      ),
    refreshPortfolio: async (portfolioId: number) =>
      requestNoContent(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/refresh`,
        {
          method: "POST",
        },
      ),
    getTeamThroughput: async (
      teamId: number,
      range?: MetricsDateRange,
      view?: ThroughputFilterView,
    ) => {
      const r = getResolvedMetricsDateRange(range);
      return requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/throughput?${getMetricsDateRangeQuery(r)}${getViewQuerySuffix(view)}`,
        { method: "GET" },
      );
    },
    getTeamArrivals: async (teamId: number, range?: MetricsDateRange) => {
      const r = getResolvedMetricsDateRange(range);
      return requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/arrivals?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
    },
    getTeamWipOverTime: async (teamId: number, range?: MetricsDateRange) => {
      const r = getResolvedMetricsDateRange(range);
      return requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/wipOverTime?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
    },
    getTeamWip: async (teamId: number, asOfDate: string) =>
      requestJson<readonly unknown[]>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/wip?${getMetricsAsOfDateQuery(asOfDate)}`,
        { method: "GET" },
      ),
    getTeamCycleTimePercentiles: async (
      teamId: number,
      range?: MetricsDateRange,
      definitionId?: number,
    ) => {
      const r = getResolvedMetricsDateRange(range);
      return requestJson<readonly unknown[]>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/cycleTimePercentiles?${getMetricsDateRangeQuery(r)}${getDefinitionIdQuerySuffix(definitionId)}`,
        { method: "GET" },
      );
    },
    getTeamWorkItemAgePercentiles: async (
      teamId: number,
      range?: MetricsDateRange,
    ) => {
      const unsupported = await ensureServerSupports("workItemAgePercentiles");
      if (unsupported) {
        return unsupported;
      }
      const r = getResolvedMetricsDateRange(range);
      return requestJson<readonly unknown[]>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/workItemAgePercentiles?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
    },
    getTeamCycleTimeData: async (teamId: number, range?: MetricsDateRange) => {
      const r = getResolvedMetricsDateRange(range);
      return requestJson<readonly unknown[]>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/cycleTimeData?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
    },
    getTeamPredictabilityScore: async (
      teamId: number,
      range?: MetricsDateRange,
      view?: ThroughputFilterView,
    ) => {
      const r = getResolvedMetricsDateRange(range);
      return requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/multiitemforecastpredictabilityscore?${getMetricsDateRangeQuery(r)}${getViewQuerySuffix(view)}`,
        { method: "GET" },
      );
    },
    getTeamTotalWorkItemAge: async (teamId: number, asOfDate: string) =>
      requestJson<number>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/totalWorkItemAge?${getMetricsAsOfDateQuery(asOfDate)}`,
        { method: "GET" },
      ),
    getTeamTotalWorkItemAgeInfo: async (
      teamId: number,
      range?: MetricsDateRange,
    ) => {
      const r = getResolvedMetricsDateRange(range);
      return requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/totalWorkItemAgeInfo?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
    },
    getTeamWorkItemAgeOverTime: async (
      teamId: number,
      range?: MetricsDateRange,
    ) => {
      const r = getResolvedMetricsDateRange(range);
      const wipResult = await requestJson<WipRunChartData>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/wipOverTime?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
      if (!wipResult.ok) {
        return wipResult;
      }
      return {
        ok: true as const,
        value: deriveWorkItemAgeOverTime(
          r.startDate,
          r.endDate,
          wipResult.value,
        ),
      };
    },
    getTeamTotalWorkItemAgeOverTime: async (
      teamId: number,
      range?: MetricsDateRange,
    ) => {
      const r = getResolvedMetricsDateRange(range);
      const wipResult = await requestJson<WipRunChartData>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/wipOverTime?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
      if (!wipResult.ok) {
        return wipResult;
      }
      return {
        ok: true as const,
        value: deriveTotalWorkItemAgeOverTime(
          r.startDate,
          r.endDate,
          wipResult.value,
        ),
      };
    },
    getPortfolioThroughput: async (
      portfolioId: number,
      range?: MetricsDateRange,
    ) => {
      const r = getResolvedMetricsDateRange(range);
      return requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/throughput?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
    },
    getPortfolioCycleTimePercentiles: async (
      portfolioId: number,
      range?: MetricsDateRange,
      definitionId?: number,
    ) => {
      const r = getResolvedMetricsDateRange(range);
      return requestJson<readonly unknown[]>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/cycleTimePercentiles?${getMetricsDateRangeQuery(r)}${getDefinitionIdQuerySuffix(definitionId)}`,
        { method: "GET" },
      );
    },
    getPortfolioWorkItemAgePercentiles: async (
      portfolioId: number,
      range?: MetricsDateRange,
    ) => {
      const unsupported = await ensureServerSupports("workItemAgePercentiles");
      if (unsupported) {
        return unsupported;
      }
      const r = getResolvedMetricsDateRange(range);
      return requestJson<readonly unknown[]>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/workItemAgePercentiles?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
    },
    getPortfolioArrivals: async (
      portfolioId: number,
      range?: MetricsDateRange,
    ) => {
      const r = getResolvedMetricsDateRange(range);
      return requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/arrivals?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
    },
    getPortfolioWipOverTime: async (
      portfolioId: number,
      range?: MetricsDateRange,
    ) => {
      const r = getResolvedMetricsDateRange(range);
      return requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/wipOverTime?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
    },
    getPortfolioWip: async (portfolioId: number, asOfDate: string) =>
      requestJson<readonly unknown[]>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/wip?${getMetricsAsOfDateQuery(asOfDate)}`,
        { method: "GET" },
      ),
    getPortfolioCycleTimeData: async (
      portfolioId: number,
      range?: MetricsDateRange,
    ) => {
      const r = getResolvedMetricsDateRange(range);
      return requestJson<readonly unknown[]>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/cycleTimeData?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
    },
    getPortfolioPredictabilityScore: async (
      portfolioId: number,
      range?: MetricsDateRange,
    ) => {
      const r = getResolvedMetricsDateRange(range);
      return requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/multiitemforecastpredictabilityscore?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
    },
    getPortfolioTotalWorkItemAge: async (
      portfolioId: number,
      asOfDate: string,
    ) =>
      requestJson<number>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/totalWorkItemAge?${getMetricsAsOfDateQuery(asOfDate)}`,
        { method: "GET" },
      ),
    getPortfolioTotalWorkItemAgeInfo: async (
      portfolioId: number,
      range?: MetricsDateRange,
    ) => {
      const r = getResolvedMetricsDateRange(range);
      return requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/totalWorkItemAgeInfo?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
    },
    getPortfolioWorkItemAgeOverTime: async (
      portfolioId: number,
      range?: MetricsDateRange,
    ) => {
      const r = getResolvedMetricsDateRange(range);
      const wipResult = await requestJson<WipRunChartData>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/wipOverTime?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
      if (!wipResult.ok) {
        return wipResult;
      }
      return {
        ok: true as const,
        value: deriveWorkItemAgeOverTime(
          r.startDate,
          r.endDate,
          wipResult.value,
        ),
      };
    },
    getPortfolioTotalWorkItemAgeOverTime: async (
      portfolioId: number,
      range?: MetricsDateRange,
    ) => {
      const r = getResolvedMetricsDateRange(range);
      const wipResult = await requestJson<WipRunChartData>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/wipOverTime?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
      if (!wipResult.ok) {
        return wipResult;
      }
      return {
        ok: true as const,
        value: deriveTotalWorkItemAgeOverTime(
          r.startDate,
          r.endDate,
          wipResult.value,
        ),
      };
    },
    getTeamBlockedCountHistory: async (
      teamId: number,
      range?: MetricsDateRange,
    ) => {
      const unsupported = await ensureServerSupports("blockedCountHistory");
      if (unsupported) {
        return unsupported;
      }
      const r = getResolvedMetricsDateRange(range);
      return requestJson<readonly BlockedCountSnapshot[]>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/blockedCountHistory?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
    },
    getPortfolioBlockedCountHistory: async (
      portfolioId: number,
      range?: MetricsDateRange,
    ) => {
      const unsupported = await ensureServerSupports("blockedCountHistory");
      if (unsupported) {
        return unsupported;
      }
      const r = getResolvedMetricsDateRange(range);
      return requestJson<readonly BlockedCountSnapshot[]>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/blockedCountHistory?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
    },
    getTeamPercentilesOverTime: async (
      teamId: number,
      range?: MetricsDateRange,
      metricType?: PercentilesOverTimeMetricType,
      horizon?: number,
    ) => {
      const unsupported = await ensureServerSupports("percentilesOverTime");
      if (unsupported) {
        return unsupported;
      }
      const r = getResolvedMetricsDateRange(range);
      return requestJson<readonly PercentilesOverTimeSnapshot[]>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/percentiles-over-time?${getMetricsDateRangeQuery(r)}${getPercentilesOverTimeQuerySuffix(metricType, horizon)}`,
        { method: "GET" },
      );
    },
    getPortfolioPercentilesOverTime: async (
      portfolioId: number,
      range?: MetricsDateRange,
      metricType?: PercentilesOverTimeMetricType,
      horizon?: number,
    ) => {
      const unsupported = await ensureServerSupports("percentilesOverTime");
      if (unsupported) {
        return unsupported;
      }
      const r = getResolvedMetricsDateRange(range);
      return requestJson<readonly PercentilesOverTimeSnapshot[]>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/percentiles-over-time?${getMetricsDateRangeQuery(r)}${getPercentilesOverTimeQuerySuffix(metricType, horizon)}`,
        { method: "GET" },
      );
    },
    getTeamProcessBehaviorOverTime: async (
      teamId: number,
      range?: MetricsDateRange,
      metricType?: ProcessBehaviorMetricType,
    ) => {
      const unsupported = await ensureServerSupports("processBehaviorOverTime");
      if (unsupported) {
        return unsupported;
      }
      const r = getResolvedMetricsDateRange(range);
      return requestJson<readonly ProcessBehaviorSnapshot[]>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/process-behavior-over-time?${getMetricsDateRangeQuery(r)}${getProcessBehaviorTypeQuerySuffix(metricType)}`,
        { method: "GET" },
      );
    },
    getPortfolioProcessBehaviorOverTime: async (
      portfolioId: number,
      range?: MetricsDateRange,
      metricType?: ProcessBehaviorMetricType,
    ) => {
      const unsupported = await ensureServerSupports("processBehaviorOverTime");
      if (unsupported) {
        return unsupported;
      }
      const r = getResolvedMetricsDateRange(range);
      return requestJson<readonly ProcessBehaviorSnapshot[]>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/process-behavior-over-time?${getMetricsDateRangeQuery(r)}${getProcessBehaviorTypeQuerySuffix(metricType)}`,
        { method: "GET" },
      );
    },
    getTeamProcessBehaviorChart: (
      teamId: number,
      range: MetricsDateRange | undefined,
      metricType: TeamProcessBehaviorMetricType,
    ) =>
      requestJson<ProcessBehaviorChart>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/${PROCESS_BEHAVIOR_CHART_ROUTES[metricType]}?${getMetricsDateRangeQuery(getResolvedMetricsDateRange(range))}`,
        { method: "GET" },
      ),
    getPortfolioProcessBehaviorChart: (
      portfolioId: number,
      range: MetricsDateRange | undefined,
      metricType: ProcessBehaviorMetricType,
    ) =>
      requestJson<ProcessBehaviorChart>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/${PROCESS_BEHAVIOR_CHART_ROUTES[metricType]}?${getMetricsDateRangeQuery(getResolvedMetricsDateRange(range))}`,
        { method: "GET" },
      ),
    getTeamSleRisk: async (teamId: number) => {
      const unsupported = await ensureServerSupports("sleRisk");
      if (unsupported) {
        return unsupported;
      }
      return requestJson<readonly SleRiskEntry[]>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/sleRisk`,
        { method: "GET" },
      );
    },
    getTeamCumulativeStateTime: async (
      teamId: number,
      range?: MetricsDateRange,
      itemIds?: readonly number[],
    ) => {
      const unsupported = await ensureServerSupports("cumulativeStateTime");
      if (unsupported) {
        return unsupported;
      }
      const r = getResolvedMetricsDateRange(range);
      return requestJson<CumulativeStateTimeResult>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/cumulativeStateTime?${getMetricsDateRangeQuery(r)}${getItemIdsQuerySuffix(itemIds)}`,
        { method: "GET" },
      );
    },
    getTeamCumulativeStateTimeItems: async (
      teamId: number,
      state: string,
      range?: MetricsDateRange,
      itemIds?: readonly number[],
    ) => {
      const unsupported = await ensureServerSupports("cumulativeStateTime");
      if (unsupported) {
        return unsupported;
      }
      const r = getResolvedMetricsDateRange(range);
      return requestJson<CumulativeStateTimeItemsResult>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/cumulativeStateTime/items?state=${encodeURIComponent(state)}&${getMetricsDateRangeQuery(r)}${getItemIdsQuerySuffix(itemIds)}`,
        { method: "GET" },
      );
    },
    getTeamCumulativeStateTimeCandidates: async (
      teamId: number,
      range?: MetricsDateRange,
    ) => {
      const unsupported = await ensureServerSupports("cumulativeStateTime");
      if (unsupported) {
        return unsupported;
      }
      const r = getResolvedMetricsDateRange(range);
      return requestJson<CumulativeStateTimeCandidatesResult>(
        configuration,
        dependencies,
        `/v1/teams/${teamId}/metrics/cumulativeStateTime/candidates?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
    },
    getPortfolioCumulativeStateTime: async (
      portfolioId: number,
      range?: MetricsDateRange,
      itemIds?: readonly number[],
    ) => {
      const unsupported = await ensureServerSupports("cumulativeStateTime");
      if (unsupported) {
        return unsupported;
      }
      const r = getResolvedMetricsDateRange(range);
      return requestJson<CumulativeStateTimeResult>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/cumulativeStateTime?${getMetricsDateRangeQuery(r)}${getItemIdsQuerySuffix(itemIds)}`,
        { method: "GET" },
      );
    },
    getPortfolioCumulativeStateTimeItems: async (
      portfolioId: number,
      state: string,
      range?: MetricsDateRange,
      itemIds?: readonly number[],
    ) => {
      const unsupported = await ensureServerSupports("cumulativeStateTime");
      if (unsupported) {
        return unsupported;
      }
      const r = getResolvedMetricsDateRange(range);
      return requestJson<CumulativeStateTimeItemsResult>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/cumulativeStateTime/items?state=${encodeURIComponent(state)}&${getMetricsDateRangeQuery(r)}${getItemIdsQuerySuffix(itemIds)}`,
        { method: "GET" },
      );
    },
    getPortfolioCumulativeStateTimeCandidates: async (
      portfolioId: number,
      range?: MetricsDateRange,
    ) => {
      const unsupported = await ensureServerSupports("cumulativeStateTime");
      if (unsupported) {
        return unsupported;
      }
      const r = getResolvedMetricsDateRange(range);
      return requestJson<CumulativeStateTimeCandidatesResult>(
        configuration,
        dependencies,
        `/v1/portfolios/${portfolioId}/metrics/cumulativeStateTime/candidates?${getMetricsDateRangeQuery(r)}`,
        { method: "GET" },
      );
    },
    getFeaturesByIds: async (ids: readonly number[]) => {
      const queryString = ids
        .map((id) => `ids=${encodeURIComponent(id)}`)
        .join("&");
      return requestJson<readonly unknown[]>(
        configuration,
        dependencies,
        `/v1/features?${queryString}`,
        { method: "GET" },
      );
    },
    getFeaturesByReferences: async (refs: readonly string[]) => {
      const queryString = refs
        .map((r) => `featureReferences=${encodeURIComponent(r)}`)
        .join("&");
      return requestJson<readonly unknown[]>(
        configuration,
        dependencies,
        `/v1/features/references?${queryString}`,
        { method: "GET" },
      );
    },
    getFeatureWorkItems: async (featureId: number) =>
      requestJson<readonly unknown[]>(
        configuration,
        dependencies,
        `/v1/features/${featureId}/workitems`,
        { method: "GET" },
      ),
    listDeliveries: async (portfolioId: number) => {
      const result = await requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/deliveries/portfolio/${portfolioId}`,
        { method: "GET" },
      );
      if (!result.ok) {
        return result;
      }
      const deliveries = toPortfolioDeliveries(result.value);
      return deliveries === null
        ? getErrorResult({
            category: "unexpected",
            reason: "Lighthouse's list of Deliveries is not readable.",
          })
        : { ok: true, value: deliveries };
    },
    createDelivery: async (
      portfolioId: number,
      payload: LighthouseWritePayload,
    ) =>
      requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/deliveries/portfolio/${portfolioId}`,
        { method: "POST", body: payload },
      ),
    updateDelivery: async (
      deliveryId: number,
      payload: LighthouseWritePayload,
    ) =>
      requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/deliveries/${deliveryId}`,
        { method: "PUT", body: payload },
      ),
    deleteDelivery: async (deliveryId: number) =>
      requestNoContent(
        configuration,
        dependencies,
        `/v1/deliveries/${deliveryId}`,
        { method: "DELETE" },
      ),
    getDeliveryMetricsHistory: async (deliveryId: number) => {
      const unsupported = await ensureServerSupports("deliveryMetricsHistory");
      if (unsupported) {
        return unsupported;
      }
      return requestJson<DeliveryMetricsHistory>(
        configuration,
        dependencies,
        `/v1/deliveries/${deliveryId}/metrics-history`,
        { method: "GET" },
      );
    },
    getRecurringBlackoutRules: async () => {
      const unsupported = await ensureServerSupports("recurringBlackoutRules");
      if (unsupported) {
        return unsupported;
      }
      return requestJson<readonly RecurringBlackoutRule[]>(
        configuration,
        dependencies,
        "/v1/recurring-blackout-rules",
        { method: "GET" },
      );
    },
    createRecurringBlackoutRule: async (payload: LighthouseWritePayload) => {
      const unsupported = await ensureServerSupports("recurringBlackoutRules");
      if (unsupported) {
        return unsupported;
      }
      return requestJson<RecurringBlackoutRule>(
        configuration,
        dependencies,
        "/v1/recurring-blackout-rules",
        { method: "POST", body: payload },
      );
    },
    updateRecurringBlackoutRule: async (
      id: number,
      payload: LighthouseWritePayload,
    ) => {
      const unsupported = await ensureServerSupports("recurringBlackoutRules");
      if (unsupported) {
        return unsupported;
      }
      return requestJson<RecurringBlackoutRule>(
        configuration,
        dependencies,
        `/v1/recurring-blackout-rules/${id}`,
        { method: "PUT", body: payload },
      );
    },
    deleteRecurringBlackoutRule: async (id: number) => {
      const unsupported = await ensureServerSupports("recurringBlackoutRules");
      if (unsupported) {
        return unsupported;
      }
      return requestNoContent(
        configuration,
        dependencies,
        `/v1/recurring-blackout-rules/${id}`,
        { method: "DELETE" },
      );
    },
    runManualForecast: async (teamId: number, payload: ManualForecastInput) =>
      requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/forecast/manual/${teamId}`,
        { method: "POST", body: payload },
      ),
    runBacktest: async (teamId: number, payload: BacktestInput) =>
      requestJson<unknown>(
        configuration,
        dependencies,
        `/v1/forecast/backtest/${teamId}`,
        { method: "POST", body: payload },
      ),
    ...usageDataCalls(configuration, dependencies),
  };
};

const USAGE_DATA_TOKEN_HEADER = "X-Lighthouse-UsageData-Token";

const usageDataRequest = (
  options: UsageDataCallOptions | undefined,
  request: Omit<RequestOptions, "headers" | "signal">,
): RequestOptions => ({
  ...request,
  signal: options?.signal,
  headers:
    options?.token === undefined
      ? {}
      : { [USAGE_DATA_TOKEN_HEADER]: options.token },
});

const usageDataCalls = (
  configuration: LighthouseClientConfiguration,
  dependencies: LighthouseClientDependencies,
): Pick<
  LighthouseClient,
  "getUsageDataState" | "grantUsageData" | "revokeUsageData" | "handInUsageData"
> => {
  // Usage data is never bound to an account, so no credential travels with it.
  const anonymous: LighthouseClientConfiguration = {
    connection: configuration.connection,
  };
  return {
    getUsageDataState: async (options) => {
      const result = await requestJson<unknown>(
        anonymous,
        dependencies,
        "/v1/usagedata/state",
        usageDataRequest(options, { method: "GET" }),
        apiBaseUrlWithoutAProbe,
      );
      if (!result.ok) {
        return result;
      }
      const state = readUsageDataState(result.value);
      return state === null
        ? getErrorResult({
            category: "unexpected",
            reason: "Lighthouse's usage data state is not readable.",
          })
        : { ok: true, value: state };
    },
    grantUsageData: async (options) => {
      const result = await requestJson<unknown>(
        anonymous,
        dependencies,
        "/v1/usagedata/consent",
        usageDataRequest(options, {
          method: "POST",
          body: { decision: "granted" },
        }),
        apiBaseUrlWithoutAProbe,
      );
      if (!result.ok) {
        return result;
      }
      const token = isObjectRecord(result.value)
        ? result.value.token
        : undefined;
      return typeof token === "string" && token.length > 0
        ? { ok: true, value: token }
        : getErrorResult({
            category: "unexpected",
            reason: "Lighthouse answered a grant without a token.",
          });
    },
    revokeUsageData: async (options) =>
      requestNoContent(
        anonymous,
        dependencies,
        "/v1/usagedata/consent",
        { ...usageDataRequest(options, {}), method: "DELETE" },
        apiBaseUrlWithoutAProbe,
      ),
    handInUsageData: async (batch, options) =>
      requestNoContent(
        anonymous,
        dependencies,
        "/v1/usagedata/events",
        { ...usageDataRequest(options, { body: batch }), method: "POST" },
        apiBaseUrlWithoutAProbe,
      ),
  };
};

export * from "./answerWording";
export * from "./calendarDates";
export * from "./deliveryWording";
export * from "./featureWording";
export * from "./forecastDisplayRules";
export * from "./forecastPercentileText";
export * from "./forecastWording";
export * from "./housekeepingWording";
export * from "./metricsWording";
export * from "./ownerWording";
export { isProcessBehaviorMetricType } from "./processBehaviorChartTypes";
export * from "./refinementVoteWording";
export * from "./refinementVoting";
export * from "./refinementWording";
export * from "./reportReads";
export * from "./reportWording";
export * from "./terminology";
export * from "./usageData";
export * from "./usageDataReporter";
export * from "./usageDataStore";
export * from "./voterKeyStore";
export * from "./writeWording";
