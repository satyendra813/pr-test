import React, { useId } from 'react'

export default function Logo({ size = 24, className, style }) {
  const gradId = useId()
  const gradUrl = `url(#${gradId})`

  return (
    <svg 
      width={size} 
      height={size} 
      viewBox="0 0 32 32" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={{ display: 'inline-block', verticalAlign: 'middle', ...style }}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#10b981" />
        </linearGradient>
      </defs>
      
      {/* Outer stylized shield outline and soft tint */}
      <path 
        d="M16 3L27 8.5V17.5C27 23.5 22.3 27.5 16 29C9.7 27.5 5 23.5 5 17.5V8.5L16 3Z" 
        fill={gradUrl} 
        opacity="0.06"
      />
      <path 
        d="M16 3L27 8.5V17.5C27 23.5 22.3 27.5 16 29C9.7 27.5 5 23.5 5 17.5V8.5L16 3Z" 
        stroke={gradUrl} 
        strokeWidth="2.5" 
        strokeLinecap="round" 
        strokeLinejoin="round"
      />

      {/* Code bracket: Left '<' */}
      <path 
        d="M12 12L8 16L12 20" 
        stroke={gradUrl} 
        strokeWidth="2.5" 
        strokeLinecap="round" 
        strokeLinejoin="round"
      />

      {/* Code bracket: Right '>' */}
      <path 
        d="M20 12L24 16L20 20" 
        stroke={gradUrl} 
        strokeWidth="2.5" 
        strokeLinecap="round" 
        strokeLinejoin="round"
      />

      {/* Center glowing third eye / wisdom diamond */}
      <path 
        d="M16 11.5L19.5 16L16 20.5L12.5 16L16 11.5Z" 
        fill={gradUrl}
      />
      
      {/* Inner core of eye */}
      <circle 
        cx="16" 
        cy="16" 
        r="1.5" 
        fill="#ffffff"
      />
    </svg>
  )
}
