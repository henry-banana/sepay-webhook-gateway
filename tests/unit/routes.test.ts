import assert from "node:assert/strict";
import test from "node:test";
import { loadRoutes, selectRoute, type RouteConfig } from "../../src/routes/routes";

const route: RouteConfig = {
  name: "tickefy",
  paymentCodePrefix: "TKF",
  targetUrl: "https://tickefy.example.com/api/payments/callback",
  profile: "tickefy-payment-callback",
  signingSecret: "secret",
  timeoutMs: 5000,
  maxAttempts: 4,
  allowMoneyOut: false,
  allowContentFallback: false
};

test("selectRoute_whenCodeMatchesPrefix_thenReturnsRoute", () => {
  const result = selectRoute(
    { paymentCode: "TKF20260627001", content: "ignored" },
    [route]
  );

  assert.equal(result.route?.name, "tickefy");
  assert.equal(result.paymentCode, "TKF20260627001");
});

test("selectRoute_whenNoCodeAndFallbackDisabled_thenNoRoute", () => {
  const result = selectRoute(
    { paymentCode: null, content: "TKF20260627001 chuyen tien" },
    [route]
  );

  assert.equal(result.route, null);
  assert.equal(result.paymentCode, null);
});

test("selectRoute_whenNoCodeAndFallbackEnabled_thenExtractsFromContent", () => {
  const fallbackRoute = { ...route, allowContentFallback: true };
  const result = selectRoute(
    { paymentCode: null, content: "Thanh toan TKF20260627001 cam on" },
    [fallbackRoute]
  );

  assert.equal(result.route?.name, "tickefy");
  assert.equal(result.paymentCode, "TKF20260627001");
});

test("loadRoutes_whenRoutesJsonConfigured_thenParsesRoute", () => {
  const routes = loadRoutes({
    ROUTES_JSON: JSON.stringify([
      {
        name: "sample",
        paymentCodePrefix: "SPY",
        targetUrl: "https://example.com/sepay",
        profile: "normalized",
        signingSecret: "secret"
      }
    ])
  } as NodeJS.ProcessEnv);

  assert.equal(routes.length, 1);
  assert.equal(routes[0]?.name, "sample");
  assert.equal(routes[0]?.profile, "normalized");
});
