import { NextRequest, NextResponse } from "next/server";
import {
  dedupeProjectsServer,
  deleteProjectServer,
  listProjectsServer,
  saveProjectServer,
} from "@/lib/server/storage";

export async function GET() {
  return NextResponse.json({ projects: listProjectsServer() });
}

export async function POST(req: NextRequest) {
  try {
    const project = await req.json();
    if (!project?.id) {
      return NextResponse.json({ error: "缺少 project.id" }, { status: 400 });
    }
    const projects = saveProjectServer(project);
    return NextResponse.json({ ok: true, projects });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "保存项目失败" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const dedupe = req.nextUrl.searchParams.get("dedupe");
  if (dedupe === "1") {
    const keepId = req.nextUrl.searchParams.get("keepId") || undefined;
    const result = dedupeProjectsServer(keepId);
    return NextResponse.json({ ok: true, ...result });
  }
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "缺少 id" }, { status: 400 });
  const projects = deleteProjectServer(id);
  return NextResponse.json({ ok: true, projects });
}
