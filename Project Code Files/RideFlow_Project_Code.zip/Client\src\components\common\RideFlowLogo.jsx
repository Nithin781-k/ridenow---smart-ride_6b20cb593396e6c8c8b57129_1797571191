/**
 * Unified RideFlow brand emblem combining Bike, Cab, and Bus along one continuous route.
 * Palette: Rich Black (#111111), Pure White (#FFFFFF), Accent Red (#E54848), Soft Peach (#F6C7B5).
 */
export function RideFlowLogo({
  variant = 'compact',
  size = 'md',
  showSubtitle = false,
  className = '',
}) {
  const dimensions = {
    sm: 32,
    md: 38,
    lg: 46,
  };
  const iconPx = dimensions[size] || dimensions.md;

  return (
    <span className={`rf-logo rf-logo--${size} ${className}`.trim()}>
      <svg
        width={iconPx}
        height={iconPx}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="rf-logo-mark"
        aria-hidden="true"
      >
        <rect x="2" y="2" width="60" height="60" rx="14" fill="#111111" />
        <rect
          x="6"
          y="6"
          width="52"
          height="52"
          rx="11"
          fill="#1C1C1C"
          stroke="#E54848"
          strokeOpacity="0.3"
          strokeWidth="1.2"
        />

        {/* Continuous route ribbon */}
        <path
          d="M11 46C18 46 21 36 29.5 36C38 36 40 22 49 22H53"
          stroke="#F6C7B5"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <path
          d="M11 46C18 46 21 36 29.5 36C38 36 40 22 49 22H53"
          stroke="#E54848"
          strokeWidth="2.1"
          strokeLinecap="round"
        />

        {/* Bike crest */}
        <circle cx="15" cy="43.5" r="4.2" fill="#E54848" />
        <circle cx="15" cy="43.5" r="1.6" fill="#FFFFFF" />
        <path
          d="M15 39.2L18.8 34H23.2"
          stroke="#FFFFFF"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Cab silhouette */}
        <path
          d="M23.8 34.2C24.8 29.4 28 27 32.2 27C35.8 27 38.2 29.3 39.2 33L23.8 34.2Z"
          fill="#F6C7B5"
        />
        <path
          d="M28 31.3H34.8"
          stroke="#111111"
          strokeWidth="1.8"
          strokeLinecap="round"
        />

        {/* Bus silhouette */}
        <rect x="38" y="13" width="15" height="10.5" rx="2.8" fill="#FFFFFF" />
        <rect x="40.3" y="15.4" width="4.4" height="3.6" rx="0.8" fill="#111111" />
        <rect x="46.3" y="15.4" width="4.4" height="3.6" rx="0.8" fill="#111111" />

        {/* Destination marker */}
        <circle cx="51.5" cy="14" r="3.4" fill="#E54848" stroke="#111111" strokeWidth="1.4" />
      </svg>

      {variant !== 'mark' && (
        <span className="rf-logo-text-group">
          <span className="rf-wordmark">
            Ride<span className="rf-wordmark-accent">Flow</span>
          </span>
          {(showSubtitle || variant === 'full') && (
            <span className="rf-wordmark-sub">Bike &middot; Cab &middot; Bus</span>
          )}
        </span>
      )}
    </span>
  );
}
