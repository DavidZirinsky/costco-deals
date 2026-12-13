/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./{about,privacy,costco-price-codes}/index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        costco: {
          red: '#E31837',
          blue: '#005DAA',
        }
      }
    },
  },
  plugins: [],
}

