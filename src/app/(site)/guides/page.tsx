import { PostList } from "@/components/post-views";
import { pageMeta } from "@/lib/seo";

export const generateMetadata = () => pageMeta({ title: "RV Travel Guides from San Diego", description: "Original RV road-trip guides from San Diego: national parks, beaches, mountains and events across Southern California and the Southwest.", path: "/guides" });

export default function Page() {
  return <PostList type="guide" intro="Practical, owner-reviewed guides for RV trips from San Diego." />;
}
