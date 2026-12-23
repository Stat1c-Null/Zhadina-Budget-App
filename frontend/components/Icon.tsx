// Line icons on a 24px grid, drawn in the text color. Always decorative: the text beside one carries the meaning.
const PATHS = {
  plus: "M12 5v14M5 12h14",
  pencil: "M4 20l1-4L16 5l3 3L8 19z",
  trash: "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13",
  swap: "M4 8h15l-4-4M20 16H5l4 4",
  arrowIn: "M17 7L7 17M7 9v8h8",
  arrowOut: "M7 17L17 7M9 7h8v8",
  bank: "M3 10l9-6 9 6zM5 10v8M10 10v8M14 10v8M19 10v8M3 20h18",
  cash: "M3 7h18v10H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M6 11v2M18 11v2",
  growth: "M4 4v16h16M7 15l4-5 3 3 5-7",
  hourglass: "M6 3h12M6 21h12M7 3c0 5 4 6 5 9-1 3-5 4-5 9M17 3c0 5-4 6-5 9 1 3 5 4 5 9",
  card: "M3 6h18v12H3zM3 10h18M6 15h4",
  box: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  car: "M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v3M17 16v3",
  house: "M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6",
  laptop: "M5 5h14v10H5zM2 19h20",
  sofa: "M6 11V7h12v4M3 11h3v4h12v-4h3v7H3zM6 18v2M18 18v2",
  gem: "M7 4h10l4 5-9 11L3 9zM3 9h18M9 9l3 11 3-11",
  star: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z",
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
