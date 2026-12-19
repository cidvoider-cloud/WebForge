/**
 * Pure filtering and sorting helpers for the WebForge Home Dashboard.
 * Kept DOM-free for deterministic node:test verification.
 */

export const HOME_PROJECT_SORT_MODES = Object.freeze(['all', 'recent', 'alpha']);

/**
 * Filter and sort projects for the Home Dashboard grid.
 * @param {Array<Record<string, any>>} projects
 * @param {{ query?: string, sort?: 'all' | 'recent' | 'alpha' }} [opts]
 * @returns {Array<Record<string, any>>}
 */
export function filterAndSortHomeProjects(projects, opts = {}) {
  const list = Array.isArray(projects) ? projects.slice() : [];
  const query = String(opts.query || '').trim().toLowerCase();
  const sort = HOME_PROJECT_SORT_MODES.includes(opts.sort) ? opts.sort : 'all';

  const filtered = query
    ? list.filter((p) => {
        const hay = `${p?.name || ''} ${p?.tagline || ''}`.toLowerCase();
        return hay.includes(query);
      })
    : list;

  if (sort === 'alpha') {
    filtered.sort((a, b) =>
      String(a?.name || '').localeCompare(String(b?.name || ''), undefined, { sensitivity: 'base' })
    );
  } else if (sort === 'recent') {
    filtered.sort((a, b) => Number(b?.updatedAt || 0) - Number(a?.updatedAt || 0));
  }

  return filtered;
}

/**
 * Filter available models for the Home quick-switch popover search input.
 * @param {Array<{ id?: string, name?: string, providerId?: string, providerName?: string }>} models
 * @param {string} [query]
 */
export function filterHomeModels(models, query = '') {
  const list = Array.isArray(models) ? models : [];
  const q = String(query || '').trim().toLowerCase();
  if (!q) return list;
  return list.filter((item) => {
    const hay = `${item?.name || ''} ${item?.id || ''} ${item?.providerName || ''} ${item?.providerId || ''}`.toLowerCase();
    return hay.includes(q);
  });
}

/**
 * Derive compact provider status metadata for the Home topbar pill and composer Connect bar.
 * @param {{ ready?: boolean, isLocal?: boolean, providerName?: string, reason?: string, endpointUrl?: string } | null} readiness
 * @param {boolean} [isSimulation]
 */
export function deriveHomeProviderChrome(readiness, isSimulation = false) {
  const providerName = String(readiness?.providerName || 'Provider');
  if (readiness?.ready) {
    return {
      tone: isSimulation ? 'simulation' : 'connected',
      dotLabel: isSimulation ? 'Simulation active' : 'Connected',
      showConnectBar: false,
      connectMessage: '',
      connectPrimaryLabel: '',
    };
  }
  const isLocal = Boolean(readiness?.isLocal);
  const tone = readiness?.reason === 'unreachable' || isLocal ? 'offline' : 'setup';
  return {
    tone,
    dotLabel: tone === 'offline' ? 'Provider unreachable' : 'Setup required',
    showConnectBar: true,
    connectMessage: isLocal
      ? `${providerName} is offline`
      : `Connect ${providerName} to build`,
    connectPrimaryLabel: isLocal ? 'Retry' : 'Connect',
  };
}
