"use client";

import React, { useEffect, useRef, useState } from "react";
import { Camera, Plus, RotateCw, Sun, Trash2 } from "lucide-react";
import { CanvasNodeData, Scene3DObject } from "@/types/canvas";

interface ThreeDBoxViewportProps {
  data: CanvasNodeData;
  onUpdateData: (patch: Partial<CanvasNodeData>) => void;
  onSnapshot?: (url: string) => void;
}

type Vec3 = [number, number, number];

function project3D(
  point: Vec3,
  azimuthDeg: number,
  elevationDeg: number,
  focalMm: number,
  width: number,
  height: number
): { x: number; y: number; depth: number } | null {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = (elevationDeg * Math.PI) / 180;

  // Rotate around Y (azimuth)
  const x1 = point[0] * Math.cos(az) - point[2] * Math.sin(az);
  const z1 = point[0] * Math.sin(az) + point[2] * Math.cos(az);
  const y1 = point[1] - 0.9;

  // Rotate around X (elevation)
  const y2 = y1 * Math.cos(el) - z1 * Math.sin(el);
  const z2 = y1 * Math.sin(el) + z1 * Math.cos(el) + 6.2;

  if (z2 <= 0.4) return null;
  const fovScale = (focalMm / 35) * (width * 0.72);
  return {
    x: width / 2 + (x1 / z2) * fovScale,
    y: height / 2 - (y2 / z2) * fovScale,
    depth: z2,
  };
}

export function ThreeDBoxViewport({
  data,
  onUpdateData,
  onSnapshot,
}: ThreeDBoxViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draggingRef = useRef<{ x: number; y: number; az: number; el: number } | null>(null);
  const [selectedObjId, setSelectedObjId] = useState<string>(
    data.sceneObjects?.[0]?.id || ""
  );

  const azimuth = data.camAzimuth ?? 32;
  const elevation = data.camElevation ?? 18;
  const focal = data.camFocal ?? 35;
  const lightAngle = data.lightAngle ?? 45;
  const lightColor = data.lightColor ?? "#09caf5";
  const objects = data.sceneObjects ?? [];

  const drawScene = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;

    // Dark studio backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#0b0e14");
    bg.addColorStop(0.65, "#111622");
    bg.addColorStop(1, "#0a0c10");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Key light volumetric cone indicator
    const rad = (lightAngle * Math.PI) / 180;
    const lx = w * 0.5 + Math.cos(rad) * w * 0.36;
    const ly = h * 0.14;
    const lg = ctx.createRadialGradient(lx, ly, 4, lx, ly, w * 0.55);
    lg.addColorStop(0, lightColor + "44");
    lg.addColorStop(1, "transparent");
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, w, h);

    // Ground grid (-3..3 on X and Z)
    ctx.lineWidth = 1;
    for (let i = -3; i <= 3; i++) {
      const a = project3D([i, 0, -3], azimuth, elevation, focal, w, h);
      const b = project3D([i, 0, 3], azimuth, elevation, focal, w, h);
      if (a && b) {
        ctx.strokeStyle = i === 0 ? "rgba(9,202,245,0.3)" : "rgba(255,255,255,0.09)";
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      const c = project3D([-3, 0, i], azimuth, elevation, focal, w, h);
      const d = project3D([3, 0, i], azimuth, elevation, focal, w, h);
      if (c && d) {
        ctx.strokeStyle = i === 0 ? "rgba(244,114,182,0.3)" : "rgba(255,255,255,0.09)";
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(d.x, d.y);
        ctx.stroke();
      }
    }

    // Painter's algorithm: sort objects back-to-front by projected depth
    const sorted = objects
      .map((obj) => {
        const p = project3D([obj.x, obj.y + 0.8, obj.z], azimuth, elevation, focal, w, h);
        return { obj, depth: p?.depth ?? 99 };
      })
      .sort((a, b) => b.depth - a.depth);

    for (const { obj } of sorted) {
      const isSel = obj.id === selectedObjId;
      const s = obj.scale || 1;
      const base = project3D([obj.x, obj.y, obj.z], azimuth, elevation, focal, w, h);
      if (!base) continue;

      // Ground shadow
      const shadowScale = Math.max(8, (46 / base.depth) * s);
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath();
      ctx.ellipse(base.x, base.y, shadowScale * 0.7, shadowScale * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();

      if (obj.shape === "mannequin") {
        // Draw articulated 3D mannequin (feet, hips, shoulders, head, facing arrow)
        const feetL = project3D([obj.x - 0.16 * s, 0, obj.z], azimuth, elevation, focal, w, h);
        const feetR = project3D([obj.x + 0.16 * s, 0, obj.z], azimuth, elevation, focal, w, h);
        const hip = project3D([obj.x, 0.82 * s, obj.z], azimuth, elevation, focal, w, h);
        const chest = project3D([obj.x, 1.38 * s, obj.z], azimuth, elevation, focal, w, h);
        const head = project3D([obj.x, 1.66 * s, obj.z], azimuth, elevation, focal, w, h);
        const facingRad = ((obj.rotY || 0) * Math.PI) / 180;
        const lookAt = project3D(
          [obj.x + Math.sin(facingRad) * 0.55 * s, 1.56 * s, obj.z + Math.cos(facingRad) * 0.55 * s],
          azimuth,
          elevation,
          focal,
          w,
          h
        );

        if (feetL && feetR && hip && chest && head) {
          const lineW = Math.max(3, (26 / base.depth) * s);
          ctx.lineCap = "round";
          ctx.strokeStyle = obj.color;
          ctx.lineWidth = lineW * 0.65;
          // Legs
          ctx.beginPath();
          ctx.moveTo(feetL.x, feetL.y);
          ctx.lineTo(hip.x, hip.y);
          ctx.lineTo(feetR.x, feetR.y);
          ctx.stroke();

          // Torso
          ctx.lineWidth = lineW * 1.15;
          ctx.beginPath();
          ctx.moveTo(hip.x, hip.y);
          ctx.lineTo(chest.x, chest.y);
          ctx.stroke();

          // Head
          const headR = Math.max(5, (32 / head.depth) * s);
          ctx.fillStyle = isSel ? "#ffffff" : obj.color;
          ctx.beginPath();
          ctx.arc(head.x, head.y, headR, 0, Math.PI * 2);
          ctx.fill();

          // Facing direction sightline
          if (lookAt) {
            ctx.strokeStyle = "rgba(255,255,255,0.65)";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(head.x, head.y);
            ctx.lineTo(lookAt.x, lookAt.y);
            ctx.stroke();
          }

          // Label
          ctx.fillStyle = isSel ? "#09caf5" : "#e2e8f0";
          ctx.font = "600 10px -apple-system, PingFang SC, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(obj.name, head.x, head.y - headR - 5);
        }
      } else {
        // 3D wireframe + shaded prism / pillar
        const half = (obj.shape === "pillar" ? 0.35 : 0.45) * s;
        const topH = (obj.shape === "pillar" ? 2.1 : 1.0) * s;
        const corners: Vec3[] = [
          [obj.x - half, 0, obj.z - half],
          [obj.x + half, 0, obj.z - half],
          [obj.x + half, 0, obj.z + half],
          [obj.x - half, 0, obj.z + half],
          [obj.x - half, topH, obj.z - half],
          [obj.x + half, topH, obj.z - half],
          [obj.x + half, topH, obj.z + half],
          [obj.x - half, topH, obj.z + half],
        ];
        const pts = corners.map((c) => project3D(c, azimuth, elevation, focal, w, h));
        if (pts.every(Boolean)) {
          const p = pts as { x: number; y: number }[];
          const faces = [
            [4, 5, 6, 7],
            [0, 1, 5, 4],
            [1, 2, 6, 5],
            [2, 3, 7, 6],
            [3, 0, 4, 7],
          ];
          faces.forEach((face, fi) => {
            ctx.fillStyle = obj.color + (fi === 0 ? "77" : "44");
            ctx.strokeStyle = isSel ? "#09caf5" : obj.color + "cc";
            ctx.lineWidth = isSel ? 1.6 : 1;
            ctx.beginPath();
            ctx.moveTo(p[face[0]].x, p[face[0]].y);
            face.slice(1).forEach((idx) => ctx.lineTo(p[idx].x, p[idx].y));
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          });
        }
      }
    }

    // Rule-of-thirds camera viewfinder HUD
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w / 3, 0);
    ctx.lineTo(w / 3, h);
    ctx.moveTo((w * 2) / 3, 0);
    ctx.lineTo((w * 2) / 3, h);
    ctx.moveTo(0, h / 3);
    ctx.lineTo(w, h / 3);
    ctx.moveTo(0, (h * 2) / 3);
    ctx.lineTo(w, (h * 2) / 3);
    ctx.stroke();

    // HUD Readout
    ctx.fillStyle = "rgba(0,0,0,0.58)";
    ctx.fillRect(8, 8, 128, 20);
    ctx.fillStyle = "#09caf5";
    ctx.font = "600 10px ui-monospace, monospace";
    ctx.textAlign = "left";
    ctx.fillText(`CAM ${focal}mm · AZ ${Math.round(azimuth)}°`, 13, 21);
  };

  useEffect(() => {
    drawScene();
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = { x: e.clientX, y: e.clientY, az: azimuth, el: elevation };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current) return;
    e.stopPropagation();
    const dx = e.clientX - draggingRef.current.x;
    const dy = e.clientY - draggingRef.current.y;
    onUpdateData({
      camAzimuth: (draggingRef.current.az + dx * 0.7) % 360,
      camElevation: Math.max(-5, Math.min(72, draggingRef.current.el + dy * 0.45)),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current) return;
    e.stopPropagation();
    draggingRef.current = null;
  };

  const selectedObj = objects.find((o) => o.id === selectedObjId) || objects[0];

  const updateSelectedObject = (patch: Partial<Scene3DObject>) => {
    if (!selectedObj) return;
    onUpdateData({
      sceneObjects: objects.map((o) => (o.id === selectedObj.id ? { ...o, ...patch } : o)),
    });
  };

  const addObject = (shape: Scene3DObject["shape"]) => {
    const id = `obj-${Date.now().toString(36)}`;
    const next: Scene3DObject = {
      id,
      name: shape === "mannequin" ? `人偶 ${objects.length + 1}` : `道具 ${objects.length + 1}`,
      shape,
      x: Number(((Math.random() - 0.5) * 2.4).toFixed(1)),
      y: 0,
      z: Number(((Math.random() - 0.5) * 2.4).toFixed(1)),
      scale: 1,
      rotY: 0,
      color: shape === "mannequin" ? "#34d399" : "#94a3b8",
    };
    onUpdateData({ sceneObjects: [...objects, next] });
    setSelectedObjId(id);
  };

  const captureSnapshot = () => {
    const url = canvasRef.current?.toDataURL("image/png") || "";
    if (url) {
      onUpdateData({ snapshotUrl: url });
      onSnapshot?.(url);
    }
  };

  return (
    <div className="flex flex-col gap-2" onPointerDown={(e) => e.stopPropagation()}>
      <div className="relative overflow-hidden rounded-lg border border-white/10 bg-[#0b0e14]">
        <canvas
          ref={canvasRef}
          width={318}
          height={165}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className="block h-[165px] w-full cursor-grab active:cursor-grabbing"
        />
        <span className="pointer-events-none absolute bottom-1.5 right-2 rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white/70">
          拖拽旋转机位
        </span>
      </div>

      {/* Camera Focal Length + Quick Presets */}
      <div className="flex items-center justify-between gap-1 text-[11px]">
        <div className="flex items-center gap-1">
          {([24, 35, 50, 85] as const).map((mm) => (
            <button
              key={mm}
              type="button"
              onClick={() => onUpdateData({ camFocal: mm })}
              className={`cursor-pointer rounded px-1.5 py-0.5 transition-colors ${
                focal === mm
                  ? "bg-[#f472b6]/25 text-[#f472b6] ring-1 ring-[#f472b6]/50"
                  : "bg-white/[0.06] text-white/70 hover:bg-white/10"
              }`}
            >
              {mm}mm
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => onUpdateData({ camAzimuth: 0, camElevation: 16, camFocal: 35 })}
          title="重置机位"
          className="cursor-pointer rounded bg-white/[0.06] p-1 text-white/70 hover:bg-white/15 hover:text-white"
        >
          <RotateCw className="size-3" />
        </button>
      </div>

      {/* Object chips + Add */}
      <div className="flex flex-wrap items-center gap-1">
        {objects.map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => setSelectedObjId(o.id)}
            className={`cursor-pointer rounded px-1.5 py-0.5 text-[10px] ${
              selectedObj?.id === o.id
                ? "bg-[#09caf5]/20 text-[#09caf5] ring-1 ring-[#09caf5]/40"
                : "bg-white/[0.06] text-white/70 hover:bg-white/10"
            }`}
          >
            {o.name}
          </button>
        ))}
        <button
          type="button"
          onClick={() => addObject("mannequin")}
          className="inline-flex cursor-pointer items-center gap-0.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white hover:bg-white/20"
        >
          <Plus className="size-2.5" />
          人偶
        </button>
        <button
          type="button"
          onClick={() => addObject("box")}
          className="inline-flex cursor-pointer items-center gap-0.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white hover:bg-white/20"
        >
          <Plus className="size-2.5" />
          道具
        </button>
      </div>

      {/* Selected Object Transform + Light */}
      {selectedObj && (
        <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-white/[0.04] p-2 text-[10px] text-white/75">
          <label className="flex items-center gap-1">
            <span className="w-5 text-white/50">X</span>
            <input
              type="range"
              min={-2.5}
              max={2.5}
              step={0.1}
              value={selectedObj.x}
              onChange={(e) => updateSelectedObject({ x: parseFloat(e.target.value) })}
              className="w-full accent-[#09caf5]"
            />
          </label>
          <label className="flex items-center gap-1">
            <span className="w-5 text-white/50">Z</span>
            <input
              type="range"
              min={-2.5}
              max={2.5}
              step={0.1}
              value={selectedObj.z}
              onChange={(e) => updateSelectedObject({ z: parseFloat(e.target.value) })}
              className="w-full accent-[#09caf5]"
            />
          </label>
          <label className="flex items-center gap-1">
            <Sun className="size-3 text-amber-400" />
            <input
              type="range"
              min={0}
              max={360}
              step={5}
              value={lightAngle}
              onChange={(e) => onUpdateData({ lightAngle: parseFloat(e.target.value) })}
              className="w-full accent-amber-400"
            />
          </label>
          <div className="flex items-center justify-end gap-1">
            {objects.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  onUpdateData({
                    sceneObjects: objects.filter((o) => o.id !== selectedObj.id),
                  })
                }
                className="cursor-pointer rounded bg-red-500/15 px-1.5 py-0.5 text-red-400 hover:bg-red-500/25"
              >
                <Trash2 className="size-3" />
              </button>
            )}
            <button
              type="button"
              onClick={captureSnapshot}
              className="inline-flex cursor-pointer items-center gap-1 rounded bg-[#f472b6]/20 px-2 py-0.5 font-medium text-[#f472b6] hover:bg-[#f472b6]/30"
            >
              <Camera className="size-3" />
              输出参考
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
