import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'SF Restaurant Planner',
  description: 'Plan where your group eats in San Francisco, and see how the agent decided.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          color: '#1a1a1a',
          background: '#fafaf8',
        }}
      >
        {children}
      </body>
    </html>
  );
}
