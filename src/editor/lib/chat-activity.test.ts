import assert from "node:assert/strict";
import test from "node:test";
import {
  formatThinkingDuration,
  isConnectErrorCode,
  mapApprovalSpecToKokonut,
  mapConnectErrorToKokonut,
  mapTurnStepsToKokonut,
  mapTurnToThinkingProps,
  mapTurnToolCallsToKokonut,
  type NormalizedTurnLike,
} from "./chat-activity";

test("mapTurnToThinkingProps detects active thinking and mode-specific cycling texts", () => {
  const planTurn: NormalizedTurnLike = {
    id: "turn-plan-1",
    mode: "plan",
    status: "thinking",
    attempts: [
      {
        index: 1,
        status: "thinking",
        events: [
          {
            type: "thinking",
            active: true,
            summary: "Evaluating layout structure",
            charCount: 420,
            estTokens: 105,
            rawRef: "reason-1",
          },
          { type: "usage", tps: 42.5, outTok: 120 },
        ],
      },
    ],
  };

  const res = mapTurnToThinkingProps(planTurn);
  assert.equal(res.active, true);
  assert.equal(res.showWaitingFallback, false);
  assert.equal(res.hasTrace, true);
  assert.equal(res.texts[0], "Planning...");
  assert.equal(res.tps, 42.5);
  assert.equal(res.rawRef, "reason-1");
});

test("mapTurnToThinkingProps activates waiting fallback when turn is running with no events yet", () => {
  const turn: NormalizedTurnLike = {
    id: "turn-wait",
    mode: "fix",
    status: "thinking",
    attempts: [{ index: 1, status: "thinking", events: [] }],
  };

  const res = mapTurnToThinkingProps(turn);
  assert.equal(res.active, true);
  assert.equal(res.showWaitingFallback, true);
  assert.equal(res.hasTrace, false);
  assert.equal(res.texts[0], "Diagnosing...");
});

test("mapTurnStepsToKokonut maps step statuses and detail lines cleanly", () => {
  const turn: NormalizedTurnLike = {
    id: "turn-steps",
    status: "working",
    attempts: [
      {
        index: 1,
        status: "working",
        events: [
          { id: "s1", type: "step", label: "Inspecting workspace", status: "done" },
          {
            id: "s2",
            type: "step",
            label: "Writing components",
            status: "running",
            detail: "src/App.tsx\nsrc/components/Hero.tsx",
          },
          { id: "s3", type: "step", label: "Verify preview", status: "failed" },
          { id: "s4", type: "step", label: "Save checkpoint", status: "pending" },
        ],
      },
    ],
  };

  const mapped = mapTurnStepsToKokonut(turn);
  assert.equal(mapped.length, 4);
  assert.equal(mapped[0].status, "done");
  assert.equal(mapped[1].status, "running");
  assert.deepEqual(mapped[1].detail, ["src/App.tsx", "src/components/Hero.tsx"]);
  assert.equal(mapped[2].status, "error");
  assert.equal(mapped[3].status, "pending");
});

test("mapTurnToolCallsToKokonut maps running, done, failed, and denied states", () => {
  const turn: NormalizedTurnLike = {
    id: "turn-tools",
    status: "working",
    attempts: [
      {
        index: 1,
        status: "working",
        events: [
          {
            id: "tc1",
            type: "tool_call",
            tool: "web_search",
            status: "done",
            argsSummary: "tailwind v4 ring utilities",
            resultSummary: "6 results",
          },
          {
            id: "tc2",
            type: "tool_call",
            tool: "read_file",
            status: "running",
            argsSummary: "src/App.tsx",
          },
          {
            id: "tc3",
            type: "tool_call",
            tool: "compile_check",
            status: "failed",
            argsSummary: "src/index.tsx",
            error: "Unexpected token",
          },
          {
            id: "tc4",
            type: "tool_call",
            tool: "delete_branch",
            status: "denied",
            argsSummary: "experiment-1",
          },
        ],
      },
    ],
  };

  const mapped = mapTurnToolCallsToKokonut(turn);
  assert.equal(mapped.length, 4);
  assert.equal(mapped[0].state, "output-available");
  assert.equal(mapped[0].done, "Searched the web");
  assert.equal(mapped[0].result, "6 results");
  assert.equal(mapped[1].state, "input-available");
  assert.equal(mapped[1].running, "Reading");
  assert.equal(mapped[2].state, "output-error");
  assert.equal(mapped[2].error, "Unexpected token");
  assert.equal(mapped[3].state, "output-denied");
});

test("mapApprovalSpecToKokonut preserves destructive flag and formats impact items", () => {
  const destructiveCall = mapApprovalSpecToKokonut({
    id: "app-1",
    title: "Reset Workspace Files",
    toolName: "VFS Reset",
    riskLevel: "destructive",
    summary: "Replace all workspace files with the starter boilerplate.",
    impactItems: ["Replaces 12 workspace files", "Saves an automatic checkpoint first"],
  });

  assert.equal(destructiveCall.destructive, true);
  assert.equal(destructiveCall.tool, "vfs_reset");
  assert.equal(destructiveCall.state, "approval-requested");
  assert.deepEqual(destructiveCall.input, {
    impact: "Replaces 12 workspace files",
    safety: "Saves an automatic checkpoint first",
  });

  const safeCall = mapApprovalSpecToKokonut({
    id: "app-2",
    title: "Edit file",
    tool: "write_file",
    riskLevel: "medium",
    input: { path: "src/App.tsx", changes: "+12 -3" },
    reason: "Update header spacing.",
  });

  assert.equal(safeCall.destructive, false);
  assert.equal(safeCall.tool, "write_file");
  assert.deepEqual(safeCall.input, { path: "src/App.tsx", changes: "+12 -3" });
});

test("mapConnectErrorToKokonut handles NO_PROVIDER_KEY, LOCAL_RUNTIME_OFFLINE, and ignores non-connect errors", () => {
  assert.equal(isConnectErrorCode("NO_PROVIDER_KEY"), true);
  assert.equal(isConnectErrorCode("LOCAL_RUNTIME_OFFLINE"), true);
  assert.equal(isConnectErrorCode("COMPILE_GATE_FAILED"), false);

  const missingKeyTurn: NormalizedTurnLike = {
    id: "turn-key",
    status: "failed",
    model: { id: "anthropic/claude-sonnet-4", provider: "openrouter" },
    attempts: [
      {
        index: 1,
        status: "failed",
        events: [
          {
            type: "error",
            code: "NO_PROVIDER_KEY",
            providerName: "OpenRouter",
            humanMessage: "Add an API key for OpenRouter.",
          },
        ],
      },
    ],
  };
  const keyModel = mapConnectErrorToKokonut(missingKeyTurn, {
    type: "openrouter",
    providerName: "OpenRouter",
    isLocal: false,
  });
  assert.ok(keyModel);
  assert.equal(keyModel.app, "OpenRouter");
  assert.equal(keyModel.isLocal, false);
  assert.equal(keyModel.scopes.some((s) => s.denied), true);

  const offlineTurn: NormalizedTurnLike = {
    id: "turn-local",
    status: "failed",
    attempts: [
      {
        index: 1,
        status: "failed",
        events: [
          {
            type: "error",
            code: "LOCAL_RUNTIME_OFFLINE",
            providerName: "LM Studio",
            endpointUrl: "http://localhost:1234",
          },
        ],
      },
    ],
  };
  const localModel = mapConnectErrorToKokonut(offlineTurn, {
    type: "lmstudio",
    providerName: "LM Studio",
    isLocal: true,
    endpointUrl: "http://localhost:1234",
  });
  assert.ok(localModel);
  assert.equal(localModel.isLocal, true);
  assert.equal(localModel.target, "http://localhost:1234");

  const compileErrTurn: NormalizedTurnLike = {
    id: "turn-compile",
    status: "failed",
    attempts: [
      {
        index: 1,
        status: "failed",
        events: [{ type: "error", code: "COMPILE_GATE_FAILED" }],
      },
    ],
  };
  assert.equal(mapConnectErrorToKokonut(compileErrTurn), null);
});

test("formatThinkingDuration formats ms, seconds, and minutes cleanly", () => {
  assert.equal(formatThinkingDuration(450), "450ms");
  assert.equal(formatThinkingDuration(3200), "3.2s");
  assert.equal(formatThinkingDuration(125000), "2m 5s");
});
