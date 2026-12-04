import { PostList } from "@/components/post-views";
import { pageMeta } from "@/lib/seo";

export const generateMetadata = () => pageMeta({ title: "RV Travel Blog", description: "News, tips and stories from FreedomOnWheels Rentals.", path: "/blog" });

export default function Page() {
  return <PostList type="blog" intro="Tips, news and stories from the road." />;
}
