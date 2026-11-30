import { CanvasEdge, CanvasNode } from "@/types/canvas";

/**
 * 借鉴 my-ai-workbench (D-30 ~ D-35) 与 ComfyUI 的 DAG 拓扑分层执行引擎：
 * 1. Kahn 拓扑排序 + 依赖深度分层（同层按 y -> x -> id 确定性排序）
 * 2. 同层受控并发，跨层屏障等待
 * 3. SHA-256 内容指纹缓存（仅含节点语义参数与上游内容，不含节点 id/坐标）
 * 4. 瞬时错误自动重试（408/429/5xx/timeout/network）
 * 5. 全链路 AbortSignal 取消
 */

export interface DagLayer {
  depth: number;
  nodeIds: string[];
}

export function collectDownstreamIds(startId: string, edges: CanvasEdge[]): Set<string> {
  const visited = new Set<string>();
  const queue = [startId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const e of edges) {
      if (e.sourceId === cur && !visited.has(e.targetId)) {
        visited.add(e.targetId);
        queue.push(e.targetId);
      }
    }
  }
  return visited;
}

export function buildExecutionLayers(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
  startNodeId?: string
): DagLayer[] {
  const runnable = nodes.filter(
    (n) => n.kind !== "frame" && n.kind !== "note" && !n.muted
  );
  const nodeMap = new Map(runnable.map((n) => [n.id, n]));

  let targetIds = new Set(runnable.map((n) => n.id));
  if (startNodeId) {
    const ds = collectDownstreamIds(startNodeId, edges);
    ds.add(startNodeId);
    targetIds = new Set([...ds].filter((id) => nodeMap.has(id)));
  }

  const inDeg = new Map<string, number>();
  const adj = new Map<string, string[]>();
  const depth = new Map<string, number>();

  targetIds.forEach((id) => {
    inDeg.set(id, 0);
    adj.set(id, []);
    depth.set(id, 0);
  });

  edges.forEach((e) => {
    if (targetIds.has(e.sourceId) && targetIds.has(e.targetId)) {
      adj.get(e.sourceId)!.push(e.targetId);
      inDeg.set(e.targetId, (inDeg.get(e.targetId) || 0) + 1);
    }
  });

  const queue: string[] = [];
  inDeg.forEach((deg, id) => {
    if (deg === 0) queue.push(id);
  });

  const visited = new Set<string>();
  while (queue.length > 0) {
    const id = queue.shift()!;
    visited.add(id);
    const curDepth = depth.get(id) || 0;
    for (const nxt of adj.get(id) || []) {
      depth.set(nxt, Math.max(depth.get(nxt) || 0, curDepth + 1));
      inDeg.set(nxt, (inDeg.get(nxt) || 1) - 1);
      if (inDeg.get(nxt) === 0) queue.push(nxt);
    }
  }

  // 若存在环，兜底放入最后一层避免死锁
  const maxDepth = Math.max(0, ...depth.values());
  targetIds.forEach((id) => {
    if (!visited.has(id)) depth.set(id, maxDepth + 1);
  });

  const groups = new Map<number, string[]>();
  targetIds.forEach((id) => {
    const d = depth.get(id) || 0;
    if (!groups.has(d)) groups.set(d, []);
    groups.get(d)!.push(id);
  });

  // 同层按 y -> x -> id 确定性排序（D-34）
  return [...groups.keys()]
    .sort((a, b) => a - b)
    .map((d) => ({
      depth: d,
      nodeIds: groups.get(d)!.sort((a, b) => {
        const na = nodeMap.get(a)!;
        const nb = nodeMap.get(b)!;
        if (Math.abs(na.y - nb.y) > 20) return na.y - nb.y;
        if (Math.abs(na.x - nb.x) > 20) return na.x - nb.x;
        return a.localeCompare(b);
      }),
    }));
}

// 计算浏览器端 SHA-256 内容指纹（不含坐标与 nodeId）
export async function computeNodeFingerprint(
  node: CanvasNode,
  upstreamPrompt: string,
  upstreamImages: string[]
): Promise<string> {
  const payload = JSON.stringify({
    kind: node.kind,
    prompt: node.data.prompt || "",
    negativePrompt: node.data.negativePrompt || "",
    synopsis: node.data.synopsis || "",
    model: node.data.model || "",
    providerId: node.data.providerId || "",
    styleTag: node.data.styleTag || "",
    lightingPreset: node.data.lightingPreset || "",
    aspectRatio: node.data.aspectRatio || "",
    imageMode: node.data.imageMode || "",
    videoMode: node.data.videoMode || "",
    duration: node.data.duration || 0,
    cameraMove: node.data.cameraMove || "",
    seed: node.data.seed || 0,
    audioMode: node.data.audioMode || "",
    audioText: node.data.audioText || "",
    voicePreset: node.data.voicePreset || "",
    relight: [
      node.data.relightAzimuth,
      node.data.relightElevation,
      node.data.relightIntensity,
      node.data.relightTemp,
      node.data.relightRimLight,
    ],
    multiAngle: [
      node.data.angleAzimuth,
      node.data.angleElevation,
      node.data.angleShotSize,
      node.data.angleKeepIdentity,
    ],
    comfy: node.data.comfyWorkflowJson || "",
    upstreamPrompt,
    upstreamImages: upstreamImages.map((u) => u.slice(0, 128)),
  });

  if (typeof crypto !== "undefined" && crypto.subtle) {
    const buf = new TextEncoder().encode(payload);
    const digest = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 24);
  }
  // 降级哈希
  let h = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fp_${Math.abs(h).toString(16)}`;
}

// 判定是否为瞬时可重试错误（D-32）
export function isTransientError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as Error & { status?: number; name?: string };
  if (e.name === "AbortError") return false;
  if (e.status && (e.status === 408 || e.status === 429 || e.status >= 500)) return true;
  const msg = (e.message || "").toLowerCase();
  return (
    msg.includes("timeout") ||
    msg.includes("network") ||
    msg.includes("fetch failed") ||
    msg.includes("429") ||
    msg.includes("502") ||
    msg.includes("503") ||
    msg.includes("504")
  );
}

// 带并发上限执行一层节点
export async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  signal: AbortSignal,
  worker: (item: T) => Promise<void>
): Promise<void> {
  const concurrency = Math.max(1, Math.min(limit, items.length));
  let idx = 0;
  const runners = Array.from({ length: concurrency }, async () => {
    while (idx < items.length) {
      if (signal.aborted) return;
      const current = items[idx++];
      await worker(current);
    }
  });
  await Promise.all(runners);
}
