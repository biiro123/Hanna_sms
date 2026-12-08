import React, { useId } from 'react';

interface SchoolCrestProps {
  className?: string;
}

/**
 * Official crest of Hanna Islamic Primary School (P.O Box 1, Butaleja, Uganda):
 * Double dark forest-green circular seal, curved "HANNA ISLAMIC / PRIMARY SCHOOL" arc text,
 * green crescent & star on left, framed open Quran on crossed Rehal stand on right,
 * and curved bottom scroll ribbon reading "With Kuran We Live / نحي بالقرآن".
 */
export const SchoolCrest: React.FC<SchoolCrestProps> = ({ className = 'w-14 h-14' }) => {
  const rawId = useId().replace(/:/g, '');
  const arcOuterId = `hips-arc-outer-${rawId}`;
  const arcInnerId = `hips-arc-inner-${rawId}`;
  const ribbonTextTopId = `hips-ribbon-top-${rawId}`;
  const ribbonTextSubId = `hips-ribbon-sub-${rawId}`;

  return (
    <svg
      viewBox="0 0 220 206"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Hanna Islamic Primary School Crest"
    >
      <defs>
        {/* Top curved arcs centered on (110, 96) going clockwise left-to-right across the upper semicircle */}
        <path id={arcOuterId} d="M 46 96 A 64 64 0 0 1 174 96" />
        <path id={arcInnerId} d="M 60 96 A 50 50 0 0 1 160 96" />
        {/* Smooth bottom ribbon baseline paths */}
        <path id={ribbonTextTopId} d="M 48 162 Q 110 176 172 162" />
        <path id={ribbonTextSubId} d="M 54 176 Q 110 190 166 176" />
      </defs>

      {/* Circular Seal Background & Double Forest-Green Borders */}
      <circle cx="110" cy="96" r="88" fill="#FFFFFF" stroke="#1B512D" strokeWidth="2.8" />
      <circle cx="110" cy="96" r="81.5" fill="none" stroke="#1B512D" strokeWidth="3.2" />

      {/* Arched Header School Name */}
      <text
        fill="#1B512D"
        fontSize="12.5"
        fontWeight="800"
        fontFamily="Plus Jakarta Sans, Arial, sans-serif"
        letterSpacing="0.8"
      >
        <textPath href={`#${arcOuterId}`} startOffset="50%" textAnchor="middle">
          HANNA ISLAMIC
        </textPath>
      </text>

      <text
        fill="#1B512D"
        fontSize="10.8"
        fontWeight="800"
        fontFamily="Plus Jakarta Sans, Arial, sans-serif"
        letterSpacing="0.6"
      >
        <textPath href={`#${arcInnerId}`} startOffset="50%" textAnchor="middle">
          PRIMARY SCHOOL
        </textPath>
      </text>

      {/* Left Symbol: Islamic Crescent Moon & 5-Pointed Star */}
      <g transform="translate(0, 2)">
        <path
          d="M 80 86 A 21 21 0 1 0 80 124 A 15.5 16.5 0 1 1 80 86 Z"
          fill="#1B512D"
        />
        <polygon
          points="83,95 85.4,101.6 92.4,101.8 86.8,106 88.8,112.7 83,108.8 77.2,112.7 79.2,106 73.6,101.8 80.6,101.6"
          fill="#1B512D"
        />
      </g>

      {/* Right Symbol: Framed Open Quran Resting on Crossed Wooden Rehal Stand */}
      <g>
        <ellipse
          cx="143"
          cy="107"
          rx="32"
          ry="23"
          fill="#F9FAF8"
          stroke="#4B5563"
          strokeWidth="2.4"
        />
        <ellipse
          cx="143"
          cy="107"
          rx="29.5"
          ry="20.5"
          fill="none"
          stroke="#1B512D"
          strokeOpacity="0.25"
          strokeWidth="1"
        />
        {/* Wooden Crossed Rehal Legs */}
        <path
          d="M 124 114 L 162 125 M 162 114 L 124 125"
          stroke="#6B3A19"
          strokeWidth="3.8"
          strokeLinecap="round"
        />
        {/* Quran Outer Brown Boards */}
        <path
          d="M 118 98 Q 130 91 143 99 Q 156 91 168 98 L 165 113 Q 154 107 143 114 Q 132 107 121 113 Z"
          fill="#8B4D20"
          stroke="#4A250C"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Open Cream/White Quran Pages */}
        <path
          d="M 121 96 Q 131 89 143 97 Q 155 89 165 96 L 163 110 Q 153 104 143 111 Q 133 104 123 110 Z"
          fill="#FFFDF5"
          stroke="#78350F"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        {/* Page Binding Crease & Subtle Calligraphy Lines */}
        <line x1="143" y1="97" x2="143" y2="112" stroke="#78350F" strokeWidth="1.3" />
        <path d="M 126 100 Q 133 96 139 100 M 126 104 Q 133 100 139 104" stroke="#B45309" strokeOpacity="0.45" strokeWidth="1" fill="none" />
        <path d="M 147 100 Q 153 96 160 100 M 147 104 Q 153 100 160 104" stroke="#B45309" strokeOpacity="0.45" strokeWidth="1" fill="none" />
      </g>

      {/* Bottom Curved Scroll Ribbon Banner */}
      <g>
        {/* Left & Right Swallowtail Fold Ends */}
        <path
          d="M 12 146 L 44 152 L 44 176 L 14 170 L 24 158 Z"
          fill="#FFFFFF"
          stroke="#1B512D"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path
          d="M 208 146 L 176 152 L 176 176 L 206 170 L 196 158 Z"
          fill="#FFFFFF"
          stroke="#1B512D"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        {/* Ribbon Fold Shadow Wedges */}
        <polygon points="36,174 44,176 44,183" fill="#1B512D" />
        <polygon points="184,174 176,176 176,183" fill="#1B512D" />

        {/* Main Curved Ribbon Body */}
        <path
          d="M 36 146 Q 110 162 184 146 L 184 182 Q 110 198 36 182 Z"
          fill="#FFFFFF"
          stroke="#1B512D"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />

        {/* Curved Motto Texts Inside Ribbon */}
        <text
          fill="#1B512D"
          fontSize="11.2"
          fontWeight="800"
          fontFamily="Plus Jakarta Sans, Arial, sans-serif"
        >
          <textPath href={`#${ribbonTextTopId}`} startOffset="50%" textAnchor="middle">
            With Kuran We Live
          </textPath>
        </text>
        <text
          fill="#1B512D"
          fontSize="11.5"
          fontWeight="700"
          fontFamily="Tahoma, Arial, sans-serif"
        >
          <textPath href={`#${ribbonTextSubId}`} startOffset="50%" textAnchor="middle">
            نحي بالقرآن
          </textPath>
        </text>
      </g>
    </svg>
  );
};
