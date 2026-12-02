import { describe, expect, it } from "vitest";
import {
  createLighthouseClient,
  type StandaloneDiscoveryContract,
  summariseDeliveryMetricsHistory,
} from "./index";

type MockResponse = {
  readonly ok: boolean;
  readonly status: number;
  readonly text: () => Promise<string>;
  readonly json: () => Promise<unknown>;
};

type FetchCall = {
  readonly url: string;
  readonly init: RequestInit | undefined;
};

type FetchMock = {
  readonly calls: readonly FetchCall[];
  readonly fetch: (url: string, init?: RequestInit) => Promise<MockResponse>;
};

const getFetchSequenceMock = (
  responses: readonly MockResponse[],
): FetchMock => {
  const mutableCalls: FetchCall[] = [];
  let responseIndex = 0;

  return {
    calls: mutableCalls,
    fetch: async (url: string, init?: RequestInit): Promise<MockResponse> => {
      mutableCalls.push({ url, init });
      const response = responses[responseIndex] ?? responses.at(-1);
      responseIndex += 1;
      return response;
    },
  };
};

const getFetchMock = (response: MockResponse): FetchMock => {
  const mutableCalls: FetchCall[] = [];

  return {
    calls: mutableCalls,
    fetch: async (url: string, init?: RequestInit): Promise<MockResponse> => {
      mutableCalls.push({ url, init });
      return response;
    },
  };
};

const getStandaloneContract = (
  overrides?: Partial<StandaloneDiscoveryContract>,
): StandaloneDiscoveryContract => ({
  contractVersion: 1,
  lighthouseUrl: "http://127.0.0.1:61234",
  detectedAtUtc: "2026-04-25T10:00:00.000Z",
  ...overrides,
});

const expectMetricRequest = async (
  run: (client: ReturnType<typeof createLighthouseClient>) => Promise<unknown>,
  expectedUrl: string,
  payload: unknown,
): Promise<void> => {
  const fetchMock = getFetchSequenceMock([
    {
      ok: true,
      status: 200,
      text: async () => "v1.0.0",
      json: async () => "v1.0.0",
    },
    {
      ok: true,
      status: 200,
      text: async () => JSON.stringify(payload),
      json: async () => payload,
    },
  ]);

  const client = createLighthouseClient(
    {
      connection: {
        kind: "explicit",
        lighthouseUrl: "http://localhost:5000",
      },
    },
    { fetch: fetchMock.fetch },
  );

  await run(client);

  expect(fetchMock.calls[1]?.url).toBe(expectedUrl);
};

describe("createLighthouseClient", () => {
  it("checks connectivity using explicit mode", async () => {
    const fetchMock = getFetchMock({
      ok: true,
      status: 200,
      text: async () => "v2.0.0",
      json: async () => "v2.0.0",
    });

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.checkConnectivity();

    expect(result.category).toBe("success");
    expect(fetchMock.calls[0]?.url).toBe(
      "http://localhost:5000/api/v1/version/current",
    );
  });

  it("checks connectivity using standalone discovery mode", async () => {
    const fetchMock = getFetchMock({
      ok: true,
      status: 200,
      text: async () => "v2.1.0",
      json: async () => "v2.1.0",
    });

    const client = createLighthouseClient(
      {
        connection: {
          kind: "standalone",
          getDiscoveryContract: async () => getStandaloneContract(),
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.checkConnectivity();

    expect(result.category).toBe("success");
    expect(fetchMock.calls[0]?.url).toBe(
      "http://127.0.0.1:61234/api/v1/version/current",
    );
  });

  it("re-reads standalone discovery for each client request", async () => {
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => "v2.0.0",
        json: async () => "v2.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => "v2.0.0",
        json: async () => "v2.0.0",
      },
    ]);
    const discoveryUrls = ["http://127.0.0.1:61234", "http://127.0.0.1:61235"];
    let discoveryIndex = 0;

    const client = createLighthouseClient(
      {
        connection: {
          kind: "standalone",
          getDiscoveryContract: async () => {
            const lighthouseUrl =
              discoveryUrls[discoveryIndex] ?? discoveryUrls.at(-1);
            discoveryIndex += 1;
            return getStandaloneContract({ lighthouseUrl });
          },
        },
      },
      { fetch: fetchMock.fetch },
    );

    const firstVersion = await client.getVersion();
    const secondVersion = await client.getVersion();

    expect(firstVersion).toEqual({ ok: true, value: "v1.0.0" });
    expect(secondVersion).toEqual({ ok: true, value: "v2.0.0" });
    expect(fetchMock.calls.map((call) => call.url)).toEqual([
      "http://127.0.0.1:61234/api/v1/version/current",
      "http://127.0.0.1:61234/api/v1/version/current",
      "http://127.0.0.1:61235/api/v1/version/current",
      "http://127.0.0.1:61235/api/v1/version/current",
    ]);
  });

  it("gets version from Lighthouse", async () => {
    const fetchMock = getFetchMock({
      ok: true,
      status: 200,
      text: async () => "v3.0.0",
      json: async () => "v3.0.0",
    });

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const version = await client.getVersion();

    expect(version).toEqual({ ok: true, value: "v3.0.0" });
  });

  it("lists teams through the versioned API contract", async () => {
    const teams = [{ id: 10, name: "Team A" }];
    const fetchMock = getFetchMock({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(teams),
      json: async () => teams,
    });

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.listTeams();

    expect(result).toEqual({ ok: true, value: teams });
    expect(fetchMock.calls).toHaveLength(2);
    expect(fetchMock.calls[1]?.url).toBe("http://localhost:5000/api/v1/teams");
  });

  it("lists work-tracking connections through the versioned API contract", async () => {
    const connections = [{ id: 8, name: "Jira Prod" }];
    const fetchMock = getFetchMock({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(connections),
      json: async () => connections,
    });

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.listWorkTrackingConnections();

    expect(result).toEqual({ ok: true, value: connections });
    expect(fetchMock.calls).toHaveLength(2);
    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/worktrackingsystemconnections",
    );
  });

  it("gets one work-tracking connection by id", async () => {
    const connection = { id: 11, name: "Azure Boards" };
    const fetchMock = getFetchMock({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(connection),
      json: async () => connection,
    });

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getWorkTrackingConnection(11);

    expect(result).toEqual({ ok: true, value: connection });
    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/worktrackingsystemconnections/11",
    );
  });

  it("supports work-tracking create, update, and delete operations", async () => {
    const created = { id: 21, name: "Created" };
    const updated = { id: 21, name: "Updated" };
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(created),
        json: async () => created,
      },
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(updated),
        json: async () => updated,
      },
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 204,
        text: async () => "",
        json: async () => ({}),
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const createPayload = { name: "Created" };
    const createResult =
      await client.createWorkTrackingConnection(createPayload);
    expect(createResult).toEqual({ ok: true, value: created });

    const updatePayload = { name: "Updated" };
    const updateResult = await client.updateWorkTrackingConnection(
      21,
      updatePayload,
    );
    expect(updateResult).toEqual({ ok: true, value: updated });

    const deleteResult = await client.deleteWorkTrackingConnection(21);
    expect(deleteResult).toEqual({ ok: true, value: undefined });

    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/worktrackingsystemconnections",
    );
    expect(fetchMock.calls[1]?.init?.method).toBe("POST");

    expect(fetchMock.calls[3]?.url).toBe(
      "http://localhost:5000/api/v1/worktrackingsystemconnections/21",
    );
    expect(fetchMock.calls[3]?.init?.method).toBe("PUT");

    expect(fetchMock.calls[5]?.url).toBe(
      "http://localhost:5000/api/v1/worktrackingsystemconnections/21",
    );
    expect(fetchMock.calls[5]?.init?.method).toBe("DELETE");
  });

  it("supports team and portfolio list/get/refresh operations", async () => {
    const teams = [{ id: 1, name: "Team A" }];
    const team = { id: 1, name: "Team A" };
    const portfolios = [{ id: 4, name: "Portfolio A" }];
    const portfolio = { id: 4, name: "Portfolio A" };
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(teams),
        json: async () => teams,
      },
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(team),
        json: async () => team,
      },
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => "",
        json: async () => ({}),
      },
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(portfolios),
        json: async () => portfolios,
      },
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(portfolio),
        json: async () => portfolio,
      },
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => "",
        json: async () => ({}),
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const teamsResult = await client.listTeams();
    expect(teamsResult).toEqual({ ok: true, value: teams });

    const teamResult = await client.getTeam(1);
    expect(teamResult).toEqual({ ok: true, value: team });

    const teamRefreshResult = await client.refreshTeam(1);
    expect(teamRefreshResult).toEqual({ ok: true, value: undefined });

    const portfolioListResult = await client.listPortfolios();
    expect(portfolioListResult).toEqual({ ok: true, value: portfolios });

    const portfolioResult = await client.getPortfolio(4);
    expect(portfolioResult).toEqual({ ok: true, value: portfolio });

    const portfolioRefreshResult = await client.refreshPortfolio(4);
    expect(portfolioRefreshResult).toEqual({ ok: true, value: undefined });

    expect(fetchMock.calls[1]?.url).toBe("http://localhost:5000/api/v1/teams");
    expect(fetchMock.calls[3]?.url).toBe(
      "http://localhost:5000/api/v1/teams/1",
    );
    expect(fetchMock.calls[5]?.url).toBe(
      "http://localhost:5000/api/v1/teams/1",
    );
    expect(fetchMock.calls[5]?.init?.method).toBe("POST");

    expect(fetchMock.calls[7]?.url).toBe(
      "http://localhost:5000/api/v1/portfolios",
    );
    expect(fetchMock.calls[9]?.url).toBe(
      "http://localhost:5000/api/v1/portfolios/4",
    );
    expect(fetchMock.calls[11]?.url).toBe(
      "http://localhost:5000/api/v1/portfolios/4/refresh",
    );
    expect(fetchMock.calls[11]?.init?.method).toBe("POST");
  });

  it("sends API key auth header when configured", async () => {
    const fetchMock = getFetchMock({
      ok: true,
      status: 200,
      text: async () => "v4.0.0",
      json: async () => "v4.0.0",
    });

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
        auth: {
          kind: "api-key",
          value: "secret-key",
        },
      },
      { fetch: fetchMock.fetch },
    );

    await client.getVersion();

    const headers = fetchMock.calls[0]?.init?.headers as Record<string, string>;
    expect(headers["X-Api-Key"]).toBe("secret-key");
  });

  it("sends bearer token auth header when configured", async () => {
    const fetchMock = getFetchMock({
      ok: true,
      status: 200,
      text: async () => "v4.1.0",
      json: async () => "v4.1.0",
    });

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
        auth: {
          kind: "bearer-token",
          token: "bearer-secret",
        },
      },
      { fetch: fetchMock.fetch },
    );

    await client.getVersion();

    const headers = fetchMock.calls[0]?.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer bearer-secret");
  });

  it("returns categorized API failure for version request", async () => {
    const fetchMock = getFetchMock({
      ok: false,
      status: 503,
      text: async () => "Service unavailable",
      json: async () => ({ message: "Service unavailable" }),
    });

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const version = await client.getVersion();

    expect(version.ok).toBe(false);
    if (version.ok) {
      throw new Error("Expected error result");
    }

    expect(version.error.category).toBe("dependency-failure");
    expect(version.error.statusCode).toBe(503);
  });

  it("exposes connectivity result categories from shared validator", async () => {
    const fetchMock = getFetchMock({
      ok: false,
      status: 404,
      text: async () => "Not found",
      json: async () => ({ message: "Not found" }),
    });

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.checkConnectivity();
    expect(result.category).toBe("misconfigured");
  });

  it("gets team throughput metrics with an explicit date range", async () => {
    const throughputData = { labels: ["2026-01-01"], data: [3] };
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(throughputData),
        json: async () => throughputData,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getTeamThroughput(5, {
      startDate: "2026-01-01",
      endDate: "2026-03-31",
    });

    expect(result).toEqual({ ok: true, value: throughputData });
    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/teams/5/metrics/throughput?startDate=2026-01-01&endDate=2026-03-31",
    );
  });

  it("gets team throughput with a default date range when none is supplied", async () => {
    const throughputData = { labels: [], data: [] };
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(throughputData),
        json: async () => throughputData,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getTeamThroughput(5);

    expect(result.ok).toBe(true);
    expect(fetchMock.calls[1]?.url).toMatch(
      /api\/v1\/teams\/5\/metrics\/throughput\?startDate=\d{4}-\d{2}-\d{2}&endDate=\d{4}-\d{2}-\d{2}/,
    );
  });

  it("appends &view=filtered to team throughput when view is filtered", async () => {
    const throughputData = { labels: [], data: [] };
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(throughputData),
        json: async () => throughputData,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getTeamThroughput(
      5,
      { startDate: "2026-01-01", endDate: "2026-03-31" },
      "filtered",
    );

    expect(result.ok).toBe(true);
    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/teams/5/metrics/throughput?startDate=2026-01-01&endDate=2026-03-31&view=filtered",
    );
  });

  it("omits the view query when view is raw or undefined", async () => {
    const throughputData = { labels: [], data: [] };
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(throughputData),
        json: async () => throughputData,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getTeamThroughput(
      5,
      { startDate: "2026-01-01", endDate: "2026-03-31" },
      "raw",
    );

    expect(result.ok).toBe(true);
    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/teams/5/metrics/throughput?startDate=2026-01-01&endDate=2026-03-31",
    );
  });

  it("appends &view=filtered to team predictability score when view is filtered", async () => {
    const predictability = { percentiles: [] };
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(predictability),
        json: async () => predictability,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getTeamPredictabilityScore(
      5,
      { startDate: "2026-01-01", endDate: "2026-03-31" },
      "filtered",
    );

    expect(result.ok).toBe(true);
    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/teams/5/metrics/multiitemforecastpredictabilityscore?startDate=2026-01-01&endDate=2026-03-31&view=filtered",
    );
  });

  it("gets team cycle-time percentiles with a date range", async () => {
    const percentiles = [
      { percentile: 50, value: 4 },
      { percentile: 85, value: 8 },
    ];
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(percentiles),
        json: async () => percentiles,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getTeamCycleTimePercentiles(3, {
      startDate: "2026-01-01",
      endDate: "2026-03-31",
    });

    expect(result).toEqual({ ok: true, value: percentiles });
    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/teams/3/metrics/cycleTimePercentiles?startDate=2026-01-01&endDate=2026-03-31",
    );
  });

  it("gets a team's settings through the versioned API contract", async () => {
    const settings = {
      id: 3,
      cycleTimeDefinitions: [{ id: 4, name: "Lead Time" }],
    };
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(settings),
        json: async () => settings,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getTeamSettings(3);

    expect(result).toEqual({ ok: true, value: settings });
    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/teams/3/settings",
    );
    expect(fetchMock.calls[1]?.init?.method).toBe("GET");
  });

  it("gets portfolio throughput metrics with a date range", async () => {
    const throughputData = { labels: ["2026-01-01"], data: [2] };
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(throughputData),
        json: async () => throughputData,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getPortfolioThroughput(7, {
      startDate: "2026-01-01",
      endDate: "2026-03-31",
    });

    expect(result).toEqual({ ok: true, value: throughputData });
    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/portfolios/7/metrics/throughput?startDate=2026-01-01&endDate=2026-03-31",
    );
  });

  it("routes additional team metrics endpoints through the versioned API contract", async () => {
    await expectMetricRequest(
      (client) =>
        client.getTeamArrivals(5, {
          startDate: "2026-01-01",
          endDate: "2026-03-31",
        }),
      "http://localhost:5000/api/v1/teams/5/metrics/arrivals?startDate=2026-01-01&endDate=2026-03-31",
      { total: 0 },
    );

    await expectMetricRequest(
      (client) =>
        client.getTeamWipOverTime(5, {
          startDate: "2026-01-01",
          endDate: "2026-03-31",
        }),
      "http://localhost:5000/api/v1/teams/5/metrics/wipOverTime?startDate=2026-01-01&endDate=2026-03-31",
      { total: 0 },
    );

    await expectMetricRequest(
      (client) => client.getTeamWip(5, "2026-03-31"),
      "http://localhost:5000/api/v1/teams/5/metrics/wip?asOfDate=2026-03-31",
      [],
    );

    await expectMetricRequest(
      (client) =>
        client.getTeamCycleTimeData(5, {
          startDate: "2026-01-01",
          endDate: "2026-03-31",
        }),
      "http://localhost:5000/api/v1/teams/5/metrics/cycleTimeData?startDate=2026-01-01&endDate=2026-03-31",
      [],
    );

    await expectMetricRequest(
      (client) =>
        client.getTeamPredictabilityScore(5, {
          startDate: "2026-01-01",
          endDate: "2026-03-31",
        }),
      "http://localhost:5000/api/v1/teams/5/metrics/multiitemforecastpredictabilityscore?startDate=2026-01-01&endDate=2026-03-31",
      { predictabilityScore: 1.2 },
    );

    await expectMetricRequest(
      (client) => client.getTeamTotalWorkItemAge(5, "2026-03-31"),
      "http://localhost:5000/api/v1/teams/5/metrics/totalWorkItemAge?asOfDate=2026-03-31",
      3,
    );

    await expectMetricRequest(
      (client) =>
        client.getTeamTotalWorkItemAgeInfo(5, {
          startDate: "2026-01-01",
          endDate: "2026-03-31",
        }),
      "http://localhost:5000/api/v1/teams/5/metrics/totalWorkItemAgeInfo?startDate=2026-01-01&endDate=2026-03-31",
      { totalAge: 0, comparison: null },
    );

    await expectMetricRequest(
      (client) =>
        client.getTeamWorkItemAgeOverTime(5, {
          startDate: "2026-01-01",
          endDate: "2026-03-31",
        }),
      "http://localhost:5000/api/v1/teams/5/metrics/wipOverTime?startDate=2026-01-01&endDate=2026-03-31",
      { workItemsPerUnitOfTime: {}, total: 0, blackoutDayIndices: [] },
    );

    await expectMetricRequest(
      (client) =>
        client.getTeamTotalWorkItemAgeOverTime(5, {
          startDate: "2026-01-01",
          endDate: "2026-03-31",
        }),
      "http://localhost:5000/api/v1/teams/5/metrics/wipOverTime?startDate=2026-01-01&endDate=2026-03-31",
      { workItemsPerUnitOfTime: {}, total: 0, blackoutDayIndices: [] },
    );
  });

  it("routes additional portfolio metrics endpoints through the versioned API contract", async () => {
    await expectMetricRequest(
      (client) =>
        client.getPortfolioCycleTimePercentiles(7, {
          startDate: "2026-01-01",
          endDate: "2026-03-31",
        }),
      "http://localhost:5000/api/v1/portfolios/7/metrics/cycleTimePercentiles?startDate=2026-01-01&endDate=2026-03-31",
      [],
    );

    await expectMetricRequest(
      (client) =>
        client.getPortfolioArrivals(7, {
          startDate: "2026-01-01",
          endDate: "2026-03-31",
        }),
      "http://localhost:5000/api/v1/portfolios/7/metrics/arrivals?startDate=2026-01-01&endDate=2026-03-31",
      { total: 0 },
    );

    await expectMetricRequest(
      (client) =>
        client.getPortfolioWipOverTime(7, {
          startDate: "2026-01-01",
          endDate: "2026-03-31",
        }),
      "http://localhost:5000/api/v1/portfolios/7/metrics/wipOverTime?startDate=2026-01-01&endDate=2026-03-31",
      { total: 0 },
    );

    await expectMetricRequest(
      (client) => client.getPortfolioWip(7, "2026-03-31"),
      "http://localhost:5000/api/v1/portfolios/7/metrics/wip?asOfDate=2026-03-31",
      [],
    );

    await expectMetricRequest(
      (client) =>
        client.getPortfolioCycleTimeData(7, {
          startDate: "2026-01-01",
          endDate: "2026-03-31",
        }),
      "http://localhost:5000/api/v1/portfolios/7/metrics/cycleTimeData?startDate=2026-01-01&endDate=2026-03-31",
      [],
    );

    await expectMetricRequest(
      (client) =>
        client.getPortfolioPredictabilityScore(7, {
          startDate: "2026-01-01",
          endDate: "2026-03-31",
        }),
      "http://localhost:5000/api/v1/portfolios/7/metrics/multiitemforecastpredictabilityscore?startDate=2026-01-01&endDate=2026-03-31",
      { predictabilityScore: 1.2 },
    );

    await expectMetricRequest(
      (client) => client.getPortfolioTotalWorkItemAge(7, "2026-03-31"),
      "http://localhost:5000/api/v1/portfolios/7/metrics/totalWorkItemAge?asOfDate=2026-03-31",
      3,
    );

    await expectMetricRequest(
      (client) =>
        client.getPortfolioTotalWorkItemAgeInfo(7, {
          startDate: "2026-01-01",
          endDate: "2026-03-31",
        }),
      "http://localhost:5000/api/v1/portfolios/7/metrics/totalWorkItemAgeInfo?startDate=2026-01-01&endDate=2026-03-31",
      { totalAge: 0, comparison: null },
    );

    await expectMetricRequest(
      (client) =>
        client.getPortfolioWorkItemAgeOverTime(7, {
          startDate: "2026-01-01",
          endDate: "2026-03-31",
        }),
      "http://localhost:5000/api/v1/portfolios/7/metrics/wipOverTime?startDate=2026-01-01&endDate=2026-03-31",
      { workItemsPerUnitOfTime: {}, total: 0, blackoutDayIndices: [] },
    );

    await expectMetricRequest(
      (client) =>
        client.getPortfolioTotalWorkItemAgeOverTime(7, {
          startDate: "2026-01-01",
          endDate: "2026-03-31",
        }),
      "http://localhost:5000/api/v1/portfolios/7/metrics/wipOverTime?startDate=2026-01-01&endDate=2026-03-31",
      { workItemsPerUnitOfTime: {}, total: 0, blackoutDayIndices: [] },
    );
  });

  it("derives work item age over time from wip data", async () => {
    const wipPayload = {
      workItemsPerUnitOfTime: {
        "0": [
          {
            id: 1,
            name: "Item A",
            referenceId: "A-1",
            startedDate: "2026-01-01T00:00:00Z",
          },
          {
            id: 2,
            name: "Item B",
            referenceId: "B-2",
            startedDate: null,
          },
        ],
        "2": [
          {
            id: 3,
            name: "Item C",
            referenceId: "C-3",
            startedDate: "2025-12-30T00:00:00Z",
          },
        ],
      },
      total: 2,
      blackoutDayIndices: [],
    };

    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(wipPayload),
        json: async () => wipPayload,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getTeamWorkItemAgeOverTime(5, {
      startDate: "2026-01-01",
      endDate: "2026-01-03",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.startDate).toBe("2026-01-01");
    expect(result.value.endDate).toBe("2026-01-03");
    // day index 0 → 2026-01-01; Item A started 2026-01-01 → age 1; Item B skipped (no startedDate)
    const day0 = result.value.daily.find((d) => d.date === "2026-01-01");
    expect(day0?.items).toHaveLength(1);
    expect(day0?.items[0]).toMatchObject({
      id: 1,
      name: "Item A",
      referenceId: "A-1",
      age: 1,
    });
    // day index 2 → 2026-01-03; Item C started 2025-12-30 → age = (3 - (-2)) = 5 days
    const day2 = result.value.daily.find((d) => d.date === "2026-01-03");
    expect(day2?.items).toHaveLength(1);
    expect(day2?.items[0]).toMatchObject({ id: 3, age: 5 });
  });

  it("derives total work item age over time from wip data", async () => {
    const wipPayload = {
      workItemsPerUnitOfTime: {
        "0": [
          {
            id: 1,
            name: "Item A",
            referenceId: "A-1",
            startedDate: "2026-01-01T00:00:00Z",
          },
          {
            id: 2,
            name: "Item B",
            referenceId: "B-2",
            startedDate: "2025-12-31T00:00:00Z",
          },
        ],
        "1": [
          {
            id: 2,
            name: "Item B",
            referenceId: "B-2",
            startedDate: "2025-12-31T00:00:00Z",
          },
        ],
      },
      total: 2,
      blackoutDayIndices: [],
    };

    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(wipPayload),
        json: async () => wipPayload,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getTeamTotalWorkItemAgeOverTime(5, {
      startDate: "2026-01-01",
      endDate: "2026-01-02",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // day 0 (2026-01-01): Item A age=1, Item B age=2 → totalAge=3, itemCount=2
    const day0 = result.value.daily.find((d) => d.date === "2026-01-01");
    expect(day0).toMatchObject({ totalAge: 3, itemCount: 2 });
    // day 1 (2026-01-02): Item B age=3 → totalAge=3, itemCount=1
    const day1 = result.value.daily.find((d) => d.date === "2026-01-02");
    expect(day1).toMatchObject({ totalAge: 3, itemCount: 1 });
  });

  it("computes per-item age correctly when startedDate has a non-midnight UTC time", async () => {
    // Item started at 14:34 UTC on 2026-05-04; query is for 2026-05-05.
    // Expected age = 2 (calendar day difference + 1), matching backend .Date normalisation.
    // Bug: without time truncation, Date.parse("2026-05-04T14:34:08Z") is only ~9.4 h before
    // midnight of 2026-05-05, so Math.floor(…/86400000) = 0, giving age = 1 instead of 2.
    const wipPayload = {
      workItemsPerUnitOfTime: {
        "0": [
          {
            id: 141,
            name: "DATAOP-141",
            referenceId: "DATAOP-141",
            startedDate: "2026-05-04T14:34:08Z",
          },
        ],
      },
      total: 1,
      blackoutDayIndices: [],
    };

    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(wipPayload),
        json: async () => wipPayload,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getTeamWorkItemAgeOverTime(5, {
      startDate: "2026-05-05",
      endDate: "2026-05-05",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const day0 = result.value.daily.find((d) => d.date === "2026-05-05");
    expect(day0?.items).toHaveLength(1);
    expect(day0?.items[0]).toMatchObject({ id: 141, age: 2 });
  });

  it("computes total age correctly when startedDate has a non-midnight UTC time", async () => {
    // Same scenario as above but via getTeamTotalWorkItemAgeOverTime.
    const wipPayload = {
      workItemsPerUnitOfTime: {
        "0": [
          {
            id: 141,
            name: "DATAOP-141",
            referenceId: "DATAOP-141",
            startedDate: "2026-05-04T14:34:08Z",
          },
        ],
      },
      total: 1,
      blackoutDayIndices: [],
    };

    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(wipPayload),
        json: async () => wipPayload,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getTeamTotalWorkItemAgeOverTime(5, {
      startDate: "2026-05-05",
      endDate: "2026-05-05",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const day0 = result.value.daily.find((d) => d.date === "2026-05-05");
    expect(day0).toMatchObject({ totalAge: 2, itemCount: 1 });
  });

  it("keeps age at 1 for a same-day item with a non-midnight UTC startedDate", async () => {
    // Item started at 10:00 UTC on 2026-05-05; query is also for 2026-05-05.
    // Expected age = 1 (started same calendar day), regardless of time component.
    const wipPayload = {
      workItemsPerUnitOfTime: {
        "0": [
          {
            id: 200,
            name: "SAME-DAY",
            referenceId: "SAME-DAY",
            startedDate: "2026-05-05T10:00:00Z",
          },
        ],
      },
      total: 1,
      blackoutDayIndices: [],
    };

    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(wipPayload),
        json: async () => wipPayload,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getTeamWorkItemAgeOverTime(5, {
      startDate: "2026-05-05",
      endDate: "2026-05-05",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const day0 = result.value.daily.find((d) => d.date === "2026-05-05");
    expect(day0?.items).toHaveLength(1);
    expect(day0?.items[0]).toMatchObject({ id: 200, age: 1 });
  });

  it("gets features by ids", async () => {
    const features = [
      { id: 1, name: "Feature A" },
      { id: 2, name: "Feature B" },
    ];
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(features),
        json: async () => features,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getFeaturesByIds([1, 2]);

    expect(result).toEqual({ ok: true, value: features });
    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/features?ids=1&ids=2",
    );
  });

  it("gets features by reference ids", async () => {
    const features = [{ id: 3, name: "Feature C", referenceId: "FEAT-3" }];
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(features),
        json: async () => features,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getFeaturesByReferences(["FEAT-3"]);

    expect(result).toEqual({ ok: true, value: features });
    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/features/references?featureReferences=FEAT-3",
    );
  });

  it("gets work items for a feature", async () => {
    const workItems = [{ id: 10, title: "Task A" }];
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(workItems),
        json: async () => workItems,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.getFeatureWorkItems(3);

    expect(result).toEqual({ ok: true, value: workItems });
    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/features/3/workitems",
    );
  });

  const listDeliveriesAnswering = async (answer: unknown) => {
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(answer),
        json: async () => answer,
      },
    ]);
    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );
    const result = await client.listDeliveries(4);
    return { result, url: fetchMock.calls[1]?.url };
  };

  it("listDeliveries passes {active, archived} through as the server sent it", async () => {
    const answer = {
      active: [{ id: 1, name: "Release 1" }],
      archived: [{ id: 2, name: "Release 0", archivedOn: "2026-09-01" }],
    };

    const { result, url } = await listDeliveriesAnswering(answer);

    expect(result).toEqual({ ok: true, value: answer });
    expect(url).toBe("http://localhost:5000/api/v1/deliveries/portfolio/4");
  });

  it("listDeliveries turns an older server's array into {active: <the array>, archived: []}", async () => {
    const deliveries = [{ id: 1, name: "Release 1" }];

    const { result } = await listDeliveriesAnswering(deliveries);

    expect(result).toEqual({
      ok: true,
      value: { active: deliveries, archived: [] },
    });
  });

  it.each([
    ["null", null],
    ["a number", 7],
    ["{active: 'x'}", { active: "x" }],
    ["{archived: []}", { archived: [] }],
  ])(
    "listDeliveries refuses an answer that is neither an array nor {active, archived}: %s",
    async (_label, answer) => {
      const { result } = await listDeliveriesAnswering(answer);

      expect(result).toEqual({
        ok: false,
        error: {
          category: "unexpected",
          reason: "Lighthouse's list of Deliveries is not readable.",
        },
      });
    },
  );

  it("listDeliveries keeps the server's own failure rather than calling its answer unreadable", async () => {
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: false,
        status: 404,
        text: async () => "Not found",
        json: async () => ({ message: "Not found" }),
      },
    ]);
    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.listDeliveries(4);

    expect(result).toMatchObject({
      ok: false,
      error: { category: "misconfigured", statusCode: 404 },
    });
  });

  it("creates a delivery for a portfolio", async () => {
    const delivery = { id: 2, name: "Release 2" };
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(delivery),
        json: async () => delivery,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.createDelivery(4, {
      name: "Release 2",
      date: "2026-12-01",
    });

    expect(result.ok).toBe(true);
    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/deliveries/portfolio/4",
    );
    expect(fetchMock.calls[1]?.init?.method).toBe("POST");
  });

  it("deletes a delivery", async () => {
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      { ok: true, status: 204, text: async () => "", json: async () => ({}) },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.deleteDelivery(2);

    expect(result).toEqual({ ok: true, value: undefined });
    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/deliveries/2",
    );
    expect(fetchMock.calls[1]?.init?.method).toBe("DELETE");
  });

  it("runs a manual forecast for a team", async () => {
    const forecastResult = {
      remainingItems: 5,
      whenForecasts: [],
      howManyForecasts: [],
      likelihood: 0.7,
    };
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(forecastResult),
        json: async () => forecastResult,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.runManualForecast(2, { remainingItems: 5 });

    expect(result).toEqual({ ok: true, value: forecastResult });
    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/forecast/manual/2",
    );
    expect(fetchMock.calls[1]?.init?.method).toBe("POST");
  });

  it("runs a backtest forecast for a team", async () => {
    const backtestResult = { actualThroughput: 10, percentiles: [] };
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(backtestResult),
        json: async () => backtestResult,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.runBacktest(2, {
      startDate: "2026-01-01",
      endDate: "2026-03-31",
      historicalStartDate: "2025-10-01",
      historicalEndDate: "2025-12-31",
    });

    expect(result).toEqual({ ok: true, value: backtestResult });
    expect(fetchMock.calls[1]?.url).toBe(
      "http://localhost:5000/api/v1/forecast/backtest/2",
    );
    expect(fetchMock.calls[1]?.init?.method).toBe("POST");
  });

  it("posts applyFilterOverride=true in the manual-forecast body", async () => {
    const forecastResult = { whenForecasts: [], filterApplied: true };
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(forecastResult),
        json: async () => forecastResult,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    await client.runManualForecast(2, {
      remainingItems: 5,
      applyFilterOverride: true,
    });

    const body = JSON.parse(
      String(fetchMock.calls[1]?.init?.body ?? "{}"),
    ) as Record<string, unknown>;
    expect(body.remainingItems).toBe(5);
    expect(body.applyFilterOverride).toBe(true);
  });

  it("posts applyFilterOverride=false in the backtest body to skip the team filter", async () => {
    const backtestResult = { actualThroughput: 10 };
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(backtestResult),
        json: async () => backtestResult,
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    await client.runBacktest(2, {
      startDate: "2026-01-01",
      endDate: "2026-03-31",
      historicalStartDate: "2025-10-01",
      historicalEndDate: "2025-12-31",
      applyFilterOverride: false,
    });

    const body = JSON.parse(
      String(fetchMock.calls[1]?.init?.body ?? "{}"),
    ) as Record<string, unknown>;
    expect(body.applyFilterOverride).toBe(false);
    expect(body.historicalStartDate).toBe("2025-10-01");
  });

  const getConflictClient = (
    conflictResponse: MockResponse,
  ): ReturnType<typeof createLighthouseClient> => {
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      conflictResponse,
    ]);

    return createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );
  };

  const editConflictResponse: MockResponse = {
    ok: false,
    status: 409,
    text: async () =>
      JSON.stringify({
        code: "concurrency-conflict",
        detail: "This team was changed by someone else.",
      }),
    json: async () => ({
      code: "concurrency-conflict",
      detail: "This team was changed by someone else.",
    }),
  };

  const configEdits: ReadonlyArray<{
    readonly name: string;
    readonly run: (
      client: ReturnType<typeof createLighthouseClient>,
    ) => Promise<{
      readonly ok: boolean;
      readonly error?: { readonly category: string; readonly reason: string };
    }>;
  }> = [
    {
      name: "updateTeam",
      run: (client) => client.updateTeam(7, { name: "Team Seven" }),
    },
    {
      name: "updatePortfolio",
      run: (client) => client.updatePortfolio(7, { name: "Portfolio Seven" }),
    },
    {
      name: "updateDelivery",
      run: (client) => client.updateDelivery(7, { name: "Delivery Seven" }),
    },
  ];

  for (const edit of configEdits) {
    it(`surfaces an HTTP 409 from ${edit.name} as a distinct concurrency-conflict error`, async () => {
      const client = getConflictClient(editConflictResponse);

      const result = await edit.run(client);

      expect(result.ok).toBe(false);
      if (result.ok || result.error === undefined) {
        throw new Error("Expected a concurrency-conflict error result");
      }

      expect(result.error.category).toBe("concurrency-conflict");
      expect(result.error.reason).toContain(
        "This team was changed by someone else.",
      );
      expect(result.error.reason.toLowerCase()).toContain("re-fetch");
    });
  }

  it("keeps the concurrency-conflict guidance when the 409 body has no ProblemDetails message", async () => {
    const client = getConflictClient({
      ok: false,
      status: 409,
      text: async () => "",
      json: async () => {
        throw new Error("no json body");
      },
    });

    const result = await client.updateTeam(7, { name: "Team Seven" });

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("Expected a concurrency-conflict error result");
    }

    expect(result.error.category).toBe("concurrency-conflict");
    expect(result.error.statusCode).toBe(409);
    expect(result.error.reason.toLowerCase()).toContain("re-fetch");
  });

  const problemResponse = (
    status: number,
    body: Record<string, string>,
  ): MockResponse => ({
    ok: false,
    status,
    text: async () => JSON.stringify(body),
    json: async () => body,
  });

  it("shows the server's problem detail for a refused 400 write", async () => {
    const client = getConflictClient(
      problemResponse(400, {
        code: "team-item-type-not-on-level",
        title: "Item type not on the level",
        detail: "Spike is not mapped to the Team level on Jira Cloud.",
      }),
    );

    const result = await client.updateTeam(7, { name: "Team Seven" });

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("Expected an error result");
    }
    expect(result.error.reason).toBe(
      "Spike is not mapped to the Team level on Jira Cloud.",
    );
    expect(result.error.category).toBe("unexpected");
    expect(result.error.problemCode).toBe("team-item-type-not-on-level");
    expect(result.error.problemTitle).toBe("Item type not on the level");
  });

  it("falls back to the problem title when a refusal has no detail", async () => {
    const client = getConflictClient(
      problemResponse(400, { title: "Item type not on the level" }),
    );

    const result = await client.updateTeam(7, { name: "Team Seven" });

    if (result.ok) {
      throw new Error("Expected an error result");
    }
    expect(result.error.reason).toBe("Item type not on the level");
  });

  it("keeps the bare status line when a refusal has no body", async () => {
    const client = getConflictClient({
      ok: false,
      status: 400,
      text: async () => "",
      json: async () => {
        throw new Error("no json body");
      },
    });

    const result = await client.updateTeam(7, { name: "Team Seven" });

    if (result.ok) {
      throw new Error("Expected an error result");
    }
    expect(result.error.reason).toBe("Request failed with status 400.");
  });

  it("shows a 409 that is not a race as the server's detail, without the re-fetch hint", async () => {
    const client = getConflictClient(
      problemResponse(409, {
        code: "level-removed",
        title: "Level removed",
        detail:
          "There is no Portfolio level. A System Admin adds it back in Settings.",
      }),
    );

    const result = await client.updateTeam(7, { name: "Team Seven" });

    if (result.ok) {
      throw new Error("Expected an error result");
    }
    expect(result.error.category).toBe("unexpected");
    expect(result.error.statusCode).toBe(409);
    expect(result.error.reason).toBe(
      "There is no Portfolio level. A System Admin adds it back in Settings.",
    );
    expect(result.error.reason.toLowerCase()).not.toContain("re-fetch");
    expect(result.error.problemCode).toBe("level-removed");
  });

  it("leaves non-409 write failures on their existing generic category", async () => {
    const client = getConflictClient({
      ok: false,
      status: 500,
      text: async () => "Server error",
      json: async () => ({ message: "Server error" }),
    });

    const result = await client.updateTeam(7, { name: "Team Seven" });

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("Expected an error result");
    }

    expect(result.error.category).toBe("dependency-failure");
    expect(result.error.category).not.toBe("concurrency-conflict");
  });

  it("round-trips a concurrencyToken in the write payload without a schema change", async () => {
    const fetchMock = getFetchSequenceMock([
      {
        ok: true,
        status: 200,
        text: async () => "v1.0.0",
        json: async () => "v1.0.0",
      },
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ id: 7, concurrencyToken: "abc" }),
        json: async () => ({ id: 7, concurrencyToken: "abc" }),
      },
    ]);

    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );

    const result = await client.updateTeam(7, {
      name: "Team Seven",
      concurrencyToken: "abc",
    });

    expect(result.ok).toBe(true);
    const body = JSON.parse(
      String(fetchMock.calls[1]?.init?.body ?? "{}"),
    ) as Record<string, unknown>;
    expect(body.concurrencyToken).toBe("abc");
  });

  const supportedServerVersion = "v26.5.29.6";

  const recurringRule = {
    id: 3,
    weekdays: ["Monday", "Wednesday"],
    intervalWeeks: 2,
    start: "2026-06-01",
    end: null,
    description: "Sprint review days",
    summary: "Every 2 weeks on Mon, Wed from 2026-06-01",
  };

  const recurringRuleInput = {
    weekdays: ["Monday", "Wednesday"] as const,
    intervalWeeks: 2,
    start: "2026-06-01",
    end: null,
    description: "Sprint review days",
  };

  const versionResponse = (value: string): MockResponse => ({
    ok: true,
    status: 200,
    text: async () => value,
    json: async () => value,
  });

  const getRecurringClient = (
    responses: readonly MockResponse[],
  ): {
    readonly client: ReturnType<typeof createLighthouseClient>;
    readonly fetchMock: FetchMock;
  } => {
    const fetchMock = getFetchSequenceMock(responses);
    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );
    return { client, fetchMock };
  };

  const getFeatureCall = (fetchMock: FetchMock): FetchCall | undefined =>
    fetchMock.calls.find((call) => !call.url.endsWith("/v1/version/current"));

  it("lists recurring blackout rules on a supported server", async () => {
    const { client, fetchMock } = getRecurringClient([
      versionResponse(supportedServerVersion),
      versionResponse(supportedServerVersion),
      versionResponse(supportedServerVersion),
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify([recurringRule]),
        json: async () => [recurringRule],
      },
    ]);

    const result = await client.getRecurringBlackoutRules();

    expect(result).toEqual({ ok: true, value: [recurringRule] });
    const featureCall = getFeatureCall(fetchMock);
    expect(featureCall?.url).toBe(
      "http://localhost:5000/api/v1/recurring-blackout-rules",
    );
    expect(featureCall?.init?.method).toBe("GET");
  });

  it("creates a recurring blackout rule on a supported server", async () => {
    const { client, fetchMock } = getRecurringClient([
      versionResponse(supportedServerVersion),
      versionResponse(supportedServerVersion),
      versionResponse(supportedServerVersion),
      {
        ok: true,
        status: 201,
        text: async () => JSON.stringify(recurringRule),
        json: async () => recurringRule,
      },
    ]);

    const result = await client.createRecurringBlackoutRule(recurringRuleInput);

    expect(result).toEqual({ ok: true, value: recurringRule });
    const featureCall = getFeatureCall(fetchMock);
    expect(featureCall?.url).toBe(
      "http://localhost:5000/api/v1/recurring-blackout-rules",
    );
    expect(featureCall?.init?.method).toBe("POST");
    const body = JSON.parse(String(featureCall?.init?.body ?? "{}")) as Record<
      string,
      unknown
    >;
    expect(body.weekdays).toEqual(["Monday", "Wednesday"]);
    expect(body.intervalWeeks).toBe(2);
    expect(body).not.toHaveProperty("id");
    expect(body).not.toHaveProperty("summary");
  });

  it("updates a recurring blackout rule on a supported server", async () => {
    const { client, fetchMock } = getRecurringClient([
      versionResponse(supportedServerVersion),
      versionResponse(supportedServerVersion),
      versionResponse(supportedServerVersion),
      {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(recurringRule),
        json: async () => recurringRule,
      },
    ]);

    const result = await client.updateRecurringBlackoutRule(
      3,
      recurringRuleInput,
    );

    expect(result).toEqual({ ok: true, value: recurringRule });
    const featureCall = getFeatureCall(fetchMock);
    expect(featureCall?.url).toBe(
      "http://localhost:5000/api/v1/recurring-blackout-rules/3",
    );
    expect(featureCall?.init?.method).toBe("PUT");
  });

  it("deletes a recurring blackout rule on a supported server", async () => {
    const { client, fetchMock } = getRecurringClient([
      versionResponse(supportedServerVersion),
      versionResponse(supportedServerVersion),
      versionResponse(supportedServerVersion),
      { ok: true, status: 204, text: async () => "", json: async () => ({}) },
    ]);

    const result = await client.deleteRecurringBlackoutRule(3);

    expect(result).toEqual({ ok: true, value: undefined });
    const featureCall = getFeatureCall(fetchMock);
    expect(featureCall?.url).toBe(
      "http://localhost:5000/api/v1/recurring-blackout-rules/3",
    );
    expect(featureCall?.init?.method).toBe("DELETE");
  });

  const recurringGatedCalls: ReadonlyArray<{
    readonly name: string;
    readonly run: (
      client: ReturnType<typeof createLighthouseClient>,
    ) => Promise<{
      readonly ok: boolean;
      readonly error?: { readonly category: string; readonly reason: string };
    }>;
  }> = [
    {
      name: "getRecurringBlackoutRules",
      run: (client) => client.getRecurringBlackoutRules(),
    },
    {
      name: "createRecurringBlackoutRule",
      run: (client) => client.createRecurringBlackoutRule(recurringRuleInput),
    },
    {
      name: "updateRecurringBlackoutRule",
      run: (client) =>
        client.updateRecurringBlackoutRule(3, recurringRuleInput),
    },
    {
      name: "deleteRecurringBlackoutRule",
      run: (client) => client.deleteRecurringBlackoutRule(3),
    },
  ];

  for (const gated of recurringGatedCalls) {
    it(`blocks ${gated.name} on a server that is not newer than the baseline`, async () => {
      const { client, fetchMock } = getRecurringClient([
        versionResponse("v26.5.29.5"),
      ]);

      const result = await gated.run(client);

      expect(result.ok).toBe(false);
      if (result.ok || result.error === undefined) {
        throw new Error("Expected an unsupported-server error result");
      }
      expect(result.error.category).toBe("misconfigured");
      expect(result.error.reason).toContain("recurringBlackoutRules");
      expect(result.error.reason.toLowerCase()).toContain("upgrade lighthouse");
      expect(getFeatureCall(fetchMock)).toBeUndefined();
    });
  }
});

describe("createLighthouseClient work-item-age percentiles", () => {
  const ageBaselineVersion = "v26.6.7.1";
  const supportedAgeVersion = "v26.6.8.0";
  const percentiles = [
    { percentile: 50, value: 5 },
    { percentile: 85, value: 11 },
  ];

  const ageVersionResponse = (value: string): MockResponse => ({
    ok: true,
    status: 200,
    text: async () => value,
    json: async () => value,
  });

  const getAgeClient = (
    responses: readonly MockResponse[],
  ): {
    readonly client: ReturnType<typeof createLighthouseClient>;
    readonly fetchMock: FetchMock;
  } => {
    const fetchMock = getFetchSequenceMock(responses);
    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );
    return { client, fetchMock };
  };

  const getAgeFeatureCall = (fetchMock: FetchMock): FetchCall | undefined =>
    fetchMock.calls.find((call) => !call.url.endsWith("/v1/version/current"));

  const percentilesResponse: MockResponse = {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(percentiles),
    json: async () => percentiles,
  };

  it("gets team work-item-age percentiles with a date range on a supported server", async () => {
    const { client, fetchMock } = getAgeClient([
      ageVersionResponse(supportedAgeVersion),
      percentilesResponse,
    ]);

    const result = await client.getTeamWorkItemAgePercentiles(3, {
      startDate: "2026-01-01",
      endDate: "2026-03-31",
    });

    expect(result).toEqual({ ok: true, value: percentiles });
    expect(getAgeFeatureCall(fetchMock)?.url).toBe(
      "http://localhost:5000/api/v1/teams/3/metrics/workItemAgePercentiles?startDate=2026-01-01&endDate=2026-03-31",
    );
  });

  it("gets portfolio work-item-age percentiles with a date range on a supported server", async () => {
    const { client, fetchMock } = getAgeClient([
      ageVersionResponse(supportedAgeVersion),
      percentilesResponse,
    ]);

    const result = await client.getPortfolioWorkItemAgePercentiles(7, {
      startDate: "2026-01-01",
      endDate: "2026-03-31",
    });

    expect(result).toEqual({ ok: true, value: percentiles });
    expect(getAgeFeatureCall(fetchMock)?.url).toBe(
      "http://localhost:5000/api/v1/portfolios/7/metrics/workItemAgePercentiles?startDate=2026-01-01&endDate=2026-03-31",
    );
  });

  const ageGatedCalls: ReadonlyArray<{
    readonly name: string;
    readonly run: (
      client: ReturnType<typeof createLighthouseClient>,
    ) => Promise<{
      readonly ok: boolean;
      readonly error?: { readonly category: string; readonly reason: string };
    }>;
  }> = [
    {
      name: "getTeamWorkItemAgePercentiles",
      run: (client) => client.getTeamWorkItemAgePercentiles(3),
    },
    {
      name: "getPortfolioWorkItemAgePercentiles",
      run: (client) => client.getPortfolioWorkItemAgePercentiles(7),
    },
  ];

  for (const gated of ageGatedCalls) {
    it(`blocks ${gated.name} on a server that is not newer than the baseline`, async () => {
      const { client, fetchMock } = getAgeClient([
        ageVersionResponse(ageBaselineVersion),
      ]);

      const result = await gated.run(client);

      expect(result.ok).toBe(false);
      if (result.ok || result.error === undefined) {
        throw new Error("Expected an unsupported-server error result");
      }
      expect(result.error.category).toBe("misconfigured");
      expect(result.error.reason).toContain("workItemAgePercentiles");
      expect(result.error.reason.toLowerCase()).toContain("upgrade lighthouse");
      expect(getAgeFeatureCall(fetchMock)).toBeUndefined();
    });

    it(`proceeds with ${gated.name} on a server newer than the baseline`, async () => {
      const { client, fetchMock } = getAgeClient([
        ageVersionResponse(supportedAgeVersion),
        percentilesResponse,
      ]);

      const result = await gated.run(client);

      expect(result.ok).toBe(true);
      expect(getAgeFeatureCall(fetchMock)?.url).toContain(
        "/metrics/workItemAgePercentiles",
      );
    });

    it(`proceeds with ${gated.name} on a dev/unparseable server version`, async () => {
      const { client, fetchMock } = getAgeClient([
        ageVersionResponse("DEV"),
        percentilesResponse,
      ]);

      const result = await gated.run(client);

      expect(result.ok).toBe(true);
      expect(getAgeFeatureCall(fetchMock)?.url).toContain(
        "/metrics/workItemAgePercentiles",
      );
    });
  }
});

describe("createLighthouseClient blocked-count history", () => {
  const blockedBaselineVersion = "v26.7.3.1";
  const supportedBlockedVersion = "v26.7.4.0";
  const history = [
    { recordedAt: "2026-01-01", blockedCount: 3 },
    { recordedAt: "2026-01-02", blockedCount: 1 },
  ];

  const blockedVersionResponse = (value: string): MockResponse => ({
    ok: true,
    status: 200,
    text: async () => value,
    json: async () => value,
  });

  const getBlockedClient = (
    responses: readonly MockResponse[],
  ): {
    readonly client: ReturnType<typeof createLighthouseClient>;
    readonly fetchMock: FetchMock;
  } => {
    const fetchMock = getFetchSequenceMock(responses);
    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );
    return { client, fetchMock };
  };

  const getBlockedFeatureCall = (fetchMock: FetchMock): FetchCall | undefined =>
    fetchMock.calls.find((call) => !call.url.endsWith("/v1/version/current"));

  const historyResponse: MockResponse = {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(history),
    json: async () => history,
  };

  it("gets team blocked-count history with a date range on a supported server", async () => {
    const { client, fetchMock } = getBlockedClient([
      blockedVersionResponse(supportedBlockedVersion),
      historyResponse,
    ]);

    const result = await client.getTeamBlockedCountHistory(3, {
      startDate: "2026-01-01",
      endDate: "2026-03-31",
    });

    expect(result).toEqual({ ok: true, value: history });
    expect(getBlockedFeatureCall(fetchMock)?.url).toBe(
      "http://localhost:5000/api/v1/teams/3/metrics/blockedCountHistory?startDate=2026-01-01&endDate=2026-03-31",
    );
  });

  it("gets portfolio blocked-count history with a date range on a supported server", async () => {
    const { client, fetchMock } = getBlockedClient([
      blockedVersionResponse(supportedBlockedVersion),
      historyResponse,
    ]);

    const result = await client.getPortfolioBlockedCountHistory(7, {
      startDate: "2026-01-01",
      endDate: "2026-03-31",
    });

    expect(result).toEqual({ ok: true, value: history });
    expect(getBlockedFeatureCall(fetchMock)?.url).toBe(
      "http://localhost:5000/api/v1/portfolios/7/metrics/blockedCountHistory?startDate=2026-01-01&endDate=2026-03-31",
    );
  });

  const blockedGatedCalls: ReadonlyArray<{
    readonly name: string;
    readonly run: (
      client: ReturnType<typeof createLighthouseClient>,
    ) => Promise<{
      readonly ok: boolean;
      readonly error?: { readonly category: string; readonly reason: string };
    }>;
  }> = [
    {
      name: "getTeamBlockedCountHistory",
      run: (client) => client.getTeamBlockedCountHistory(3),
    },
    {
      name: "getPortfolioBlockedCountHistory",
      run: (client) => client.getPortfolioBlockedCountHistory(7),
    },
  ];

  for (const gated of blockedGatedCalls) {
    it(`blocks ${gated.name} on a server that is not newer than the baseline`, async () => {
      const { client, fetchMock } = getBlockedClient([
        blockedVersionResponse(blockedBaselineVersion),
      ]);

      const result = await gated.run(client);

      expect(result.ok).toBe(false);
      if (result.ok || result.error === undefined) {
        throw new Error("Expected an unsupported-server error result");
      }
      expect(result.error.category).toBe("misconfigured");
      expect(result.error.reason).toContain("blockedCountHistory");
      expect(result.error.reason.toLowerCase()).toContain("upgrade lighthouse");
      expect(getBlockedFeatureCall(fetchMock)).toBeUndefined();
    });

    it(`proceeds with ${gated.name} on a server newer than the baseline`, async () => {
      const { client, fetchMock } = getBlockedClient([
        blockedVersionResponse(supportedBlockedVersion),
        historyResponse,
      ]);

      const result = await gated.run(client);

      expect(result.ok).toBe(true);
      expect(getBlockedFeatureCall(fetchMock)?.url).toContain(
        "/metrics/blockedCountHistory",
      );
    });

    it(`proceeds with ${gated.name} on a dev/unparseable server version`, async () => {
      const { client, fetchMock } = getBlockedClient([
        blockedVersionResponse("DEV"),
        historyResponse,
      ]);

      const result = await gated.run(client);

      expect(result.ok).toBe(true);
      expect(getBlockedFeatureCall(fetchMock)?.url).toContain(
        "/metrics/blockedCountHistory",
      );
    });
  }
});

describe("createLighthouseClient delivery metrics history", () => {
  const deliveryBaselineVersion = "v26.5.29.5";
  const supportedDeliveryVersion = "v26.6.7.1";

  const deliveryVersionResponse = (version: string): MockResponse => ({
    ok: true,
    status: 200,
    text: async () => version,
    json: async () => version,
  });

  const getDeliveryClient = (
    responses: readonly MockResponse[],
  ): {
    readonly client: ReturnType<typeof createLighthouseClient>;
    readonly fetchMock: FetchMock;
  } => {
    const fetchMock = getFetchSequenceMock(responses);
    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );
    return { client, fetchMock };
  };

  const getDeliveryFeatureCall = (
    fetchMock: FetchMock,
  ): FetchCall | undefined =>
    fetchMock.calls.find((call) => !call.url.endsWith("/v1/version/current"));

  /** A server that already writes per-epic sizes. */
  const historyWithSizes = {
    deliveryDate: "2026-06-30T00:00:00Z",
    firstSnapshotDate: "2026-06-01T00:00:00Z",
    points: [
      {
        date: "2026-06-01T00:00:00Z",
        targetDateAtSnapshot: "2026-06-30T00:00:00Z",
        totalWork: 20,
        doneWork: 4,
        remainingWork: 16,
        estimatedItemCount: 6,
        forecastHowMany: 12,
        likelihoodPercentage: 70,
        whenDistribution: [
          { probability: 0.5, expectedDate: "2026-06-28T00:00:00Z" },
        ],
        featureBreakdown: [
          {
            referenceId: "EPIC-A",
            name: "Checkout",
            completion: 25,
            likelihood: 80,
            totalItems: 8,
            isUsingDefaultSize: false,
          },
          {
            referenceId: "EPIC-B",
            name: "Search",
            completion: 0,
            likelihood: null,
            totalItems: 12,
            isUsingDefaultSize: true,
          },
        ],
      },
    ],
  };

  const historyResponseOf = (value: unknown): MockResponse => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify(value),
    json: async () => value,
  });

  it("gets a delivery's recorded history on a supported server", async () => {
    const { client, fetchMock } = getDeliveryClient([
      deliveryVersionResponse(supportedDeliveryVersion),
      historyResponseOf(historyWithSizes),
    ]);

    const result = await client.getDeliveryMetricsHistory(42);

    expect(result).toEqual({ ok: true, value: historyWithSizes });
    expect(getDeliveryFeatureCall(fetchMock)?.url).toBe(
      "http://localhost:5000/api/v1/deliveries/42/metrics-history",
    );
  });

  it("reads a server that predates per-epic sizes (AC-6.6)", async () => {
    // Every snapshot taken before Lighthouse began writing sizes carries the original four fields
    // only. Absent must stay absent — reading it as 0 would draw an epic that shrank to nothing.
    const legacyBreakdown = {
      ...historyWithSizes,
      points: [
        {
          ...historyWithSizes.points[0],
          featureBreakdown: [
            {
              referenceId: "EPIC-A",
              name: "Checkout",
              completion: 25,
              likelihood: 80,
            },
          ],
        },
      ],
    };
    const { client } = getDeliveryClient([
      deliveryVersionResponse(supportedDeliveryVersion),
      historyResponseOf(legacyBreakdown),
    ]);

    const result = await client.getDeliveryMetricsHistory(42);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("Expected the legacy payload to parse");
    }
    const epic = result.value.points[0].featureBreakdown[0];
    expect(epic.totalItems).toBeUndefined();
    expect(epic.isUsingDefaultSize).toBeUndefined();
  });

  it("blocks the call on a server that is not newer than the baseline", async () => {
    const { client, fetchMock } = getDeliveryClient([
      deliveryVersionResponse(deliveryBaselineVersion),
    ]);

    const result = await client.getDeliveryMetricsHistory(42);

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("Expected an unsupported-server error result");
    }
    expect(result.error.category).toBe("misconfigured");
    expect(result.error.reason).toContain("deliveryMetricsHistory");
    expect(result.error.reason.toLowerCase()).toContain("upgrade lighthouse");
    expect(getDeliveryFeatureCall(fetchMock)).toBeUndefined();
  });

  it("proceeds on a dev/unparseable server version", async () => {
    const { client, fetchMock } = getDeliveryClient([
      deliveryVersionResponse("DEV"),
      historyResponseOf(historyWithSizes),
    ]);

    const result = await client.getDeliveryMetricsHistory(42);

    expect(result.ok).toBe(true);
    expect(getDeliveryFeatureCall(fetchMock)?.url).toContain(
      "/metrics-history",
    );
  });

  it("summarises a day to one row, counting its epics", () => {
    const rows = summariseDeliveryMetricsHistory(historyWithSizes);

    expect(rows).toEqual([
      {
        date: "2026-06-01T00:00:00Z",
        totalWork: 20,
        doneWork: 4,
        remainingWork: 16,
        epicCount: 2,
        estimatedItemCount: 6,
        likelihoodPercentage: 70,
      },
    ]);
  });

  it("drops the breakdown and the distribution, which are what make the payload big", () => {
    const [row] = summariseDeliveryMetricsHistory(historyWithSizes);

    expect(row).not.toHaveProperty("featureBreakdown");
    expect(row).not.toHaveProperty("whenDistribution");
  });

  it("summarises an empty history to no rows", () => {
    expect(
      summariseDeliveryMetricsHistory({
        deliveryDate: "2026-06-30T00:00:00Z",
        firstSnapshotDate: null,
        points: [],
      }),
    ).toEqual([]);
  });
});

describe("createLighthouseClient over-time series", () => {
  // Both surfaces ship in the same server release, so they share this baseline.
  const overTimeBaselineVersion = "v26.7.11.4";
  const supportedOverTimeVersion = "v26.7.12.0";

  const percentiles = [
    {
      recordedAt: "2026-01-01",
      metricType: "CycleTime",
      p50: 4,
      p70: 7,
      p85: 11,
      p95: 16,
    },
  ];
  const limits = [{ recordedAt: "2026-01-01", unpl: 19, average: 12, lnpl: 5 }];

  const overTimeVersionResponse = (value: string): MockResponse => ({
    ok: true,
    status: 200,
    text: async () => value,
    json: async () => value,
  });

  const payloadResponse = (payload: unknown): MockResponse => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  });

  const getOverTimeClient = (
    responses: readonly MockResponse[],
  ): {
    readonly client: ReturnType<typeof createLighthouseClient>;
    readonly fetchMock: FetchMock;
  } => {
    const fetchMock = getFetchSequenceMock(responses);
    const client = createLighthouseClient(
      {
        connection: {
          kind: "explicit",
          lighthouseUrl: "http://localhost:5000",
        },
      },
      { fetch: fetchMock.fetch },
    );
    return { client, fetchMock };
  };

  const getOverTimeFeatureCall = (
    fetchMock: FetchMock,
  ): FetchCall | undefined =>
    fetchMock.calls.find((call) => !call.url.endsWith("/v1/version/current"));

  const range = { startDate: "2026-01-01", endDate: "2026-03-31" };

  it("sends the cycle-time horizon and family on the team percentiles series", async () => {
    const { client, fetchMock } = getOverTimeClient([
      overTimeVersionResponse(supportedOverTimeVersion),
      payloadResponse(percentiles),
    ]);

    const result = await client.getTeamPercentilesOverTime(
      3,
      range,
      "CycleTime",
      60,
    );

    expect(result).toEqual({ ok: true, value: percentiles });
    expect(getOverTimeFeatureCall(fetchMock)?.url).toBe(
      "http://localhost:5000/api/v1/teams/3/metrics/percentiles-over-time?startDate=2026-01-01&endDate=2026-03-31&metricType=CycleTime&horizon=60",
    );
  });

  it("omits the family and horizon entirely when they are not given, so the server default stands", async () => {
    const { client, fetchMock } = getOverTimeClient([
      overTimeVersionResponse(supportedOverTimeVersion),
      payloadResponse(percentiles),
    ]);

    await client.getPortfolioPercentilesOverTime(7, range);

    expect(getOverTimeFeatureCall(fetchMock)?.url).toBe(
      "http://localhost:5000/api/v1/portfolios/7/metrics/percentiles-over-time?startDate=2026-01-01&endDate=2026-03-31",
    );
  });

  it("sends the family on the team process-behaviour series", async () => {
    const { client, fetchMock } = getOverTimeClient([
      overTimeVersionResponse(supportedOverTimeVersion),
      payloadResponse(limits),
    ]);

    const result = await client.getTeamProcessBehaviorOverTime(
      3,
      range,
      "Arrivals",
    );

    expect(result).toEqual({ ok: true, value: limits });
    expect(getOverTimeFeatureCall(fetchMock)?.url).toBe(
      "http://localhost:5000/api/v1/teams/3/metrics/process-behavior-over-time?startDate=2026-01-01&endDate=2026-03-31&type=Arrivals",
    );
  });

  it("sends the portfolio-only Feature Size family on the portfolio series", async () => {
    const { client, fetchMock } = getOverTimeClient([
      overTimeVersionResponse(supportedOverTimeVersion),
      payloadResponse(limits),
    ]);

    await client.getPortfolioProcessBehaviorOverTime(7, range, "FeatureSize");

    expect(getOverTimeFeatureCall(fetchMock)?.url).toBe(
      "http://localhost:5000/api/v1/portfolios/7/metrics/process-behavior-over-time?startDate=2026-01-01&endDate=2026-03-31&type=FeatureSize",
    );
  });

  const overTimeGatedCalls: ReadonlyArray<{
    readonly name: string;
    readonly run: (
      client: ReturnType<typeof createLighthouseClient>,
    ) => Promise<{
      readonly ok: boolean;
      readonly error?: { readonly category: string; readonly reason: string };
    }>;
  }> = [
    {
      name: "getTeamPercentilesOverTime",
      run: (client) => client.getTeamPercentilesOverTime(3),
    },
    {
      name: "getPortfolioPercentilesOverTime",
      run: (client) => client.getPortfolioPercentilesOverTime(7),
    },
    {
      name: "getTeamProcessBehaviorOverTime",
      run: (client) => client.getTeamProcessBehaviorOverTime(3),
    },
    {
      name: "getPortfolioProcessBehaviorOverTime",
      run: (client) => client.getPortfolioProcessBehaviorOverTime(7),
    },
  ];

  for (const gated of overTimeGatedCalls) {
    it(`refuses ${gated.name} on a server at the baseline version`, async () => {
      const { client, fetchMock } = getOverTimeClient([
        overTimeVersionResponse(overTimeBaselineVersion),
      ]);

      const result = await gated.run(client);

      expect(result.ok).toBe(false);
      // The gate must short-circuit BEFORE the request, or an older server
      // answers 404 and the caller cannot tell "too old" from "no data".
      expect(getOverTimeFeatureCall(fetchMock)).toBeUndefined();
    });
  }
});
