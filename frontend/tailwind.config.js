/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // Lessons are mostly small text, so make "small" readable: 13px, not 12px.
      fontSize: { xs: ['0.8125rem', { lineHeight: '1.2rem' }] },
      colors: {
        // Status colors
        'status-running': '#10b981',
        'status-pending': '#f59e0b',
        'status-failed': '#ef4444',
        'status-unknown': '#6b7280',
      },
    },
  },
  plugins: [],
}

