import { PostPage, postMeta } from "@/components/post-views";

export const dynamicParams = true;
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return postMeta("guide", (await params).slug);
}
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <PostPage type="guide" slug={(await params).slug} />;
}
