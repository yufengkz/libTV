import { CanvasProject, SavedAsset } from "@/types/canvas";

const PROJECTS_KEY = "studiotv_projects_v1";
const ASSETS_KEY = "studiotv_assets_v1";
const CREDITS_KEY = "studiotv_credits_v1";
const ACTIVE_PROJECT_KEY = "studiotv_active_project_v1";

export function loadProjects(): CanvasProject[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveProject(project: CanvasProject): CanvasProject[] {
  if (typeof window === "undefined") return [];
  const all = loadProjects();
  const idx = all.findIndex((p) => p.id === project.id);
  // 注意：本地快照必须保留工程自己的 updatedAt，不能在这里盖 Date.now()。
  // 否则本地永远“看起来更新”，加载时的取新合并会把旧内容误判为新版本回推到服务端。
  const updated = { ...project, updatedAt: project.updatedAt || Date.now() };
  if (idx >= 0) {
    all[idx] = updated;
  } else {
    all.unshift(updated);
  }
  const trimmed = all.slice(0, 24);
  try {
    window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(trimmed));
  } catch {
    // Handle quota exceeded by stripping heavy data URLs from older projects
    const light = trimmed.map((p, i) =>
      i === 0
        ? p
        : {
            ...p,
            nodes: p.nodes.map((n) => ({
              ...n,
              data: {
                ...n.data,
                generatedImages: undefined,
                generatedPoster: undefined,
                snapshotUrl: undefined,
              },
            })),
          }
    );
    try {
      window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(light));
    } catch {
      // ignore
    }
  }
  return trimmed;
}

/**
 * 服务端镜像与浏览器本地快照按 id 取「updatedAt 更新的一方」，
 * 避免刷新时用旧缓存把服务端刚写入的改动盖回去（反过来也一样）。
 * 只比较同 id 的条目，本地独有的不会凭空复活已删除的工程。
 */
export function mergeProjectsByNewest(
  serverProjects: CanvasProject[],
  localProjects: CanvasProject[]
): { projects: CanvasProject[]; localWinners: CanvasProject[] } {
  const byId = new Map<string, CanvasProject>();
  serverProjects.forEach((p) => byId.set(p.id, p));
  const localWinners: CanvasProject[] = [];
  localProjects.forEach((lp) => {
    const sp = byId.get(lp.id);
    if (!sp) return;
    if ((lp.updatedAt || 0) > (sp.updatedAt || 0)) {
      byId.set(lp.id, lp);
      localWinners.push(lp);
    }
  });
  const projects = [...byId.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return { projects, localWinners };
}

export function deleteProject(projectId: string): CanvasProject[] {  if (typeof window === "undefined") return [];
  const next = loadProjects().filter((p) => p.id !== projectId);
  try {
    window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function setActiveLaunchPayload(payload: { templateKey?: string; projectId?: string; openAgent?: boolean }) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(ACTIVE_PROJECT_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function consumeActiveLaunchPayload(): { templateKey?: string; projectId?: string; openAgent?: boolean } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(ACTIVE_PROJECT_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(ACTIVE_PROJECT_KEY);
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function loadAssets(): SavedAsset[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(ASSETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAsset(asset: SavedAsset): SavedAsset[] {
  if (typeof window === "undefined") return [];
  const all = loadAssets();
  const next = [asset, ...all.filter((a) => a.id !== asset.id)].slice(0, 40);
  try {
    window.localStorage.setItem(ASSETS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function deleteAsset(assetId: string): SavedAsset[] {
  if (typeof window === "undefined") return [];
  const next = loadAssets().filter((a) => a.id !== assetId);
  try {
    window.localStorage.setItem(ASSETS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function loadCredits(): number {
  if (typeof window === "undefined") return 2400;
  try {
    const raw = window.localStorage.getItem(CREDITS_KEY);
    return raw ? Math.max(0, parseInt(raw, 10) || 2400) : 2400;
  } catch {
    return 2400;
  }
}

export function saveCredits(credits: number) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CREDITS_KEY, String(Math.max(0, credits)));
  } catch {
    // ignore
  }
}
