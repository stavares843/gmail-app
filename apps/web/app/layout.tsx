import './globals.css';
import { ReactNode } from 'react';

export const metadata = {
  title: 'Gmail AI Sorter',
  description: 'Sort, summarize and unsubscribe from Gmail with AI',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-zinc-50 text-zinc-900 antialiased">{children}</body>
    </html>
  );
}
