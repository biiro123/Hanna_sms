import React from 'react';

interface SchoolCrestProps {
  className?: string;
}

export const SchoolCrest: React.FC<SchoolCrestProps> = ({ className = 'w-14 h-14' }) => {
  return (
    <svg
      viewBox="0 0 140 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Hanna Islamic Primary School Crest"
    >
      {/* Outer Green Oval Frame */}
      <ellipse
        cx="70"
        cy="54"
        rx="48"
        ry="44"
        fill="#FFFFFF"
        stroke="#155734"
        strokeWidth="3"
      />
      <ellipse
        cx="70"
        cy="54"
        rx="42"
        ry="38"
        fill="none"
        stroke="#155734"
        strokeWidth="1"
        strokeOpacity="0.45"
      />

      {/* Top School Name */}
      <text
        x="70"
        y="30"
        textAnchor="middle"
        fill="#155734"
        fontSize="8.2"
        fontWeight="700"
        fontFamily="Plus Jakarta Sans, sans-serif"
      >
        HANNA ISLAMIC
      </text>
      <text
        x="70"
        y="39"
        textAnchor="middle"
        fill="#155734"
        fontSize="7.4"
        fontWeight="700"
        fontFamily="Plus Jakarta Sans, sans-serif"
      >
        PRIMARY SCHOOL
      </text>

      {/* Crescent and Star (Left) */}
      <path
        d="M46 47C40.5 47 36 51.5 36 57C36 62.5 40.5 67 46 67C42.8 65.3 41 61.5 41 57C41 52.5 42.8 48.7 46 47Z"
        fill="#155734"
      />
      <polygon
        points="49,53 50.3,56 53.5,56.2 51,58.3 51.8,61.4 49,59.7 46.2,61.4 47,58.3 44.5,56.2 47.7,56"
        fill="#155734"
      />

      {/* Open Quran on Stand (Right) */}
      <ellipse cx="83" cy="57" rx="17" ry="11" fill="#F8FAFC" stroke="#78350F" strokeWidth="1.8" />
      <path d="M70 50C75 48 80 50 83 53C86 50 91 48 96 50V61C91 59 86 60 83 63C80 60 75 59 70 61V50Z" fill="#FFFBEB" stroke="#78350F" strokeWidth="1.4" />
      <line x1="83" y1="53" x2="83" y2="63" stroke="#78350F" strokeWidth="1.2" />
      <path d="M74 63L92 67M92 63L74 67" stroke="#78350F" strokeWidth="1.8" strokeLinecap="round" />

      {/* Bottom Ribbon */}
      <path d="M18 82L34 86V98L18 93L24 87.5L18 82Z" fill="#FFFFFF" stroke="#155734" strokeWidth="2" />
      <path d="M122 82L106 86V98L122 93L116 87.5L122 82Z" fill="#FFFFFF" stroke="#155734" strokeWidth="2" />
      <rect x="32" y="83" width="76" height="23" rx="2" fill="#FFFFFF" stroke="#155734" strokeWidth="2" />
      <text
        x="70"
        y="93"
        textAnchor="middle"
        fill="#155734"
        fontSize="7"
        fontWeight="700"
        fontFamily="DM Sans, sans-serif"
      >
        With Kuran We Live
      </text>
      <text
        x="70"
        y="102"
        textAnchor="middle"
        fill="#155734"
        fontSize="7.2"
        fontWeight="600"
      >
        نحيا بالقرآن
      </text>
    </svg>
  );
};
