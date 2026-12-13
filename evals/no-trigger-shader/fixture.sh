#!/bin/bash
set -e
mkdir -p src
echo '{ "name": "site", "private": true, "type": "module", "dependencies": { "react": "^19.0.0", "react-dom": "^19.0.0" } }' > package.json
cat > src/Hero.tsx <<'T'
export function Hero() {
  return <section style={{ height: '80vh', display: 'grid', placeItems: 'center' }}><h1>Northwind</h1></section>
}
T
