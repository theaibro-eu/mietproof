type LogoProps = {
  size?: "sm" | "md";
  showText?: boolean;
  className?: string;
  textClassName?: string;
};

const BOX = { sm: 28, md: 34 } as const;

export function Logo({ size = "md", showText = true, className = "", textClassName = "" }: LogoProps) {
  const box = BOX[size];
  return (
    <span className={`logo logo-${size} ${className}`.trim()}>
      <span className="logo-mark" style={{ width: box, height: box }} aria-hidden="true">
        <svg viewBox="0 0 24 24" width={box * 0.62} height={box * 0.62} fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
        </svg>
      </span>
      {showText ? <span className={`logo-text ${textClassName}`.trim()}>MietProof</span> : <span className="visually-hidden">MietProof</span>}
    </span>
  );
}
