/**
 * WebForge Workspace Chat — Phase 6 Inline Per-File Diff Review Logic (AI-18, BT-13)
 *
 * Pure, DOM-free diff hunk builder and VFS decision engine:
 *  - Converts raw VFS file diffs into compact unified diff hunks with line numbers
 *  - Computes Files Changed summaries (total files, +added/-removed, review status counts)
 *  - Applies instant per-file Accept / Revert / Undo and batch Accept-all / Revert-all
 *    transitions cleanly on VFS snapshots for 8-second Undo Promise Toast rollback
 *
 * Architecture rule: Zero DOM dependencies; never imports from `vendor/kokonut/`.
 */

import { computeLineDiff } from '../../../js/modules/diff.mjs';

export const FILE_EDIT_STATUSES = Object.freeze({
  STREAMING: 'streaming',
  PROPOSED: 'proposed',
  ACCEPTED: 'accepted',
  REVERTED: 'reverted',
  REJECTED: 'rejected',
});

/**
 * Builds compact unified diff hunks with accurate old/new line numbers
 * from before/after text content.
 */
export function buildUnifiedHunks(
  beforeContent = '',
  afterContent = '',
  { contextLines = 2, maxHunks = 12, maxLinesPerHunk = 60 } = {}
) {
  const beforeStr = beforeContent === undefined || beforeContent === null ? '' : String(beforeContent);
  const afterStr = afterContent === undefined || afterContent === null ? '' : String(afterContent);

  if (beforeStr === afterStr) return [];

  const ctx = Math.max(0, Math.min(6, Number(contextLines) || 2));
  const hunkCap = Math.max(1, Number(maxHunks) || 12);
  const lineCap = Math.max(8, Number(maxLinesPerHunk) || 60);

  // Fast path: newly created file (empty before)
  if (!beforeStr && afterStr) {
    const rawLines = afterStr.replace(/\r\n/g, '\n').split('\n');
    const slice = rawLines.slice(0, lineCap);
    const lines = slice.map((text, idx) => ({
      kind: 'add',
      oldNo: null,
      newNo: idx + 1,
      text,
    }));
    const omitted = Math.max(0, rawLines.length - slice.length);
    return [
      {
        header: `@@ -0,0 +1,${rawLines.length} @@`,
        lines,
        omittedLines: omitted,
      },
    ];
  }

  // Fast path: deleted file (empty after)
  if (beforeStr && !afterStr) {
    const rawLines = beforeStr.replace(/\r\n/g, '\n').split('\n');
    const slice = rawLines.slice(0, lineCap);
    const lines = slice.map((text, idx) => ({
      kind: 'del',
      oldNo: idx + 1,
      newNo: null,
      text,
    }));
    const omitted = Math.max(0, rawLines.length - slice.length);
    return [
      {
        header: `@@ -1,${rawLines.length} +0,0 @@`,
        lines,
        omittedLines: omitted,
      },
    ];
  }

  const { ops, isIdentical } = computeLineDiff(beforeStr, afterStr);
  if (isIdentical || !ops.length) return [];

  // Identify indices of changed ops and merge overlapping context windows
  const changeIndices = [];
  for (let i = 0; i < ops.length; i += 1) {
    if (ops[i].type !== 'equal') changeIndices.push(i);
  }
  if (!changeIndices.length) return [];

  const ranges = [];
  for (const idx of changeIndices) {
    const start = Math.max(0, idx - ctx);
    const end = Math.min(ops.length - 1, idx + ctx);
    const prev = ranges[ranges.length - 1];
    if (prev && start <= prev.end + 1) {
      prev.end = Math.max(prev.end, end);
    } else {
      ranges.push({ start, end });
    }
  }

  const hunks = [];
  for (const range of ranges.slice(0, hunkCap)) {
    const sliceOps = ops.slice(range.start, range.end + 1);
    let oldStart = null;
    let newStart = null;
    let oldCount = 0;
    let newCount = 0;

    for (const op of sliceOps) {
      if (op.type === 'equal' || op.type === 'remove') {
        if (oldStart === null && op.oldLine != null) oldStart = op.oldLine;
        oldCount += 1;
      }
      if (op.type === 'equal' || op.type === 'add') {
        if (newStart === null && op.newLine != null) newStart = op.newLine;
        newCount += 1;
      }
    }

    const mapped = sliceOps.slice(0, lineCap).map((op) => ({
      kind: op.type === 'add' ? 'add' : op.type === 'remove' ? 'del' : 'ctx',
      oldNo: op.oldLine ?? null,
      newNo: op.newLine ?? null,
      text: op.text ?? '',
    }));

    const omittedLines = Math.max(0, sliceOps.length - mapped.length);
    hunks.push({
      header: `@@ -${oldStart ?? 0},${oldCount} +${newStart ?? 0},${newCount} @@`,
      lines: mapped,
      omittedLines,
    });
  }

  return hunks;
}

/**
 * Normalizes a raw `computeFileSetDiff` entry or partial `file_edit` into a
 * complete reviewable record with unified hunks and explicit before/after metadata.
 */
export function enrichFileDiffForReview(diff = {}, options = {}) {
  if (!diff || !diff.path) return null;

  const rawChangeKind = String(diff.changeKind || diff.status || 'modified').toLowerCase();
  const hasBeforeField =
    Object.prototype.hasOwnProperty.call(diff, 'beforeContent') ||
    Object.prototype.hasOwnProperty.call(diff, 'oldContent');
  const hasAfterField =
    Object.prototype.hasOwnProperty.call(diff, 'afterContent') ||
    Object.prototype.hasOwnProperty.call(diff, 'newContent');

  const beforeContent =
    diff.beforeContent !== undefined
      ? diff.beforeContent
      : diff.oldContent !== undefined
        ? diff.oldContent
        : undefined;
  const afterContent =
    diff.afterContent !== undefined
      ? diff.afterContent
      : diff.newContent !== undefined
        ? diff.newContent
        : undefined;

  const changeKind =
    rawChangeKind === 'added' || rawChangeKind === 'created'
      ? 'added'
      : rawChangeKind === 'deleted' || rawChangeKind === 'removed'
        ? 'deleted'
        : 'modified';

  const beforeExists =
    typeof diff.beforeExists === 'boolean'
      ? diff.beforeExists
      : changeKind === 'added'
        ? false
        : hasBeforeField
          ? beforeContent !== undefined && beforeContent !== null
          : true;

  const afterExists =
    typeof diff.afterExists === 'boolean'
      ? diff.afterExists
      : changeKind === 'deleted'
        ? false
        : hasAfterField
          ? afterContent !== undefined && afterContent !== null
          : true;

  const existingHunks = Array.isArray(diff.hunks) && diff.hunks.length ? diff.hunks : null;
  const computedHunks =
    existingHunks ||
    (hasBeforeField || hasAfterField
      ? buildUnifiedHunks(beforeExists ? beforeContent || '' : '', afterExists ? afterContent || '' : '', options)
      : []);

  let added = Number(diff.added);
  let removed = Number(diff.removed);
  if (!Number.isFinite(added) || !Number.isFinite(removed)) {
    const ld = computeLineDiff(beforeExists ? beforeContent || '' : '', afterExists ? afterContent || '' : '');
    added = ld.stats.added;
    removed = ld.stats.removed;
  }

  return {
    path: String(diff.path),
    changeKind,
    beforeExists,
    afterExists,
    added: Math.max(0, added || 0),
    removed: Math.max(0, removed || 0),
    hunks: computedHunks,
    beforeContent: beforeExists ? String(beforeContent ?? '') : undefined,
    afterContent: afterExists ? String(afterContent ?? '') : undefined,
  };
}

/**
 * Summarizes file edits for the AI-18 Diff Review header & turn summary.
 */
export function computeFilesChangedSummary(fileEdits = []) {
  const list = Array.isArray(fileEdits) ? fileEdits : [];
  let totalAdded = 0;
  let totalRemoved = 0;
  let streamingCount = 0;
  let proposedCount = 0;
  let acceptedCount = 0;
  let revertedCount = 0;

  for (const f of list) {
    totalAdded += Math.max(0, Number(f?.added) || 0);
    totalRemoved += Math.max(0, Number(f?.removed) || 0);
    const st = String(f?.status || 'proposed');
    if (st === FILE_EDIT_STATUSES.STREAMING) streamingCount += 1;
    else if (st === FILE_EDIT_STATUSES.ACCEPTED) acceptedCount += 1;
    else if (st === FILE_EDIT_STATUSES.REVERTED || st === FILE_EDIT_STATUSES.REJECTED) revertedCount += 1;
    else proposedCount += 1;
  }

  return {
    totalFiles: list.length,
    totalAdded,
    totalRemoved,
    streamingCount,
    proposedCount,
    acceptedCount,
    revertedCount,
  };
}

/**
 * Pure VFS transition for instant per-file Accept / Revert / Undo (BT-13).
 * Does NOT mutate the input `vfs` object; returns a shallow cloned `nextVfs`.
 */
export function applyFileEditDecision(vfs = {}, fileEdit = null, action = 'accept') {
  if (!fileEdit?.path) {
    return { nextVfs: { ...(vfs || {}) }, prevStatus: 'proposed', nextStatus: 'proposed', vfsChanged: false, toastMessage: '' };
  }

  const path = fileEdit.path;
  const nextVfs = { ...(vfs || {}) };
  const prevStatus = String(fileEdit.status || FILE_EDIT_STATUSES.PROPOSED);
  const beforeExists =
    typeof fileEdit.beforeExists === 'boolean'
      ? fileEdit.beforeExists
      : fileEdit.changeKind !== 'added' && fileEdit.beforeContent !== undefined;
  const afterExists =
    typeof fileEdit.afterExists === 'boolean'
      ? fileEdit.afterExists
      : fileEdit.changeKind !== 'deleted' && fileEdit.afterContent !== undefined;

  if (action === 'accept') {
    let vfsChanged = false;
    if (afterExists && fileEdit.afterContent !== undefined && nextVfs[path] !== fileEdit.afterContent) {
      nextVfs[path] = fileEdit.afterContent;
      vfsChanged = true;
    } else if (!afterExists && Object.prototype.hasOwnProperty.call(nextVfs, path)) {
      delete nextVfs[path];
      vfsChanged = true;
    }
    return {
      nextVfs,
      prevStatus,
      nextStatus: FILE_EDIT_STATUSES.ACCEPTED,
      vfsChanged,
      toastMessage: `Accepted ${path}`,
    };
  }

  if (action === 'reject' || action === 'revert') {
    let vfsChanged = false;
    if (!beforeExists) {
      if (Object.prototype.hasOwnProperty.call(nextVfs, path)) {
        delete nextVfs[path];
        vfsChanged = true;
      }
    } else if (fileEdit.beforeContent !== undefined) {
      if (nextVfs[path] !== fileEdit.beforeContent) {
        nextVfs[path] = fileEdit.beforeContent;
        vfsChanged = true;
      }
    }
    return {
      nextVfs,
      prevStatus,
      nextStatus: FILE_EDIT_STATUSES.REVERTED,
      vfsChanged,
      toastMessage: `Reverted ${path}`,
    };
  }

  if (action === 'undo') {
    let vfsChanged = false;
    // Undoing a reverted/rejected file re-applies the turn's generated file state
    if (prevStatus === FILE_EDIT_STATUSES.REVERTED || prevStatus === FILE_EDIT_STATUSES.REJECTED) {
      if (afterExists && fileEdit.afterContent !== undefined) {
        if (nextVfs[path] !== fileEdit.afterContent) {
          nextVfs[path] = fileEdit.afterContent;
          vfsChanged = true;
        }
      } else if (!afterExists && Object.prototype.hasOwnProperty.call(nextVfs, path)) {
        delete nextVfs[path];
        vfsChanged = true;
      }
    }
    return {
      nextVfs,
      prevStatus,
      nextStatus: FILE_EDIT_STATUSES.PROPOSED,
      vfsChanged,
      toastMessage:
        prevStatus === FILE_EDIT_STATUSES.REVERTED || prevStatus === FILE_EDIT_STATUSES.REJECTED
          ? `Restored edits to ${path}`
          : `Reset review state for ${path}`,
    };
  }

  return { nextVfs, prevStatus, nextStatus: prevStatus, vfsChanged: false, toastMessage: '' };
}

/**
 * Pure VFS transition for batch Accept all / Revert all on a turn's file edits.
 */
export function applyBatchFileDecision(vfs = {}, fileEdits = [], action = 'accept_all') {
  let workingVfs = { ...(vfs || {}) };
  const updates = [];
  let vfsChanged = false;
  const singleAction = action === 'revert_all' ? 'reject' : 'accept';

  for (const edit of Array.isArray(fileEdits) ? fileEdits : []) {
    if (!edit?.path || edit.status === FILE_EDIT_STATUSES.STREAMING) continue;
    if (action === 'accept_all' && edit.status === FILE_EDIT_STATUSES.ACCEPTED) continue;
    if (
      action === 'revert_all' &&
      (edit.status === FILE_EDIT_STATUSES.REVERTED || edit.status === FILE_EDIT_STATUSES.REJECTED)
    ) {
      continue;
    }
    const res = applyFileEditDecision(workingVfs, edit, singleAction);
    workingVfs = res.nextVfs;
    if (res.vfsChanged) vfsChanged = true;
    updates.push({
      path: edit.path,
      prevStatus: res.prevStatus,
      nextStatus: res.nextStatus,
    });
  }

  const count = updates.length;
  const toastMessage =
    count === 0
      ? ''
      : action === 'revert_all'
        ? `Reverted ${count} file${count === 1 ? '' : 's'}`
        : `Accepted ${count} file${count === 1 ? '' : 's'}`;

  return {
    nextVfs: workingVfs,
    updates,
    vfsChanged,
    count,
    toastMessage,
  };
}
