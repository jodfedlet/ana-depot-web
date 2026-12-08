import { type ImgHTMLAttributes, useState } from "react";

const FALLBACK = "/sample/placeholder.svg";

export type ImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "alt"> & {
  src: string;
  alt: string;
  /** Fill the (positioned) parent: absolutely positioned, 100% × 100%. Combine with `object-cover` and a `sizes` hint. */
  fill?: boolean;
};

/**
 * The storefront's image element: a plain `<img>` (no image-optimization server exists: the API already serves product images from the public R2/CDN origin).
 *  - Lazy by default (`loading="lazy"`, `decoding="async"`); pass `loading="eager"` + `fetchPriority="high"` for the one above-the-fold hero image.
 *  - `fill` reproduces the previous layout contract (the parent sets the box; the image covers it).
 *  - An image that fails to load (deleted object, bad URL) is replaced by the neutral placeholder instead of a broken-image icon.
 */
export default function Image({ src, alt, fill, style, loading, decoding, onError, ...props }: ImageProps) {
  const [failed, setFailed] = useState<string | null>(null);
  const shown = failed === src ? FALLBACK : src;
  return (
    <img
      {...props}
      src={shown}
      alt={alt}
      loading={loading ?? "lazy"}
      decoding={decoding ?? "async"}
      style={fill ? { position: "absolute", inset: 0, width: "100%", height: "100%", ...style } : style}
      onError={(e) => {
        if (src && src !== FALLBACK) setFailed(src);
        onError?.(e);
      }}
    />
  );
}
