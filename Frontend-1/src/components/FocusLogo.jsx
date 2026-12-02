function FocusLogo({ size = 24 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M6.5 11V8C6.5 7.17157 7.17157 6.5 8 6.5H11M21 6.5H24C24.8284 6.5 25.5 7.17157 25.5 8V11M25.5 21V24C25.5 24.8284 24.8284 25.5 24 25.5H21M11 25.5H8C7.17157 25.5 6.5 24.8284 6.5 24V21"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="16" r="5" stroke="currentColor" strokeWidth="2.5" />
      <circle cx="16" cy="16" r="2" fill="currentColor" />
    </svg>
  );
}

export default FocusLogo;
