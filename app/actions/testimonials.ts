"use server";

import { revalidatePublicTestimonials } from "@/lib/config/cache-tags";
import { actionErr, actionOk, AppError, type ActionResult } from "@/lib/errors";
import { withDatabase } from "@/lib/stockwell/database";
import { submitTestimonialSchema } from "@/lib/validation/admin.schema";
import { submitTestimonial } from "@/services/admin.service";
import { getServerSession } from "@/services/auth.service";

export async function submitTestimonialAction(input: {
  name: string;
  business?: string;
  quote: string;
  rating: number;
}): Promise<ActionResult<{ ok: true }>> {
  try {
    const parsed = submitTestimonialSchema.parse(input);
    const user = await getServerSession();
    if (!user) {
      throw new AppError("Sign in to continue.", 401);
    }
    const result = await withDatabase(() => submitTestimonial(user, parsed));
    revalidatePublicTestimonials();
    return actionOk(result);
  } catch (error) {
    return actionErr(error, "Could not submit testimonial.");
  }
}
