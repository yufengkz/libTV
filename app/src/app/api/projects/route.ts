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
    const body = await req.json();
    // 兼容两种入参：直接传 project，或传 { project, baseUpdatedAt }
    const project = body?.project && body.project.id ? body.project : body;
    const baseUpdatedAt =
      typeof body?.baseUpdatedAt === "number"
        ? body.baseUpdatedAt
        : typeof project?.updatedAt === "number"
        ? project.updatedAt
        : undefined;
    if (!project?.id) {
      return NextResponse.json({ error: "缺少 project.id" }, { status: 400 });
    }
    const result = saveProjectServer(project, baseUpdatedAt);
    if (result.conflict) {
      return NextResponse.json(
        {
          ok: false,
          conflict: true,
          error: "工程已在别处更新，本次写入被拦下，请刷新后重试",
          projects: result.projects,
          projectUpdatedAt: result.projectUpdatedAt,
        },
        { status: 409 }
      );
    }
    return NextResponse.json({
      ok: true,
      conflict: false,
      projects: result.projects,
      projectUpdatedAt: result.projectUpdatedAt,
    });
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
