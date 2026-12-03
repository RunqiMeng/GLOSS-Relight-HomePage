import { RelightingDemo } from './demo.js?v=layout2';
import { VideoCarousel } from './carousel.js?v=showcase4';

const $ = id => document.getElementById(id);

async function run() {
  const response = await fetch('./manifest.json', {cache:'no-cache'});
  if (!response.ok) throw Error('Cannot load manifest.json');
  const manifest = await response.json();
  if (manifest.pageTitle) {
    document.querySelector('h1').textContent = manifest.pageTitle;
    document.title = manifest.pageTitle;
  }
  if (manifest.abstract) {
    document.querySelector('.abstract p').textContent = manifest.abstract;
    document.querySelector('.abstract .annotation').hidden = true;
  }
  if (manifest.approachFigure) {
    $('approach-figure').src = manifest.approachFigure;
    $('approach-figure').hidden = false;
    $('approach-placeholder').hidden = true;
  }
  // Editorial selection: keep the complete archive in the manifest, but only
  // show reviewed scenes in the homepage's public-facing interactive sections.
  const scenes = manifest.featuredSceneFiles?.length
    ? await Promise.all(manifest.featuredSceneFiles.map(async path => {
        const response = await fetch(path, {cache:'no-cache'});
        if (!response.ok) throw Error(`Cannot load featured scene: ${path}`);
        return response.json();
      }))
    : manifest.scenes;
  const demo = new RelightingDemo(scenes);
  const showcaseScenes = await Promise.all((manifest.showcaseSceneFiles || []).map(async path => {
    const response = await fetch(path, {cache:'no-cache'});
    if (!response.ok) throw Error(`Cannot load showcase scene: ${path}`);
    return response.json();
  }));
  new VideoCarousel([...scenes,...showcaseScenes], manifest.showcaseGroups);
  demo.selectScene(scenes[0].id);
  if (location.hash === '#workbench-video') requestAnimationFrame(() => $('workbench-video').scrollIntoView({block:'start',behavior:'instant'}));
}

run().catch(error => {
  $('media-status').textContent = error.message;
  console.error(error);
});
