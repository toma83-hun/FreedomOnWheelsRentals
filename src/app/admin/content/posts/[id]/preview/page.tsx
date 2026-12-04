import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { one } from "@/lib/db";
import type { Post } from "@/lib/content";
import { PostArticle } from "@/components/post-views";

export const metadata = { title: "Preview", robots: { index: false } };

export default async function Preview({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const p = await one<Post>("SELECT p.*, m.storage_key cover_key FROM posts p LEFT JOIN media m ON m.id=p.cover_media_id WHERE p.id=$1", [id]);
  if (!p) notFound();
  return <div className="bg-sand-50"><PostArticle post={p} preview /></div>;
}
