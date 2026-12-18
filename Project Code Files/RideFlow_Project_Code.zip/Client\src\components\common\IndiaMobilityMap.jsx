import { useId } from 'react';

/**
 * Stylized static SVG map showing Indian intercity & local corridors.
 * Palette matches RideFlow Black, White, Red, and Peach tokens.
 */
export function IndiaMobilityMap({ compact = false }) {
  const uid = useId();

  return (
    <div className={`rf-map-card ${compact ? 'rf-map-card--compact' : ''}`}>
      <div className="rf-map-header">
        <span className="rf-map-tag">India Network</span>
        <span className="rf-map-note">Sample route preview</span>
      </div>

      <div className="rf-map-canvas">
        <svg
          viewBox="0 0 420 440"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="rf-map-svg"
          role="img"
          aria-label="Stylized map of India showing sample Bike, Cab, and Bus corridor from Nellore to Chennai"
        >
          <defs>
            <pattern id={`${uid}-grid`} width="24" height="24" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1" fill="#E5E5E5" />
            </pattern>
          </defs>

          <rect width="420" height="440" fill="#FAF9F6" />
          <rect width="420" height="440" fill={`url(#${uid}-grid)`} />

          {/* Stylized silhouette of India */}
          <path
            d="M150 20L184 18L204 38L186 58L202 82L236 112L264 124L276 114L292 124L322 114L358 100L378 122L358 152L350 182L332 190L328 166L302 166L294 196L282 214L266 244L236 276L216 302L204 334L202 368L184 402L164 426L148 402L134 366L122 320L110 278L108 242L94 226L72 224L56 206L74 192L54 182L78 166L96 138L84 114L110 92L126 60L122 38L150 20Z"
            fill="#FFFFFF"
            stroke="#F6C7B5"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />

          {/* Subtle corridor threads */}
          <path
            d="M148 118C128 164 114 208 114 252C114 292 140 318 166 340"
            stroke="#E5E5E5"
            strokeWidth="2"
            strokeDasharray="4 4"
          />
          <path
            d="M148 118C194 152 246 176 286 204"
            stroke="#E5E5E5"
            strokeWidth="2"
            strokeDasharray="4 4"
          />
          <path
            d="M186 272C212 246 250 226 286 204"
            stroke="#E5E5E5"
            strokeWidth="2"
            strokeDasharray="4 4"
          />

          {/* City hubs */}
          <g>
            <circle cx="148" cy="118" r="4.5" fill="#FFFFFF" stroke="#111111" strokeWidth="2" />
            <text x="157" y="122" fill="#111111" fontSize="11" fontWeight="600" fontFamily="sans-serif">
              Delhi
            </text>
          </g>
          <g>
            <circle cx="114" cy="252" r="4.5" fill="#FFFFFF" stroke="#111111" strokeWidth="2" />
            <text x="58" y="256" fill="#111111" fontSize="11" fontWeight="600" fontFamily="sans-serif">
              Mumbai
            </text>
          </g>
          <g>
            <circle cx="286" cy="204" r="4.5" fill="#FFFFFF" stroke="#111111" strokeWidth="2" />
            <text x="295" y="208" fill="#111111" fontSize="11" fontWeight="600" fontFamily="sans-serif">
              Kolkata
            </text>
          </g>
          <g>
            <circle cx="164" cy="338" r="4.5" fill="#FFFFFF" stroke="#111111" strokeWidth="2" />
            <text x="86" y="343" fill="#111111" fontSize="11" fontWeight="600" fontFamily="sans-serif">
              Bengaluru
            </text>
          </g>

          {/* Active Sample Corridor: Nellore -> Chennai */}
          <path
            d="M210 294C238 308 234 334 203 346"
            stroke="#E54848"
            strokeWidth="4"
            strokeLinecap="round"
          />

          <g transform="translate(226, 286)">
            <rect x="0" y="0" width="44" height="19" rx="9.5" fill="#FFF0E9" stroke="#F6C7B5" strokeWidth="1.2" />
            <text x="22" y="13" textAnchor="middle" fill="#CF3737" fontSize="9.5" fontWeight="700" fontFamily="sans-serif">
              BIKE
            </text>
          </g>
          <g transform="translate(240, 314)">
            <rect x="0" y="0" width="42" height="19" rx="9.5" fill="#111111" stroke="#111111" strokeWidth="1.2" />
            <text x="21" y="13" textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="700" fontFamily="sans-serif">
              CAB
            </text>
          </g>
          <g transform="translate(226, 344)">
            <rect x="0" y="0" width="42" height="19" rx="9.5" fill="#FFFFFF" stroke="#E5E5E5" strokeWidth="1.2" />
            <text x="21" y="13" textAnchor="middle" fill="#111111" fontSize="9.5" fontWeight="700" fontFamily="sans-serif">
              BUS
            </text>
          </g>

          {/* Source & Destination Pins */}
          <circle cx="210" cy="294" r="9" fill="#E54848" fillOpacity="0.18" />
          <circle cx="210" cy="294" r="5.5" fill="#E54848" stroke="#FFFFFF" strokeWidth="2" />
          <rect x="132" y="274" width="66" height="22" rx="6" fill="#FFFFFF" stroke="#F6C7B5" />
          <text x="165" y="289" textAnchor="middle" fill="#111111" fontSize="11" fontWeight="700" fontFamily="sans-serif">
            Nellore
          </text>

          <circle cx="203" cy="346" r="9" fill="#111111" fillOpacity="0.14" />
          <circle cx="203" cy="346" r="5.5" fill="#111111" stroke="#FFFFFF" strokeWidth="2" />
          <rect x="198" y="366" width="70" height="22" rx="6" fill="#FFFFFF" stroke="#E5E5E5" />
          <text x="233" y="381" textAnchor="middle" fill="#111111" fontSize="11" fontWeight="700" fontFamily="sans-serif">
            Chennai
          </text>

          <g transform="translate(18, 378)">
            <rect x="0" y="0" width="150" height="44" rx="8" fill="#FFFFFF" stroke="#E5E5E5" />
            <text x="12" y="18" fill="#777777" fontSize="9.5" fontWeight="600" fontFamily="sans-serif">
              SAMPLE ROUTE
            </text>
            <text x="12" y="34" fill="#111111" fontSize="12" fontWeight="700" fontFamily="sans-serif">
              Nellore &#8594; Chennai
            </text>
          </g>
        </svg>
      </div>

      <div className="rf-map-legend">
        <div className="rf-map-legend-items">
          <span className="rf-legend-item">
            <span className="rf-dot rf-dot--red" /> Bike
          </span>
          <span className="rf-legend-item">
            <span className="rf-dot rf-dot--black" /> Cab
          </span>
          <span className="rf-legend-item">
            <span className="rf-dot rf-dot--peach" /> Bus
          </span>
        </div>
        <span>Every ride. One account.</span>
      </div>
    </div>
  );
}
