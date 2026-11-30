import { NextRequest, NextResponse } from "next/server";
import {
  deleteWorkflowServer,
  listWorkflowsServer,
  saveWorkflowServer,
} from "@/lib/server/storage";

export async function GET() {
  return NextResponse.json({ workflows: listWorkflowsServer() });
}

export async function POST(req: NextRequest) {
  try {
    const wf = await req.json();
    if (!wf?.id || !Array.isArray(wf.nodes)) {
      return NextResponse.json({ error: "无效的工作流模板数据" }, { status: 400 });
    }
    const workflows = saveWorkflowServer(wf);
    return NextResponse.json({ ok: true, workflows });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "保存工作流失败" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "缺少 id" }, { status: 400 });
  const workflows = deleteWorkflowServer(id);
  return NextResponse.json({ ok: true, workflows });
}
