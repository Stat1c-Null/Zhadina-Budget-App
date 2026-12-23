import "./globals.css";

export default function RootLayout({ children }: { children: import("react").ReactNode }) {
  return <div className="min-h-full flex flex-col">{children}</div>;
}
