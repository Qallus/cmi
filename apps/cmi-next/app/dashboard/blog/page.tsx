import { notFound } from "next/navigation";
import { sessionCanManageSiteContent } from "@/lib/site-content/guard";
import { loadBlogPosts } from "@/lib/blog/data";
import { BlogClient } from "./blog-client";

export const metadata = { title: "Blog — CMI Dashboard" };

export const dynamic = "force-dynamic";

export default async function BlogPage() {
  if (!(await sessionCanManageSiteContent())) notFound();
  try {
    const posts = await loadBlogPosts();
    return <BlogClient initialPosts={posts} />;
  } catch {
    return <BlogClient initialPosts={[]} />;
  }
}
