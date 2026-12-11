import React from 'react';

export const JumpscareOverlay: React.FC = () => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-black">
      {/* Harsh Red & White Strobe Flash */}
      <div className="animate-strobe pointer-events-none absolute inset-0 bg-red-600/70 mix-blend-screen" />

      {/* Lunging Horror Entity Face */}
      <div className="animate-jumpscare relative flex h-full w-full items-center justify-center">
        <svg
          className="h-[88vh] w-[92vw] max-w-lg drop-shadow-[0_0_45px_rgba(220,38,38,0.85)]"
          viewBox="0 0 300 380"
        >
          {/* Distorted Pale Skull-like Silhouette */}
          <path
            d="M150 20 C75 20, 35 88, 42 180 C48 255, 85 355, 150 365 C215 355, 252 255, 258 180 C265 88, 225 20, 150 20 Z"
            fill="#141115"
            stroke="#3f1419"
            strokeWidth="4"
          />
          {/* Deep Hollow Eye Sockets */}
          <ellipse cx="98" cy="145" rx="34" ry="42" fill="#000" />
          <ellipse cx="202" cy="145" rx="34" ry="42" fill="#000" />
          {/* Piercing Glowing Crimson Pupils */}
          <circle cx="98" cy="145" r="11" fill="#ef4444" />
          <circle cx="98" cy="145" r="4" fill="#ffffff" />
          <circle cx="202" cy="145" r="11" fill="#ef4444" />
          <circle cx="202" cy="145" r="4" fill="#ffffff" />

          {/* Hollow Nasal Cavity */}
          <polygon points="150,180 136,216 164,216" fill="#000" />

          {/* Screaming Stretched Jaw */}
          <path
            d="M84 248 Q150 220 216 248 Q226 322 150 344 Q74 322 84 248 Z"
            fill="#000"
            stroke="#7f1d1d"
            strokeWidth="3"
          />
          {/* Jagged Teeth Silhouettes */}
          <polygon points="104,248 112,272 120,245" fill="#d4d4d8" />
          <polygon points="130,242 138,270 146,241" fill="#d4d4d8" />
          <polygon points="156,241 164,270 172,242" fill="#d4d4d8" />
          <polygon points="182,245 190,272 198,248" fill="#d4d4d8" />

          <polygon points="112,326 120,300 128,330" fill="#a1a1aa" />
          <polygon points="144,335 150,304 156,335" fill="#a1a1aa" />
          <polygon points="172,330 180,300 188,326" fill="#a1a1aa" />
        </svg>
      </div>
    </div>
  );
};
