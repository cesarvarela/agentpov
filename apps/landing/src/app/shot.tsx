import Image, { type StaticImageData } from "next/image";

/**
 * A capture of the real app, taken at 2x. `phone` is the same panel captured in
 * a narrower window, so its text stays readable on small screens.
 */
export function Shot({
  src,
  phone,
  alt,
  priority = false,
}: {
  src: StaticImageData;
  phone?: StaticImageData;
  alt: string;
  priority?: boolean;
}) {
  return (
    <picture>
      {phone ? (
        <source
          media="(max-width: 639px)"
          srcSet={phone.src}
          width={phone.width}
          height={phone.height}
        />
      ) : null}
      <Image
        src={src}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        className="border-om-border h-auto w-full rounded-lg border"
      />
    </picture>
  );
}
