# Starlight Cloche · Eternal Rose Music Box (For Kay)

An interactive 3D Eternal Rose Music Box web experience crafted with OpenCASCADE B-Rep horological CAD, real studio HDRI physical metals, a 56-petal velvet subsurface-scattering crimson rose, and 3D streaky fireworks.

**Live Experience:** https://saku-ra-bit.github.io/starlight-cloche/

## Updating & Redeploying

1. Customize text, memories, whispers, theme, or custom BGM in `src/config/confessionConfig.js`.
2. Rebuild and refresh `docs/`:
   ```powershell
   npm run build
   Remove-Item docs -Recurse -Force
   Copy-Item dist docs -Recurse
   New-Item -ItemType File -Path docs\.nojekyll -Force | Out-Null
   ```
3. Commit and push `main` to automatically update GitHub Pages.
