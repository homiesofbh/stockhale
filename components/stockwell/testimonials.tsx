import { Suspense } from "react";
import { unstable_cache } from "next/cache";
import { CACHE_TAGS } from "@/lib/config/cache-tags";
import { getEnv } from "@/lib/config/env";
import type { PublicTestimonialDto } from "@/lib/dto/admin.dto";
import { withDatabase } from "@/lib/stockwell/database";
import { publicTestimonials } from "@/services/admin.service";
import { TestimonialSectionClient } from "./testimonials-client";

const getCachedPublicTestimonials = unstable_cache(
  async (): Promise<PublicTestimonialDto[]> => {
    if (!getEnv().DATABASE_URL) return [];
    try {
      const { testimonials } = await withDatabase(publicTestimonials);
      return testimonials;
    } catch {
      return [];
    }
  },
  [CACHE_TAGS.publicTestimonials],
  {
    revalidate: 300,
    tags: [CACHE_TAGS.publicTestimonials],
  },
);

async function TestimonialSectionLoader() {
  const items = await getCachedPublicTestimonials();
  return <TestimonialSectionClient items={items} />;
}

function TestimonialSectionFallback() {
  return <TestimonialSectionClient items={[]} />;
}

export function TestimonialSection() {
  return (
    <Suspense fallback={<TestimonialSectionFallback />}>
      <TestimonialSectionLoader />
    </Suspense>
  );
}
