/**
 * Khối nhận diện ở header. Muốn dùng logo chính thức của Trường/CLB:
 * đặt tệp vào public/brand/ rồi thay <BrandMark /> bằng <Image src="/brand/logo.png" ... />.
 */
export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect x="1" y="1" width="38" height="38" rx="8" fill="#fff" />
      <text x="20" y="25" textAnchor="middle" fontSize="12" fontWeight="700" fill="#b3122a" fontFamily="Arial, sans-serif">
        MOS
      </text>
    </svg>
  );
}
