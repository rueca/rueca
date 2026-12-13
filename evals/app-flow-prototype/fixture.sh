#!/bin/bash
set -e
mkdir -p src
cat > package.json <<'T'
{ "name": "fade", "private": true, "type": "module", "scripts": { "dev": "vite", "build": "tsc -b && vite build" },
  "dependencies": { "react": "^19.0.0", "react-dom": "^19.0.0" },
  "devDependencies": { "@vitejs/plugin-react": "^6.0.0", "typescript": "^7.0.0", "vite": "^8.0.0" } }
T
cat > vite.config.ts <<'T'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({ plugins: [react()] })
T
cat > tsconfig.json <<'T'
{ "files": [], "references": [{ "path": "./tsconfig.app.json" }] }
T
cat > tsconfig.app.json <<'T'
{ "compilerOptions": { "target": "es2023", "lib": ["ES2023", "DOM"], "module": "esnext", "moduleResolution": "bundler", "jsx": "react-jsx", "strict": true, "noEmit": true, "skipLibCheck": true },
  "include": ["src"] }
T
cat > index.html <<'T'
<!doctype html>
<html lang="en"><head><meta charset="UTF-8" /><title>Fade & Co.</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>
T
cat > src/main.tsx <<'T'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

createRoot(document.getElementById('root')!).render(<StrictMode><p>Nothing here yet.</p></StrictMode>)
T
printf 'node_modules\ndist\n' > .gitignore
