import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "@/lib/format";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

/** Primary is petrol (one per view), secondary is an outline, ghost is text only. Labels: verb first, max 3 words. */
export function buttonClass(variant: ButtonVariant = "secondary", size: "sm" | "md" = "md"): string {
  return cx(
    "inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors",
    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-petrol",
    "disabled:cursor-not-allowed disabled:opacity-50",
    size === "sm" ? "h-8 px-3 text-[13px]" : "h-9 px-4 text-sm",
    variant === "primary" && "bg-petrol text-on-petrol hover:bg-petrol-strong",
    variant === "secondary" && "border border-line-strong bg-surface text-ink hover:bg-surface-sunken",
    variant === "ghost" && "text-petrol hover:bg-petrol-tint",
    variant === "danger" && "border border-line-strong bg-surface text-risk hover:bg-risk-tint",
  );
}

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: "sm" | "md";
  href?: string;
  icon?: ReactNode;
};

export function Button({ variant = "secondary", size = "md", href, icon, className, children, type, ...rest }: Props) {
  const cls = cx(buttonClass(variant, size), className);
  if (href) {
    return (
      <Link href={href} className={cls}>
        {icon}
        {children}
      </Link>
    );
  }
  return (
    <button type={type ?? "button"} className={cls} {...rest}>
      {icon}
      {children}
    </button>
  );
}
