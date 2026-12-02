"use client";

import { useId, type SVGProps } from "react";

export interface LogoIconProps extends SVGProps<SVGSVGElement> {
  /** Render as a single-color glyph using `currentColor` instead of the iridescent spectrum. */
  monochrome?: boolean;
}

const CROWN_PATH =
  "M22.2 6.4H24.6C25.3 6.4 25.8 6.9 25.8 7.6V8.4H21.0V7.6C21.0 6.9 21.5 6.4 22.2 6.4Z";
const VISOR_PATH =
  "M16 8.4C22.4 8.4 27.6 9.3 28.4 12.4H29.4C30.1 12.4 30.6 13.0 30.6 13.8V17.6C30.6 18.4 30.1 19.0 29.4 19.0H28.3C27.5 22.5 25.0 24.4 21.3 24.4C19.0 24.4 17.9 22.7 17.1 21.0C16.7 20.1 15.3 20.1 14.9 21.0C14.1 22.7 13.0 24.4 10.7 24.4C7.0 24.4 4.5 22.5 3.7 19.0H2.6C1.9 19.0 1.4 18.4 1.4 17.6V13.8C1.4 13.0 1.9 12.4 2.6 12.4H3.6C4.4 9.3 9.6 8.4 16 8.4ZM8.6 12.5C8.1 13.0 8.1 13.9 8.6 14.4L10.5 16.1L8.6 17.8C8.1 18.3 8.1 19.2 8.6 19.7C9.1 20.2 10.0 20.2 10.5 19.7L13.5 17.0C14.1 16.5 14.1 15.7 13.5 15.2L10.5 12.5C10.0 12.0 9.1 12.0 8.6 12.5ZM18.2 17.2A1.4 1.4 0 0 0 18.2 20.0H22.4A1.4 1.4 0 0 0 22.4 17.2H18.2Z";

/**
 * agentpov brand mark: solid VR code-visor silhouette with top hardware dial
 * and `>_` coding-agent prompt carved in negative space, filled with a
 * multi-agent iridescent sweep derived from the `om-*` palette.
 */
export function LogoIcon({ monochrome = false, ...props }: LogoIconProps) {
  const gradientId = useId();
  const fill = monochrome ? "currentColor" : `url(#${gradientId})`;

  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      {!monochrome ? (
        <defs>
          <linearGradient
            id={gradientId}
            x1="2"
            y1="8"
            x2="30"
            y2="24"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="var(--om-orange, #d97757)" />
            <stop offset="35%" stopColor="var(--om-amber, #e8b04c)" />
            <stop offset="70%" stopColor="var(--om-teal, #4fc7c0)" />
            <stop offset="100%" stopColor="var(--om-violet, #a78bfa)" />
          </linearGradient>
        </defs>
      ) : null}
      <g fill={fill}>
        <path d={CROWN_PATH} />
        <path fillRule="evenodd" d={VISOR_PATH} />
      </g>
    </svg>
  );
}
