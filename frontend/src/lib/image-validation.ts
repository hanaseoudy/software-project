// frontend/src/lib/image-validation.ts
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png"];
export const IMAGE_LIMITS = {
  post: 5,
  activity: 5,
  hotel: 5,
  airlineLogo: 1,
} as const;

export function validateImageFiles(
  files: File[],
  currentCount: number,
  maxFiles: number,
) {
  const valid: File[] = [];
  const errors: string[] = [];

  for (const file of files) {
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      errors.push(`${file.name}: only JPG or PNG images are allowed.`);
      continue;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      errors.push(`${file.name}: file is larger than 5 MB.`);
      continue;
    }
    valid.push(file);
  }

  const remaining = maxFiles - currentCount;
  if (valid.length > remaining) {
    errors.push(
      remaining <= 0
        ? `Limit reached: at most ${maxFiles} image${maxFiles === 1 ? "" : "s"} allowed.`
        : `You can add only ${remaining} more image${remaining === 1 ? "" : "s"} (max ${maxFiles}).`,
    );
    return { valid: [], errors }; // too many: upload none, so the user picks again
  }
  return { valid, errors };
}
