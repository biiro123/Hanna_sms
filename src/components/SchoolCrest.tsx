import React from 'react';

interface SchoolCrestProps {
  className?: string;
}

export const SchoolCrest: React.FC<SchoolCrestProps> = ({ className = 'w-10 h-10' }) => {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Hanna Primary School Crest"
    >
      <path
        d="M32 4L56 12V31C56 45.2 45.8 56.4 32 60C18.2 56.4 8 45.2 8 31V12L32 4Z"
        fill="#1D4ED8"
        stroke="#0F172A"
        strokeWidth="2.5"
      />
      <path
        d="M32 6.5L53 13.6V31C53 43.3 44.1 53.2 32 56.6V6.5Z"
        fill="#059669"
      />
      <path
        d="M32 4L56 12V31C56 45.2 45.8 56.4 32 60C18.2 56.4 8 45.2 8 31V12L32 4Z"
        stroke="#FFFFFF"
        strokeWidth="1.5"
        strokeOpacity="0.9"
      />
      <path
        d="M17 22C21 20.5 26 20.8 30 23V37C26 35 21 34.8 17 36V22Z"
        fill="#FFFFFF"
      />
      <path
        d="M47 22C43 20.5 38 20.8 34 23V37C38 35 43 34.8 47 36V22Z"
        fill="#F8FAFC"
      />
      <circle cx="32" cy="14" r="3.5" fill="#FBBF24" />
      <path
        d="M21 43H43L40 49H24L21 43Z"
        fill="#FBBF24"
      />
    </svg>
  );
};
