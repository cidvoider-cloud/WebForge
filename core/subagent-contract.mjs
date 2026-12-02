/**
 * WebForge v2 Core — Contracted Sub-Agent Orchestrator & Merge Gate (R5)
 * Strictly stack-agnostic: zero framework, bundler, or package-manager references.
 *
 * Prevents multi-agent drift and competing stacks inside one project:
 *   1. Sequential by default on low/medium reliability profiles; parallel only on high + opt-in.
 *   2. Every multi-agent run requires an explicit written contract declaring single-writer `ownedPaths`.
 *   3. Each agent receives strictly filtered, budget-capped context scoped to its contract.
 *   4. Merge gate rejects out-of-scope writes, locked-file mutations, write conflicts,
 *      disallowed extensions, and one-stack violations BEFORE mutating the candidate buffer.
 */

import { createNormalizedDiagnostic, SEVERITIES, MODEL_TIERS } from './types.mjs';
import { dedupeDiagnostics, countErrorDiagnostics } from './diagnostics.mjs';
import { getReliabilityProfile } from './model-profiles.mjs';

export const DEFAULT_AGENT_CONTEXT_CHARS = 6000;

export function normalizeContractPath(rawPath = '') {
  const cleaned = String(rawPath || '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .trim();
  if (!cleaned || cleaned.startsWith('/') || cleaned.includes('..') || cleaned.includes('\0')) {
    return null;
  }
  return cleaned;
}

/**
 * Determines whether parallel execution is permitted for a turn.
 * Low and medium reliability tiers always run sequentially (R5).
 */
export function shouldRunParallelSubAgents({
  modelTier = MODEL_TIERS.LOW,
  userOptIn = false,
  taskCount = 0,
} = {}) {
  const profile = getReliabilityProfile(modelTier);
  if (!userOptIn) {
    return { parallel: false, mode: 'sequential', reason: 'USER_OPT_IN_OFF' };
  }
  if (!profile.allowParallelAgents) {
    return { parallel: false, mode: 'sequential', reason: `TIER_${String(profile.tier).toUpperCase()}_SEQUENTIAL_DEFAULT` };
  }
  if (Number(taskCount) <= 1) {
    return { parallel: false, mode: 'sequential', reason: 'SINGLE_TASK' };
  }
  return { parallel: true, mode: 'parallel', reason: 'HIGH_TIER_CONTRACTED_PARALLEL' };
}

/**
 * Builds a normalized written Sub-Agent Contract bound to a single active Stack Profile.
 */
export function createSubAgentContract({
  contractId = '',
  stackId = '',
  allowedExtensions = [],
  lockedPaths = [],
  maxContextCharsPerAgent = DEFAULT_AGENT_CONTEXT_CHARS,
  tasks = [],
} = {}) {
  const normLocked = Array.from(
    new Set((Array.isArray(lockedPaths) ? lockedPaths : []).map(normalizeContractPath).filter(Boolean))
  );
  const normExts = Array.from(
    new Set(
      (Array.isArray(allowedExtensions) ? allowedExtensions : [])
        .map((e) => String(e || '').toLowerCase().trim())
        .filter((e) => e.startsWith('.'))
    )
  );

  const normTasks = (Array.isArray(tasks) ? tasks : []).map((t, idx) => ({
    agentId: String(t?.agentId || `agent-${idx + 1}`).trim(),
    role: String(t?.role || 'worker').trim(),
    objective: String(t?.objective || '').trim(),
    ownedPaths: Array.from(
      new Set((Array.isArray(t?.ownedPaths) ? t.ownedPaths : []).map(normalizeContractPath).filter(Boolean))
    ),
    readOnlyPaths: Array.from(
      new Set((Array.isArray(t?.readOnlyPaths) ? t.readOnlyPaths : []).map(normalizeContractPath).filter(Boolean))
    ),
  }));

  return Object.freeze({
    contractId: String(contractId || `contract-${Date.now().toString(36)}`),
    stackId: String(stackId || '').trim(),
    allowedExtensions: Object.freeze(normExts),
    lockedPaths: Object.freeze(normLocked),
    maxContextCharsPerAgent: Math.max(800, Number(maxContextCharsPerAgent) || DEFAULT_AGENT_CONTEXT_CHARS),
    tasks: Object.freeze(normTasks.map((t) => Object.freeze({
      ...t,
      ownedPaths: Object.freeze(t.ownedPaths),
      readOnlyPaths: Object.freeze(t.readOnlyPaths),
    }))),
  });
}

/**
 * Validates a Sub-Agent Contract before any agent is allowed to execute.
 * Enforces single-writer ownership, locked-path immutability, and valid stack binding.
 */
export function validateSubAgentContract(contract) {
  const diagnostics = [];
  if (!contract || typeof contract !== 'object') {
    return {
      valid: false,
      diagnostics: [
        createNormalizedDiagnostic({
          file: '<contract>',
          code: 'CONTRACT_INVALID',
          message: 'Sub-agent contract must be an object',
          severity: SEVERITIES.ERROR,
          source: 'merge',
        }),
      ],
    };
  }

  if (!contract.stackId) {
    diagnostics.push(
      createNormalizedDiagnostic({
        file: '<contract>',
        code: 'CONTRACT_MISSING_STACK',
        message: 'Sub-agent contract must declare a single active stackId',
        severity: SEVERITIES.ERROR,
        source: 'merge',
      })
    );
  }

  const tasks = Array.isArray(contract.tasks) ? contract.tasks : [];
  if (!tasks.length) {
    diagnostics.push(
      createNormalizedDiagnostic({
        file: '<contract>',
        code: 'CONTRACT_EMPTY_TASKS',
        message: 'Sub-agent contract requires at least one task',
        severity: SEVERITIES.ERROR,
        source: 'merge',
      })
    );
  }

  const lockedSet = new Set(Array.isArray(contract.lockedPaths) ? contract.lockedPaths : []);
  const seenAgentIds = new Set();
  const ownerByPath = new Map();

  for (const task of tasks) {
    const id = String(task?.agentId || '').trim();
    if (!id) {
      diagnostics.push(
        createNormalizedDiagnostic({
          file: '<contract>',
          code: 'CONTRACT_MISSING_AGENT_ID',
          message: 'Every sub-agent task requires a non-empty agentId',
          severity: SEVERITIES.ERROR,
          source: 'merge',
        })
      );
      continue;
    }
    if (seenAgentIds.has(id)) {
      diagnostics.push(
        createNormalizedDiagnostic({
          file: '<contract>',
          code: 'CONTRACT_DUPLICATE_AGENT_ID',
          message: `Duplicate agentId "${id}" in sub-agent contract`,
          severity: SEVERITIES.ERROR,
          source: 'merge',
        })
      );
    }
    seenAgentIds.add(id);

    const owned = Array.isArray(task.ownedPaths) ? task.ownedPaths : [];
    if (!owned.length) {
      diagnostics.push(
        createNormalizedDiagnostic({
          file: '<contract>',
          code: 'CONTRACT_EMPTY_OWNERSHIP',
          message: `Sub-agent "${id}" must declare at least one owned file path`,
          severity: SEVERITIES.ERROR,
          source: 'merge',
        })
      );
    }

    for (const rawPath of owned) {
      const safePath = normalizeContractPath(rawPath);
      if (!safePath) {
        diagnostics.push(
          createNormalizedDiagnostic({
            file: String(rawPath || '<path>'),
            code: 'CONTRACT_UNSAFE_PATH',
            message: `Sub-agent "${id}" declared invalid path "${rawPath}"`,
            severity: SEVERITIES.ERROR,
            source: 'merge',
          })
        );
        continue;
      }

      if (lockedSet.has(safePath)) {
        diagnostics.push(
          createNormalizedDiagnostic({
            file: safePath,
            code: 'MERGE_LOCKED_PATH_OWNED',
            message: `Sub-agent "${id}" cannot claim ownership of locked path "${safePath}"`,
            severity: SEVERITIES.ERROR,
            source: 'merge',
          })
        );
      }

      if (ownerByPath.has(safePath)) {
        diagnostics.push(
          createNormalizedDiagnostic({
            file: safePath,
            code: 'MERGE_OVERLAPPING_OWNERSHIP',
            message: `Single-writer violation: "${safePath}" is claimed by both "${ownerByPath.get(safePath)}" and "${id}"`,
            severity: SEVERITIES.ERROR,
            source: 'merge',
          })
        );
      } else {
        ownerByPath.set(safePath, id);
      }
    }
  }

  return {
    valid: countErrorDiagnostics(diagnostics) === 0,
    diagnostics: dedupeDiagnostics(diagnostics),
  };
}

/**
 * Builds strictly filtered, budget-capped context for a single sub-agent task.
 * Guarantees the agent only sees its owned files + explicitly listed readOnlyPaths.
 */
export function buildFilteredAgentContext({
  contract,
  task,
  baseFiles = {},
  stackPromptPack = null,
} = {}) {
  const maxChars = Math.max(800, Number(contract?.maxContextCharsPerAgent) || DEFAULT_AGENT_CONTEXT_CHARS);
  const ownedPaths = Array.isArray(task?.ownedPaths) ? task.ownedPaths : [];
  const readOnlyPaths = Array.isArray(task?.readOnlyPaths) ? task.readOnlyPaths : [];

  const allowedReadSet = new Set([...ownedPaths, ...readOnlyPaths]);
  const visibleFiles = {};
  let usedChars = 0;
  let truncatedFiles = [];

  for (const filePath of allowedReadSet) {
    if (!Object.prototype.hasOwnProperty.call(baseFiles || {}, filePath)) continue;
    const raw = String(baseFiles[filePath] ?? '');
    const remaining = maxChars - usedChars;
    if (remaining <= 0) {
      truncatedFiles.push(filePath);
      continue;
    }
    if (raw.length <= remaining) {
      visibleFiles[filePath] = raw;
      usedChars += raw.length;
    } else {
      visibleFiles[filePath] = `${raw.slice(0, Math.max(120, remaining - 24))}\n/* ...truncated... */`;
      usedChars = maxChars;
      truncatedFiles.push(filePath);
    }
  }

  return {
    contractId: contract?.contractId || '',
    stackId: contract?.stackId || '',
    agentId: task?.agentId || '',
    role: task?.role || 'worker',
    objective: task?.objective || '',
    ownedPaths: [...ownedPaths],
    readOnlyPaths: [...readOnlyPaths],
    lockedPaths: [...(contract?.lockedPaths || [])],
    syntaxRules: String(stackPromptPack?.syntaxRules || ''),
    files: visibleFiles,
    contextChars: usedChars,
    maxContextChars: maxChars,
    truncatedFiles,
  };
}

function hasAllowedExtension(filePath, allowedExtensions = []) {
  if (!Array.isArray(allowedExtensions) || !allowedExtensions.length) return true;
  const lower = String(filePath || '').toLowerCase();
  return allowedExtensions.some((ext) => lower.endsWith(ext));
}

/**
 * Deterministic post-execution Merge Gate:
 *   - Enforces single-writer ownership per file
 *   - Rejects out-of-scope writes (e.g. a design agent writing a competing root script)
 *   - Rejects locked-path mutations and disallowed extensions
 *   - Runs the active Stack Profile's one-stack check + optional full compile/parse gate
 */
export async function mergeSubAgentOutputs({
  baseFiles = {},
  contract,
  agentResults = [],
  stackProfile = null,
  runStackGate = true,
} = {}) {
  const contractCheck = validateSubAgentContract(contract);
  if (!contractCheck.valid) {
    return {
      passed: false,
      mergedFiles: { ...baseFiles },
      acceptedWrites: [],
      rejectedWrites: [],
      diagnostics: contractCheck.diagnostics,
    };
  }

  const taskByAgentId = new Map(contract.tasks.map((t) => [t.agentId, t]));
  const lockedSet = new Set(contract.lockedPaths || []);
  const mergedFiles = { ...(baseFiles || {}) };
  const writtenBy = new Map();
  const acceptedWrites = [];
  const rejectedWrites = [];
  const diagnostics = [];

  for (const res of Array.isArray(agentResults) ? agentResults : []) {
    const agentId = String(res?.agentId || '').trim();
    const task = taskByAgentId.get(agentId);
    if (!task) {
      diagnostics.push(
        createNormalizedDiagnostic({
          file: '<merge>',
          code: 'MERGE_UNKNOWN_AGENT',
          message: `Received output from undeclared sub-agent "${agentId || '<anonymous>'}"`,
          severity: SEVERITIES.ERROR,
          source: 'merge',
        })
      );
      continue;
    }

    const ownedSet = new Set(task.ownedPaths);
    const emittedFiles = res?.files && typeof res.files === 'object' ? res.files : {};

    for (const [rawPath, content] of Object.entries(emittedFiles)) {
      const safePath = normalizeContractPath(rawPath);
      if (!safePath) {
        rejectedWrites.push({ agentId, path: rawPath, code: 'MERGE_UNSAFE_PATH' });
        diagnostics.push(
          createNormalizedDiagnostic({
            file: String(rawPath || '<path>'),
            code: 'MERGE_UNSAFE_PATH',
            message: `Sub-agent "${agentId}" attempted to write unsafe path "${rawPath}"`,
            severity: SEVERITIES.ERROR,
            source: 'merge',
          })
        );
        continue;
      }

      if (lockedSet.has(safePath)) {
        rejectedWrites.push({ agentId, path: safePath, code: 'MERGE_LOCKED_FILE_MUTATION' });
        diagnostics.push(
          createNormalizedDiagnostic({
            file: safePath,
            code: 'MERGE_LOCKED_FILE_MUTATION',
            message: `Sub-agent "${agentId}" attempted to mutate locked file "${safePath}"`,
            severity: SEVERITIES.ERROR,
            source: 'merge',
          })
        );
        continue;
      }

      if (!ownedSet.has(safePath)) {
        rejectedWrites.push({ agentId, path: safePath, code: 'MERGE_UNAUTHORIZED_WRITE' });
        diagnostics.push(
          createNormalizedDiagnostic({
            file: safePath,
            code: 'MERGE_UNAUTHORIZED_WRITE',
            message: `Sub-agent "${agentId}" wrote out-of-scope file "${safePath}" (owned: ${task.ownedPaths.join(', ')})`,
            severity: SEVERITIES.ERROR,
            source: 'merge',
          })
        );
        continue;
      }

      if (!hasAllowedExtension(safePath, contract.allowedExtensions)) {
        rejectedWrites.push({ agentId, path: safePath, code: 'MERGE_DISALLOWED_EXTENSION' });
        diagnostics.push(
          createNormalizedDiagnostic({
            file: safePath,
            code: 'MERGE_DISALLOWED_EXTENSION',
            message: `File "${safePath}" from sub-agent "${agentId}" violates stack allowed extensions (${contract.allowedExtensions.join(', ')})`,
            severity: SEVERITIES.ERROR,
            source: 'merge',
          })
        );
        continue;
      }

      if (writtenBy.has(safePath)) {
        rejectedWrites.push({ agentId, path: safePath, code: 'MERGE_WRITE_CONFLICT' });
        diagnostics.push(
          createNormalizedDiagnostic({
            file: safePath,
            code: 'MERGE_WRITE_CONFLICT',
            message: `Merge conflict on "${safePath}" between "${writtenBy.get(safePath)}" and "${agentId}"`,
            severity: SEVERITIES.ERROR,
            source: 'merge',
          })
        );
        continue;
      }

      if (typeof content !== 'string') {
        rejectedWrites.push({ agentId, path: safePath, code: 'MERGE_INVALID_CONTENT' });
        diagnostics.push(
          createNormalizedDiagnostic({
            file: safePath,
            code: 'MERGE_INVALID_CONTENT',
            message: `Sub-agent "${agentId}" emitted non-string content for "${safePath}"`,
            severity: SEVERITIES.ERROR,
            source: 'merge',
          })
        );
        continue;
      }

      writtenBy.set(safePath, agentId);
      mergedFiles[safePath] = content;
      acceptedWrites.push({ agentId, path: safePath, bytes: content.length });
    }
  }

  // Run the active Stack Profile's one-stack rule over merged files
  if (typeof stackProfile?.gate?.fileConventions?.oneStackCheck === 'function') {
    const oneStackDiags = stackProfile.gate.fileConventions.oneStackCheck(mergedFiles);
    if (Array.isArray(oneStackDiags) && oneStackDiags.length) {
      diagnostics.push(...oneStackDiags);
    }
  }

  // Optional full pre-commit stack gate verification before accepting the merge
  if (runStackGate && countErrorDiagnostics(diagnostics) === 0 && stackProfile?.gate) {
    if (typeof stackProfile.gate.compileProject === 'function') {
      const gateRes = await stackProfile.gate.compileProject(mergedFiles);
      if (gateRes && !gateRes.passed && Array.isArray(gateRes.diagnostics)) {
        diagnostics.push(...gateRes.diagnostics);
      }
    } else {
      for (const write of acceptedWrites) {
        const content = mergedFiles[write.path];
        const parsed = await stackProfile.gate.parse(write.path, content);
        if (parsed && !parsed.ok && Array.isArray(parsed.diagnostics)) {
          diagnostics.push(...parsed.diagnostics);
        }
        const impDiags = stackProfile.gate.resolveImports(write.path, content, mergedFiles);
        if (Array.isArray(impDiags) && impDiags.length) {
          diagnostics.push(...impDiags);
        }
      }
    }
  }

  const uniqueDiagnostics = dedupeDiagnostics(diagnostics);
  const passed = countErrorDiagnostics(uniqueDiagnostics) === 0;

  return {
    passed,
    mergedFiles: passed ? mergedFiles : { ...(baseFiles || {}) },
    acceptedWrites: passed ? acceptedWrites : [],
    rejectedWrites,
    diagnostics: uniqueDiagnostics,
  };
}

/**
 * Executes a validated Sub-Agent Contract either sequentially (default / low+medium tiers)
 * or in parallel (high tier + opt-in), applies the Merge Gate, and commits accepted writes
 * to `candidate` ONLY when the merge gate passes.
 */
export async function runContractedSubAgents({
  contract,
  baseFiles = {},
  candidate = null,
  stackProfile = null,
  modelTier = MODEL_TIERS.LOW,
  userOptIn = false,
  runAgent,
  runStackGate = true,
  signal = null,
  onEvent = null,
} = {}) {
  if (typeof runAgent !== 'function') {
    throw new TypeError('runContractedSubAgents requires a runAgent(agentContext, opts) callback');
  }

  const check = validateSubAgentContract(contract);
  if (!check.valid) {
    return {
      ok: false,
      mode: 'rejected',
      executionOrder: [],
      mergeResult: {
        passed: false,
        mergedFiles: { ...(baseFiles || {}) },
        acceptedWrites: [],
        rejectedWrites: [],
        diagnostics: check.diagnostics,
      },
    };
  }

  const policy = shouldRunParallelSubAgents({
    modelTier,
    userOptIn,
    taskCount: contract.tasks.length,
  });

  const snapshotBase = candidate ? candidate.snapshot() : { ...(baseFiles || {}) };
  const executionOrder = [];

  const execOne = async (task) => {
    const agentCtx = buildFilteredAgentContext({
      contract,
      task,
      baseFiles: snapshotBase,
      stackPromptPack: stackProfile?.promptPack || null,
    });
    const t0 = Date.now();
    onEvent?.({ type: 'subagent/start', agentId: task.agentId, role: task.role, ownedPaths: task.ownedPaths });
    executionOrder.push(task.agentId);
    const out = await runAgent(agentCtx, { signal });
    const elapsedMs = Math.max(0, Date.now() - t0);
    onEvent?.({ type: 'subagent/end', agentId: task.agentId, elapsedMs });
    return {
      agentId: task.agentId,
      files: out?.files && typeof out.files === 'object' ? out.files : {},
      elapsedMs,
    };
  };

  let agentResults = [];
  if (policy.parallel) {
    agentResults = await Promise.all(contract.tasks.map((task) => execOne(task)));
  } else {
    for (const task of contract.tasks) {
      agentResults.push(await execOne(task));
    }
  }

  const mergeResult = await mergeSubAgentOutputs({
    baseFiles: snapshotBase,
    contract,
    agentResults,
    stackProfile,
    runStackGate,
  });

  onEvent?.({
    type: 'subagent/merge',
    passed: mergeResult.passed,
    acceptedCount: mergeResult.acceptedWrites.length,
    rejectedCount: mergeResult.rejectedWrites.length,
    diagnosticsCount: mergeResult.diagnostics.length,
  });

  // Only mutate the CandidateBuffer if the Merge Gate passed cleanly!
  if (mergeResult.passed && candidate) {
    for (const write of mergeResult.acceptedWrites) {
      candidate.writeFile(write.path, mergeResult.mergedFiles[write.path]);
    }
  }

  return {
    ok: mergeResult.passed,
    mode: policy.mode,
    policyReason: policy.reason,
    executionOrder,
    agentResults,
    mergeResult,
  };
}
