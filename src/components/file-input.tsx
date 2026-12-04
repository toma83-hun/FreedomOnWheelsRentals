"use client";
import type { ChangeEvent, InputHTMLAttributes } from "react";

/** The server accepts at most 12 MB per form submission; keep a margin for the other form fields. */
export const MAX_UPLOAD_TOTAL_BYTES = 11 * 1024 * 1024;

/**
 * File input that checks sizes in the browser BEFORE uploading. Without this, a submission over the
 * server's request limit is dropped with no message to the user.
 */
export function FileInput({ maxFileBytes, maxTotalBytes = MAX_UPLOAD_TOTAL_BYTES, onChange, ...props }: InputHTMLAttributes<HTMLInputElement> & { maxFileBytes?: number; maxTotalBytes?: number }) {
  function check(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.currentTarget.files ?? []);
    const mb = (n: number) => `${Math.round((n / 1048576) * 10) / 10} MB`;
    const total = files.reduce((n, f) => n + f.size, 0);
    const big = maxFileBytes ? files.find((f) => f.size > maxFileBytes) : undefined;
    let msg = "";
    if (big) msg = `"${big.name}" is ${mb(big.size)}. Each file must be ${mb(maxFileBytes!)} or smaller.`;
    else if (total > maxTotalBytes) msg = files.length > 1
      ? `These ${files.length} files total ${mb(total)}. Please upload ${mb(maxTotalBytes)} or less at a time: choose fewer photos and upload the rest afterwards.`
      : `This file is ${mb(total)}. Files must be ${mb(maxTotalBytes)} or smaller.`;
    e.currentTarget.setCustomValidity(msg);
    if (msg) e.currentTarget.reportValidity();
    onChange?.(e);
  }
  return <input type="file" {...props} onChange={check} />;
}
