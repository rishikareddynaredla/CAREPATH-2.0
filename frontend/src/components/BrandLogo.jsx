export function BrandSymbol({ size = 32 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="9" fill="#171717" />
      <path
        d="M9 24.5C9 18.5 14 17 18 17C22 17 26.5 15 27 10.5"
        stroke="#A59BFF"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M9 12.5C12.5 12.5 15 15.5 18 17C21 18.5 23.5 14.5 27 10.5"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="9" cy="12.5" r="2.2" fill="#FFFFFF" />
      <circle cx="9" cy="24.5" r="2.2" fill="#A59BFF" />
      <circle cx="27" cy="10.5" r="2.8" fill="#6D5DFB" stroke="#FFFFFF" strokeWidth="1.5" />
    </svg>
  );
}

export function BrandWordmark({ subtitle, size = 32 }) {
  return (
    <span className="cp-brand-lockup">
      <BrandSymbol size={size} />
      <span className="cp-brand-words">
        <strong>CAREPATH</strong>
        {subtitle && <small>{subtitle}</small>}
      </span>
    </span>
  );
}

export const BRAND_TAGLINE = 'The right support. The right department. At the right time.';
