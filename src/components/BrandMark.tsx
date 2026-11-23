export function BrandMark({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="10" fill="#FC8019" />
      <path
        d="M20 8C14.753 8 10.5 12.253 10.5 17.5C10.5 24.4 20 32.5 20 32.5C20 32.5 29.5 24.4 29.5 17.5C29.5 12.253 25.247 8 20 8Z"
        fill="#FFFFFF"
      />
      <circle cx="20" cy="17.2" r="4.2" fill="#FC8019" />
      <path
        d="M16.5 17.2H23.5"
        stroke="#FFFFFF"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
