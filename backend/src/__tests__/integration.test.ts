import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import app from "../app.js";
import { EVIDENCE_BUCKET, getSupabaseAdminClient } from "../lib/supabase.js";
import {
  generateChatCompletion,
  getConfiguredFreeModel,
} from "../services/openrouter.service.js";

const runSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const userAEmail = `roottrace.test.a.${runSuffix}@example.com`;
const userBEmail = `roottrace.test.b.${runSuffix}@example.com`;
const testPassword = "RootTraceTest#2026!";

let userAId = "";
let userBId = "";
let tokenA = "";
let tokenB = "";
let investigationId = "";
let uploadedEvidenceId = "";
let uploadedFilePath = "";
let entityAId = "";
let entityBId = "";
let reportId = "";

describe("RootTrace End-to-End Integration Suite", () => {
  beforeAll(async () => {
    const admin = getSupabaseAdminClient();
    const { data: createdA, error: errA } = await admin.auth.admin.createUser({
      email: userAEmail,
      password: testPassword,
      email_confirm: true,
      user_metadata: { full_name: "Test User A" },
    });
    if (errA || !createdA.user) {
      throw new Error(`Failed to create test user A: ${errA?.message}`);
    }
    userAId = createdA.user.id;

    const { data: createdB, error: errB } = await admin.auth.admin.createUser({
      email: userBEmail,
      password: testPassword,
      email_confirm: true,
      user_metadata: { full_name: "Test User B" },
    });
    if (errB || !createdB.user) {
      throw new Error(`Failed to create test user B: ${errB?.message}`);
    }
    userBId = createdB.user.id;
  }, 30000);

  afterAll(async () => {
    const admin = getSupabaseAdminClient();
    if (uploadedFilePath) {
      await admin.storage
        .from(EVIDENCE_BUCKET)
        .remove([uploadedFilePath])
        .catch(() => undefined);
    }
    if (userAId) {
      await admin.auth.admin.deleteUser(userAId).catch(() => undefined);
    }
    if (userBId) {
      await admin.auth.admin.deleteUser(userBId).catch(() => undefined);
    }
  }, 30000);

  it("1. Health check verifies Supabase connection and free OpenRouter config", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.database).toBe("connected");
    expect(res.body.openrouterConfigured).toBe(true);
    expect(String(res.body.openrouterModel)).toMatch(/:free$/);
  });

  it("1b. CORS preflight allows https://roottrace-frontend.vercel.app", async () => {
    const res = await request(app)
      .options("/api/investigations")
      .set("Origin", "https://roottrace-frontend.vercel.app")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "authorization,content-type");
    expect(res.status).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe(
      "https://roottrace-frontend.vercel.app"
    );
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("2. Rejects unauthenticated requests to protected endpoints", async () => {
    const res = await request(app).get("/api/investigations");
    expect(res.status).toBe(401);
  });

  it("3. Logs in both test users via Supabase Auth and verifies profile", async () => {
    const loginA = await request(app)
      .post("/api/auth/login")
      .send({ email: userAEmail, password: testPassword });
    expect(loginA.status).toBe(200);
    expect(loginA.body.session?.access_token).toBeTruthy();
    tokenA = loginA.body.session.access_token;

    const loginB = await request(app)
      .post("/api/auth/login")
      .send({ email: userBEmail, password: testPassword });
    expect(loginB.status).toBe(200);
    tokenB = loginB.body.session.access_token;

    const meRes = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${tokenA}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe(userAEmail);

    const profRes = await request(app)
      .patch("/api/auth/profile")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ full_name: "Test User A Updated" });
    expect(profRes.status).toBe(200);
    expect(profRes.body.profile.full_name).toBe("Test User A Updated");
  });

  it("4. Investigation CRUD (create, list, get, update)", async () => {
    const createRes = await request(app)
      .post("/api/investigations")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        title: "Checkout API 504 Gateway Timeout",
        category: "Performance",
        severity: "High",
        language: "TypeScript",
        environment: "Production",
        description:
          "Requests to /api/checkout time out after 5000ms during catalog sync.",
        tags: ["api", "timeout"],
      });
    expect(createRes.status).toBe(201);
    investigationId = createRes.body.investigation.id;
    expect(investigationId).toBeTruthy();

    const listRes = await request(app)
      .get("/api/investigations")
      .set("Authorization", `Bearer ${tokenA}`);
    expect(listRes.status).toBe(200);
    expect(
      listRes.body.investigations.some(
        (i: { id: string }) => i.id === investigationId
      )
    ).toBe(true);

    const patchRes = await request(app)
      .patch(`/api/investigations/${investigationId}`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ severity: "Critical" });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.investigation.severity).toBe("Critical");
  });

  it("5. Evidence upload to private bucket roottrace-evidence, text extraction, signed URL & download", async () => {
    const textRes = await request(app)
      .post(`/api/investigations/${investigationId}/evidence`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        evidence_type: "log",
        title: "Gateway error trace",
        content:
          "ERROR checkout-api: pool_wait_ms=4900 active_connections=40 max_connections=40",
      });
    expect(textRes.status).toBe(201);

    const fileContent = Buffer.from(
      "2026-12-04T09:00:00Z ERROR db-pool exhausted: waiting=1248 active=40/40\n"
    );
    const uploadRes = await request(app)
      .post(`/api/investigations/${investigationId}/evidence/uploads`)
      .set("Authorization", `Bearer ${tokenA}`)
      .attach("files", fileContent, {
        filename: "pool-error.log",
        contentType: "text/plain",
      });

    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.count).toBe(1);
    uploadedEvidenceId = uploadRes.body.evidence[0].id;
    uploadedFilePath = uploadRes.body.evidence[0].file_path;
    expect(uploadedFilePath).toContain(`${userAId}/${investigationId}/`);
    expect(uploadRes.body.evidence[0].content).toContain("db-pool exhausted");

    const signedRes = await request(app)
      .get(
        `/api/investigations/${investigationId}/evidence/${uploadedEvidenceId}/file?mode=url`
      )
      .set("Authorization", `Bearer ${tokenA}`);
    expect(signedRes.status).toBe(200);
    expect(signedRes.body.signedUrl).toContain("http");

    const dlRes = await request(app)
      .get(
        `/api/investigations/${investigationId}/evidence/${uploadedEvidenceId}/file`
      )
      .set("Authorization", `Bearer ${tokenA}`);
    expect(dlRes.status).toBe(200);
    expect(dlRes.text).toContain("db-pool exhausted");
  }, 20000);

  it("6. OpenRouter free model responds and Investigation Chat persists history", async () => {
    const model = getConfiguredFreeModel();
    expect(model.endsWith(":free")).toBe(true);

    const direct = await generateChatCompletion([
      { role: "user", content: "Reply with the single word: OK" },
    ]);
    expect(direct.content.length).toBeGreaterThan(0);

    const chatRes = await request(app)
      .post(`/api/investigations/${investigationId}/chat`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        message:
          "Based on the uploaded log evidence, what is saturating the database?",
      });
    expect(chatRes.status).toBe(201);
    expect(chatRes.body.userMessage.role).toBe("user");
    expect(chatRes.body.assistantMessage.role).toBe("assistant");
    expect(chatRes.body.assistantMessage.content.length).toBeGreaterThan(10);

    const historyRes = await request(app)
      .get(`/api/investigations/${investigationId}/chat`)
      .set("Authorization", `Bearer ${tokenA}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.messages.length).toBeGreaterThanOrEqual(2);
  }, 45000);

  it("7. Explorer entities, relationships, possible causes, solutions, verification steps & reports", async () => {
    const ent1 = await request(app)
      .post(`/api/investigations/${investigationId}/explorer/entities`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        name: "Checkout API",
        entity_type: "system",
        description: "Handles /api/checkout requests",
      });
    expect(ent1.status).toBe(201);
    entityAId = ent1.body.entity.id;

    const ent2 = await request(app)
      .post(`/api/investigations/${investigationId}/explorer/entities`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        name: "Postgres Pool",
        entity_type: "system",
        description: "Shared 40-connection pool",
      });
    expect(ent2.status).toBe(201);
    entityBId = ent2.body.entity.id;

    const rel = await request(app)
      .post(`/api/investigations/${investigationId}/explorer/relationships`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        source_entity_id: entityAId,
        target_entity_id: entityBId,
        relationship_type: "waits_on",
        description: "Checkout API blocks waiting on Postgres Pool",
      });
    expect(rel.status).toBe(201);

    const cause = await request(app)
      .post(`/api/investigations/${investigationId}/causes`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        title: "Connection pool exhaustion",
        explanation: "Active connections hit 40/40",
        confidence: 90,
        rank: 1,
        is_root_cause: true,
      });
    expect(cause.status).toBe(201);

    const sol = await request(app)
      .post(`/api/investigations/${investigationId}/solutions`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        cause_id: cause.body.cause.id,
        title: "Increase pool size & isolate sync",
        description: "Raise max pool size and separate catalog sync workers.",
      });
    expect(sol.status).toBe(201);

    const step = await request(app)
      .post(`/api/investigations/${investigationId}/checks`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        solution_id: sol.body.solution.id,
        description: "Verify p95 checkout latency < 800ms",
      });
    expect(step.status).toBe(201);

    const rep = await request(app)
      .post(`/api/investigations/${investigationId}/reports/generate`)
      .set("Authorization", `Bearer ${tokenA}`);
    expect(rep.status).toBe(201);
    reportId = rep.body.report.id;
    expect(reportId).toBeTruthy();
  }, 20000);

  it("8. RLS Security: User B cannot access User A's investigation, evidence, chat, or reports", async () => {
    const invRes = await request(app)
      .get(`/api/investigations/${investigationId}`)
      .set("Authorization", `Bearer ${tokenB}`);
    expect(invRes.status).toBe(404);

    const evRes = await request(app)
      .get(`/api/investigations/${investigationId}/evidence`)
      .set("Authorization", `Bearer ${tokenB}`);
    expect(evRes.status).toBe(404);

    const chatRes = await request(app)
      .get(`/api/investigations/${investigationId}/chat`)
      .set("Authorization", `Bearer ${tokenB}`);
    expect(chatRes.status).toBe(404);

    const repRes = await request(app)
      .get(`/api/investigations/${investigationId}/reports`)
      .set("Authorization", `Bearer ${tokenB}`);
    expect(repRes.status).toBe(200);
    expect(repRes.body.reports).toEqual([]);
  });

  it("9. Cleanup: deletes test evidence and test investigation", async () => {
    const delEv = await request(app)
      .delete(
        `/api/investigations/${investigationId}/evidence/${uploadedEvidenceId}`
      )
      .set("Authorization", `Bearer ${tokenA}`);
    expect(delEv.status).toBe(200);
    uploadedFilePath = "";

    const delInv = await request(app)
      .delete(`/api/investigations/${investigationId}`)
      .set("Authorization", `Bearer ${tokenA}`);
    expect(delInv.status).toBe(200);
  });
});

