import Link from "next/link";

export default function BrandLink() {
  return (
    <Link className="brand" href="/" aria-label="scrap, accueil">
      <svg aria-hidden="true" className="brand-mark" viewBox="0 0 28 28" fill="none">
        <path d="M24 4H10a6 6 0 0 0-6 6v10a4 4 0 0 0 4 4h10a6 6 0 0 0 6-6V4Z" />
        <path d="M4 20 20 4M12 24 24 12" />
      </svg>
      <span>scrap</span>
    </Link>
  );
}
