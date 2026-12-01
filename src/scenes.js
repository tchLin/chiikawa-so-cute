// Source episode frames are preserved at assets/scenes/*.jpg. The -clean.png
// assets are AI-assisted edits of those frames; exact prompts are recorded.
export const SCENES = [
  { id: 'grassland', floor: .79, name: 'Grassland', episode: 80, tint: '#e9edcf' },
  { id: 'cave', floor: .78, name: 'Hachiware’s cave', episode: 82, tint: '#9a9999' },
  { id: 'home', floor: .72, name: 'Chiikawa’s home', episode: 348, tint: '#ede9e3' },
  { id: 'forest', floor: .85, name: 'Forest clearing', episode: 306, tint: '#a3b98d' },
  { id: 'night', floor: .76, name: 'Night grassland', episode: 47, tint: '#535754' },
].map(scene => ({ ...scene, file: `./assets/scenes/${scene.id}-clean.png` }));
