import React from 'react';

interface SchoolCrestProps {
  className?: string;
}

/**
 * Official school crest / badge of Hanna Islamic Primary School (Butaleja, Uganda).
 */
export const SchoolCrest: React.FC<SchoolCrestProps> = ({ className = 'w-14 h-14' }) => {
  return (
    <img
      src="/assets/aistudio/logo_3decd228.jpg"
      alt="Hanna Islamic Primary School Crest"
      referrerPolicy="no-referrer"
      className={`object-contain rounded-md bg-white ${className}`}
    />
  );
};
