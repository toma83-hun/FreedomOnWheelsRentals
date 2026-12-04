import { PostPage, postMeta } from "@/components/post-views";

export const dynamicParams = true;
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return postMeta("blog", (await params).slug);
}
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <PostPage type="blog" slug={(await params).slug} />;
}
