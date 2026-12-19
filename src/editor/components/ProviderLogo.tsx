import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export interface ProviderLogoProps {
  name: string;
  logoCode: string;
  logoUrl?: string;
  logoDarkUrl?: string;
  logoPadded?: boolean;
  size?: "xs" | "sm" | "md" | "lg";
  selected?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ProviderLogoProps["size"]>, string> = {
  xs: "size-4 rounded-[3px] text-[8px]",
  sm: "size-5 rounded-lg text-[9px]",
  md: "size-6 rounded-lg text-[10px]",
  lg: "size-9 rounded-lg text-xs",
};

const PADDED_IMG_CLASSES: Record<NonNullable<ProviderLogoProps["size"]>, string> = {
  xs: "p-[1px]",
  sm: "p-[2px]",
  md: "p-[3px]",
  lg: "p-1.5",
};

export function ProviderLogo({
  name,
  logoCode,
  logoUrl,
  logoDarkUrl,
  logoPadded = false,
  size = "md",
  selected = false,
  className,
}: ProviderLogoProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logoUrl, logoDarkUrl]);

  const hasLogo = Boolean(logoUrl && !failed);
  const sizeClass = SIZE_CLASSES[size];

  if (!hasLogo) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex shrink-0 items-center justify-center font-mono font-semibold ring-1",
          sizeClass,
          selected || size === "lg"
            ? "bg-zinc-900 text-white ring-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:ring-zinc-100"
            : "bg-black/5 text-zinc-700 ring-black/10 dark:bg-white/5 dark:text-zinc-300 dark:ring-white/10",
          className
        )}
      >
        {String(logoCode || name.slice(0, 2)).slice(0, 2).toUpperCase()}
      </span>
    );
  }

  const imgClass = cn(
    "size-full object-contain select-none",
    logoPadded ? PADDED_IMG_CLASSES[size] : "object-cover"
  );

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden ring-1 transition-shadow duration-150",
        sizeClass,
        logoPadded
          ? "bg-white dark:bg-zinc-800"
          : "bg-white dark:bg-zinc-900",
        selected
          ? "ring-zinc-900/30 dark:ring-white/30"
          : "ring-black/10 dark:ring-white/10",
        className
      )}
      data-provider-logo={name}
    >
      {logoDarkUrl ? (
        <>
          <img
            alt=""
            className={cn(imgClass, "dark:hidden")}
            decoding="async"
            loading="lazy"
            onError={() => setFailed(true)}
            src={logoUrl}
          />
          <img
            alt=""
            className={cn(imgClass, "hidden dark:block")}
            decoding="async"
            loading="lazy"
            onError={() => setFailed(true)}
            src={logoDarkUrl}
          />
        </>
      ) : (
        <img
          alt=""
          className={imgClass}
          decoding="async"
          loading="lazy"
          onError={() => setFailed(true)}
          src={logoUrl}
        />
      )}
    </span>
  );
}
