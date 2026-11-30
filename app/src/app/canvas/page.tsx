import React, { Suspense } from "react";
import { CanvasEditor } from "@/components/canvas/CanvasEditor";

export default function CanvasPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen w-screen items-center justify-center bg-[#101012] text-[14px] text-white/70">
          正在初始化无限画布工作台...
        </div>
      }
    >
      <CanvasEditor />
    </Suspense>
  );
}
