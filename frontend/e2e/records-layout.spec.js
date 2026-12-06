import { test, expect } from "@playwright/test";
import { FAMILIES, allMetrics } from "../src/records/recordData.js";

const ROUTES = { player: "player-seasons", game: "single-games", team: "team-seasons", teamgame: "team-games" };

test("every metric the page offers answers from the live API with records", async ({ request }) => {
  test.setTimeout(120_000);
  const API = "http://localhost:3000/api/seasons/2025/records";
  for (const family of FAMILIES) {
    for (const metric of allMetrics(family.key)) {
      const response = await request.get(`${API}/${ROUTES[family.key]}?metric=${metric.key}`);
      expect(response.status(), `${family.key} ${metric.key}`).toBe(200);
      const body = await response.json();
      expect(body.group, `${family.key} ${metric.key}`).toBe(metric.group);
      expect(body.records.length, `${family.key} ${metric.key}`).toBeGreaterThan(0);
    }
  }
});
