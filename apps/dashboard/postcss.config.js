const path = require('path');

module.exports = {
  plugins: {
    // Explicit config path so Tailwind finds its config when CWD is the workspace root
    tailwindcss: { config: path.join(__dirname, 'tailwind.config.js') },
    autoprefixer: {},
  },
};
